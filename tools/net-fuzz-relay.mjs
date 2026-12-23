// The relay half of tools/net-fuzz.mjs: hostile traffic against a server.js the fuzzer started itself on a local
// port, while an honest host and guest keep exchanging messages. Each attack runs in a loop until the deadline;
// a visitor address (CF-Connecting-IP, honoured only from TRUSTED_TUNNEL_IP) gives each fake stranger its own
// budget, as the public deployment behind its tunnel does.
import { OP, frame, rawConnect, waitFor } from './net-fuzz-ws.mjs';
import { deep, mutate, tree } from './net-fuzz-gen.mjs';
import net from 'node:net';

const V = 2;
const SEEDS = [{ t: 'st', x: 1, y: 0, z: 0, yaw: 0, w: 'ar', l: 1, ts: 1 }, { t: 'hit', v: 1, s: 2, l: 1, dmg: 20, w: 'ar', x: 0, z: 0, ts: 1 },
  { t: 'lobby', seq: 1, mode: 'tdm', map: 'town', members: [{ id: 1, n: 'A', team: 0 }] }, { t: 'want', name: 'Ben', ready: true },
  { t: 'start', id: 1, map: 'pier', ts: 1 }, { t: 'b', m: [{ t: 'st' }, { t: 'fire', s: 1 }] }];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const visitor = (ctx) => ({ "CF-Connecting-IP": `198.51.0.${ctx.r.int(ctx.visitors ?? 250) + 1}` });

async function hosted(ctx, headers = visitor(ctx)) {
  const h = await rawConnect(ctx.port, { headers });
  if (!h) return null;
  h.send({ t: 'host', v: V, name: 'fuzz', cap: 8 });
  const hello = await waitFor(h, (m) => m.t === 'hosted' || m.t === 'error');
  return hello?.t === 'hosted' ? { h, room: hello.room } : (h.close(), null);
}

// random relay payloads, broken JSON and room commands from members of a real room
async function junk(ctx) {
  const room = await hosted(ctx);
  if (!room) return;
  const g = await rawConnect(ctx.port, { headers: visitor(ctx) });
  if (g) g.send({ t: 'join', v: V, room: room.room, name: tree(ctx.r, 2) });
  const r = ctx.r;
  for (let i = 0; i < 200 && Date.now() < ctx.end; i++) {
    const who = g && r.int(2) ? g : room.h;
    const kind = r.int(8);
    if (kind === 0) who.send('{"t":"relay","d":' + '['.repeat(r.int(40)));
    else if (kind === 1) who.sendRaw(frame(OP.text, Buffer.from([0xff, 0xfe, 0xc3, 0x28])));
    else if (kind === 2) who.send({ t: 'relay', d: deep(r.int(40)) });
    else if (kind === 3) who.send({ t: r.pick(['host', 'join', 'kick', 'resume', 'seek', 'confirm', 'leave', 'phase', 'ping']), ...tree(r, 3) });
    else if (kind === 4) who.send({ t: 'relay', to: tree(r, 2), d: mutate(r, r.pick(SEEDS)) });
    else who.send({ t: 'relay', d: mutate(r, r.pick(SEEDS)) });
    ctx.count.junk++;
    if (i % 20 === 0) await pause(5);
  }
  room.h.close(); g?.close();
}

// frames no browser sends: lies about the length, no mask, reserved bits, control frames too long, fragments
async function frames(ctx) {
  const c = await rawConnect(ctx.port, { headers: visitor(ctx) });
  if (!c) return;
  const r = ctx.r, big = 2 ** 40;
  const bad = [frame(OP.text, 'x', { len: big }), frame(OP.text, 'x', { len: 262145 }), frame(OP.text, '{"t":"ping"}', { mask: false }),
    frame(OP.text, '{}', { rsv: 0x40 }), frame(OP.ping, 'x'.repeat(200)), frame(OP.cont, 'x'), frame(OP.binary, 'x'),
    frame(OP.close, Buffer.from([0x03])), frame(7, 'x'), Buffer.from(Array.from({ length: 64 }, () => r.int(256)))];
  if (r.int(2)) c.sendRaw(r.pick(bad));
  else for (let i = 0; i < 80; i++) c.sendRaw(frame(OP.text, '{"t":"pi', { fin: false })); // endless fragments
  ctx.count.frames++;
  await pause(30);
  c.close();
}

// the biggest frame the relay accepts, full of values, repeated: CPU and memory per byte
async function huge(ctx) {
  const room = await hosted(ctx);
  if (!room) return;
  const fill = JSON.stringify({ t: 'relay', d: { t: 'b', m: Array(64).fill({ t: 'st', a: Array(120).fill(1e300) }) } });
  const pad = JSON.stringify({ t: 'relay', d: { t: 'x', s: 'x'.repeat(262000) } });
  for (let i = 0; i < 20 && Date.now() < ctx.end; i++) { room.h.send(i % 2 ? fill : pad); ctx.count.huge++; await pause(10); }
  room.h.close();
}

