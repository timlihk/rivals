// server.js tells pages which relay process gave their seat (boot), so a page whose relay restarted (a deploy)
// can stop resuming at once instead of spending the join limit on a room that no longer exists.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { freePort } from '../tools/net-lib.mjs';
import { connect } from './helpers/relay_client.mjs';

async function relay(port) {
  const proc = spawn(process.execPath, ['server.js', String(port)], { stdio: 'ignore', env: { ...process.env, HOST: '127.0.0.1' } });
  const url = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(url + '/info')).ok) return { proc, url }; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 50));
  }
  proc.kill();
  throw new Error('relay did not start');
}
const stop = (proc) => new Promise((r) => { proc.once('exit', r); proc.kill(); });

test('welcomes and refused resumes carry the relay process id; a restarted relay answers with a new one', async () => {
  const port = await freePort({ avoid: [8080] });
  let r = await relay(port);
  try {
    const h = await connect(r.url, 'host=1');
    h.send({ t: 'host', v: 2, name: 'Ada', cap: 2, recover: 1 });
    const hosted = await h.type('hosted');
    assert.match(hosted.boot, /^[a-f0-9]{16}$/);
    const g = await connect(r.url, 'join=' + hosted.room);
    g.send({ t: 'join', v: 2, room: hosted.room, recover: 1 });
    const joined = await g.type('joined');
    assert.equal(joined.boot, hosted.boot);
    // same process, wrong token: refused with the same id (the page keeps trying within its grace time)
    const x = await connect(r.url, 'join=' + hosted.room);
    x.send({ t: 'resume', v: 2, room: hosted.room, id: joined.me, token: '0'.repeat(48) });
    const same = await x.type('error');
    assert.equal(same.boot, hosted.boot);
    for (const c of [h, g, x]) await c.close();
    await stop(r.proc);
    r = await relay(port);
    const y = await connect(r.url, 'join=' + hosted.room);
    y.send({ t: 'resume', v: 2, room: hosted.room, id: joined.me, token: joined.token });
    const fresh = await y.type('error');
    assert.equal(fresh.msg, 'Seat unavailable.');
    assert.match(fresh.boot, /^[a-f0-9]{16}$/);
    assert.notEqual(fresh.boot, hosted.boot);
    await y.close();
  } finally { await stop(r.proc); }
});

test('a join while the host page is away says so instead of "the server is busy"', async () => {
  const port = await freePort({ avoid: [8080] });
  const r = await relay(port);
  try {
    const { MSG } = await import('../server.js');
    const h = await connect(r.url, 'host=1');
    h.send({ t: 'host', v: 2, name: 'Ada', cap: 2, recover: 1 });
    const hosted = await h.type('hosted');
    await h.close(); // the tab went to the background: the seat is held for it
    await new Promise((res) => setTimeout(res, 100));
    const g = await connect(r.url, 'join=' + hosted.room);
    g.send({ t: 'join', v: 2, room: hosted.room, recover: 1 });
    const reply = await g.type('error');
    assert.equal(reply.msg, MSG.hostAway);
    assert.match(reply.msg, /host.*not open right now/i);
    assert.notEqual(reply.msg, MSG.busy);
    await g.close();
  } finally { await stop(r.proc); }
});
