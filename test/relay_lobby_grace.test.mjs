// server.js holds a lost seat longer while its room has no match running (LOBBY_RESUME_MS) than during a match
// (RESUME_MS); the host page says which with { t: 'phase', live }. Short values here: lobby 1200 ms, match 300 ms.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { freePort } from '../tools/net-lib.mjs';
import { connect } from './helpers/relay_client.mjs';

const MATCH = 300, LOBBY = 1200;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function relay(t) {
  const port = await freePort({ avoid: [8080] });
  const env = { ...process.env, HOST: '127.0.0.1', RESUME_MS: String(MATCH), LOBBY_RESUME_MS: String(LOBBY) };
  const proc = spawn(process.execPath, ['server.js', String(port)], { stdio: 'ignore', env });
  t.after(() => new Promise((r) => { if (proc.exitCode !== null) return r(); proc.once('exit', r); proc.kill(); }));
  const url = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 80; i++) {
    try { if ((await fetch(url + '/info')).ok) return url; } catch { /* starting */ }
    await wait(50);
  }
  throw new Error('relay did not start');
}

async function room(url) {
  const h = await connect(url, 'host=1');
  h.send({ t: 'host', v: 2, name: 'Ada', cap: 4, recover: 1 });
  const hosted = await h.type('hosted');
  const g = await connect(url, 'join=' + hosted.room);
  g.send({ t: 'join', v: 2, room: hosted.room, recover: 1 });
  const joined = await g.type('joined');
  return { h, g, hosted, joined };
}

async function resume(url, code, seat) {
  const x = await connect(url, 'join=' + code);
  x.send({ t: 'resume', v: 2, room: code, id: seat.me, token: seat.token });
  const m = await x.next((r) => r.t === 'resumed' || r.t === 'error');
  return { x, m };
}

test('until the host page says, a seat gets the match grace (an older page never gets the long hold)', async (t) => {
  const url = await relay(t);
  const { h, g, hosted, joined } = await room(url);
  assert.equal(hosted.grace, MATCH);
  assert.equal(joined.grace, MATCH);
  await h.close(); await g.close();
});

test('in the lobby a lost seat is held for the lobby grace, and pages are told', async (t) => {
  const url = await relay(t);
  const { h, g, hosted, joined } = await room(url);
  h.send({ t: 'phase', live: 0 });
  assert.equal((await g.type('grace')).ms, LOBBY);
  assert.equal((await h.type('grace')).ms, LOBBY);
  await g.close(); // the guest's tablet locked
  await wait(MATCH * 2);
  const { x, m } = await resume(url, hosted.room, joined);
  assert.equal(m.t, 'resumed', 'still held after more than the match grace');
  assert.equal(m.grace, LOBBY, 'the resumed welcome carries the lobby grace');
  await x.close(); await h.close();
});

test('during a match the seat gets the match grace; a lobby hold is cut when the match starts', async (t) => {
  const url = await relay(t);
  const { h, g, hosted, joined } = await room(url);
  h.send({ t: 'phase', live: 0 });
  await g.type('grace'); await h.type('grace');
  await g.close(); // away in the lobby: held for LOBBY
  await wait(50);
  h.send({ t: 'phase', live: 1 }); // the host starts anyway
  assert.equal((await h.type('grace')).ms, MATCH);
  await wait(MATCH + 200);
  const { x, m } = await resume(url, hosted.room, joined);
  assert.equal(m.t, 'error', 'the held seat was cut to the match grace');
  await x.close(); await h.close();
});

test('the host away in the lobby: a joiner hears the host is away, and the host comes back after the match grace', async (t) => {
  const { MSG } = await import('../server.js');
  const url = await relay(t);
  const { h, g, hosted } = await room(url);
  h.send({ t: 'phase', live: 0 });
  await h.type('grace');
  await h.close(); // switched to a chat app to send the code
  await wait(MATCH * 2);
  const j = await connect(url, 'join=' + hosted.room);
  j.send({ t: 'join', v: 2, room: hosted.room, recover: 1 });
  assert.equal((await j.type('error')).msg, MSG.hostAway);
  const { x, m } = await resume(url, hosted.room, hosted);
  assert.equal(m.t, 'resumed');
  j.send({ t: 'join', v: 2, room: hosted.room, recover: 1 });
  assert.equal((await j.type('joined')).room, hosted.room, 'once the host is back the code works');
  for (const c of [j, x, g]) await c.close();
});

test('only the host sets the phase, a bad phase is ignored, and a new host starts from the match grace', async (t) => {
  const url = await relay(t);
  const { h, g } = await room(url);
  g.send({ t: 'phase', live: 0 });
  h.send({ t: 'phase', live: 'yes' });
  h.send({ t: 'phase', live: 0, extra: 1 });
  assert.ok(await h.none((m) => m.t === 'grace', 300));
  h.send({ t: 'phase', live: 0 });
  await g.type('grace');
  h.send({ t: 'leave' }); // the host leaves for good: the guest is promoted
  assert.equal((await g.type('grace')).ms, MATCH);
  await g.close(); await h.close();
});
