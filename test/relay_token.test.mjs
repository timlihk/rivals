// A resumed seat gets a new token in the 'resumed' welcome. If that welcome is lost (a second interruption
// during the reply), the page still holds the old token: the relay keeps accepting it until the new socket
// has spoken (which proves the page has the new one).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { freePort } from '../tools/net-lib.mjs';
import { connect } from './helpers/relay_client.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function relay(t) {
  const port = await freePort({ avoid: [8080] });
  const proc = spawn(process.execPath, ['server.js', String(port)], { stdio: 'ignore', env: { ...process.env, HOST: '127.0.0.1' } });
  t.after(() => new Promise((r) => { if (proc.exitCode !== null) return r(); proc.once('exit', r); proc.kill(); }));
  const url = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 80; i++) { try { if ((await fetch(url + '/info')).ok) return url; } catch { /* starting */ } await wait(50); }
  throw new Error('relay did not start');
}
async function resume(url, code, id, token) {
  const x = await connect(url, 'join=' + code);
  x.send({ t: 'resume', v: 2, room: code, id, token });
  return { x, m: await x.next((r) => r.t === 'resumed' || r.t === 'error') };
}

test('a lost resumed welcome does not lose the seat; once the page speaks, only the new token works', async (t) => {
  const url = await relay(t);
  const h = await connect(url, 'host=1');
  h.send({ t: 'host', v: 2, name: 'Ada', cap: 2, recover: 1 });
  const hosted = await h.type('hosted');
  const g = await connect(url, 'join=' + hosted.room);
  g.send({ t: 'join', v: 2, room: hosted.room, recover: 1 });
  const joined = await g.type('joined');
  await g.close(); await wait(50);
  const first = await resume(url, hosted.room, joined.me, joined.token);
  assert.equal(first.m.t, 'resumed');
  await first.x.close(); await wait(50); // the welcome never reached the page: it still has joined.token
  const second = await resume(url, hosted.room, joined.me, joined.token);
  assert.equal(second.m.t, 'resumed', 'the old token still resumes the seat');
  second.x.send({ t: 'ping', ts: 1 }); await second.x.type('pong'); // the page got the new token and spoke
  await second.x.close(); await wait(50);
  const old = await resume(url, hosted.room, joined.me, joined.token);
  assert.equal(old.m.t, 'error', 'the old token is retired once the new one is in use');
  const fresh = await resume(url, hosted.room, joined.me, second.m.token);
  assert.equal(fresh.m.t, 'resumed');
  for (const c of [old.x, fresh.x, h]) await c.close();
});