// a header byte at a time, then a frame a byte at a time: held sockets must time out, not pile up
async function slow(ctx) {
  const s = net.connect(ctx.port, '127.0.0.1');
  s.on('error', () => {});
  const req = `GET /ws HTTP/1.1\r\nHost: 127.0.0.1:${ctx.port}\r\n`;
  for (let i = 0; i < req.length && Date.now() < ctx.end && !s.destroyed; i++) { s.write(req[i]); await pause(200); }
  ctx.count.slow++;
  s.destroy();
}

// connect and never speak; or open a socket in a busy room and stop reading while the room floods it
async function halfOpen(ctx) {
  const held = [];
  for (let i = 0; i < 8; i++) { const s = net.connect(ctx.port, '127.0.0.1'); s.on('error', () => {}); held.push(s); }
  const room = await hosted(ctx);
  if (room) {
    const g = await rawConnect(ctx.port, { headers: visitor(ctx) });
    if (g) { g.send({ t: 'join', v: V, room: room.room }); await pause(50); g.sock.pause(); }
    const blob = JSON.stringify({ t: 'relay', d: { t: 'x', s: 'y'.repeat(200000) } });
    for (let i = 0; i < 10 && Date.now() < ctx.end; i++) { room.h.send(blob); await pause(60); }
    g?.close(); room.h.close();
  }
  ctx.count.halfOpen++;
  await pause(500);
  for (const s of held) s.destroy();
}

// open rooms and walk away: rooms and seats must be released
async function churn(ctx) {
  for (let i = 0; i < 10 && Date.now() < ctx.end; i++) {
    const room = await hosted(ctx);
    if (!room) { await pause(50); continue; }
    if (ctx.r.int(2)) room.h.send({ t: 'host', v: V, recover: 1 });
    room.h.close();
    ctx.count.churn++;
  }
}

// odd request paths: traversal, encodings, nul bytes, very long; nothing but the known files may answer 200
async function paths(ctx) {
  const r = ctx.r;
  const probes = ['/../server.js', '/%2e%2e/server.js', '/packs/../server.js', '/packs/%2e%2e%2fserver.js', '/src/net.js',
    '/packs/manifest.json', '/server.js', '//etc/passwd', '/packs/' + 'a'.repeat(5000), '/%00', '/packs/..%5cserver.js', '/.git/config'];
  for (let i = 0; i < 6 && Date.now() < ctx.end; i++) {
    const p = r.pick(probes);
    try {
      const res = await fetch(`http://127.0.0.1:${ctx.port}${p}`, { headers: visitor(ctx) });
      const body = await res.text();
      if (res.status === 200 && /require\(|\[core\]|root:/.test(body)) ctx.leaks.push(p);
    } catch { /* refused: fine */ }
    ctx.count.paths++;
  }
}

export const ATTACKS = { junk, frames, huge, slow, halfOpen, churn, paths };

// an honest host and guest exchanging a message every 50 ms; returns stats when stop() is called
export async function honestPair(port) {
  const ip = { 'CF-Connecting-IP': '203.0.113.7' }, ip2 = { 'CF-Connecting-IP': '203.0.113.8' };
  const h = await rawConnect(port, { headers: ip });
  h.send({ t: 'host', v: V, name: 'Cat', cap: 8 });
  const hello = await waitFor(h, (m) => m.t === 'hosted');
  const g = await rawConnect(port, { headers: ip2 });
  g.send({ t: 'join', v: V, room: hello.room, name: 'Ben' });
  await waitFor(g, (m) => m.t === 'joined');
  const stats = { sent: 0, got: 0, worstMs: 0 };
  let running = true;
  (async () => {
    while (running) {
      const t0 = Date.now();
      h.send({ t: 'relay', d: { t: 'st', n: stats.sent++ } });
      const m = await waitFor(g, (x) => x.t === 'relay' && x.d?.t === 'st', 3000);
      if (m) { stats.got++; stats.worstMs = Math.max(stats.worstMs, Date.now() - t0); }
      await pause(50);
    }
  })();
  return { stats, stop: () => { running = false; h.close(); g.close(); } };
}

// a fresh visitor can still host, join and relay after the fuzz
export async function healthy(port) {
  const ip = { 'CF-Connecting-IP': '203.0.113.99' }, ip2 = { 'CF-Connecting-IP': '203.0.113.98' };
  try {
    if (!(await fetch(`http://127.0.0.1:${port}/info`)).ok) return false;
    const h = await rawConnect(port, { headers: ip });
    h.send({ t: 'host', v: V });
    const hello = await waitFor(h, (m) => m.t === 'hosted');
    const g = await rawConnect(port, { headers: ip2 });
    g.send({ t: 'join', v: V, room: hello.room });
    const ok = !!(await waitFor(g, (m) => m.t === 'joined'));
    g.send({ t: 'relay', d: { t: 'again', ts: 1 } });
    const got = !!(await waitFor(h, (m) => m.t === 'relay'));
    h.close(); g.close();
    return ok && got;
  } catch { return false; }
}
