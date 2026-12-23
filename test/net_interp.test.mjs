import test from 'node:test';
import assert from 'node:assert/strict';
import { SnapBuffer, NetClock, FrameClock, extrapTime, angleLerp, percentile } from '../src/net_interp.js';
import { NET } from '../src/config_net.js';

const snap = (ts, x, extra = {}) => ({ ts, x, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, g: 1, w: 'ar', fx: 0, hp: 100, a: 1, r: 1, ...extra });
// a sender 30 times a second walking +x at speed m/s; clock 5000 ms ahead of ours; delay(i) = one-way ms
function feed(buf, n, speed, delay, t0 = 0) {
  const arrivals = [];
  for (let i = 0; i < n; i++) { const ts = 5000 + t0 + i * 1000 / 30; arrivals.push([ts - 5000 + delay(i), snap(ts, speed * (ts - 5000) / 1000)]); }
  arrivals.sort((a, b) => a[0] - b[0]);
  return arrivals;
}
function play(buf, arrivals, from, to, step = 1000 / 60) {
  const out = {}, rows = [];
  let k = 0;
  for (let now = from; now <= to; now += step) {
    while (k < arrivals.length && arrivals[k][0] <= now) { buf.push(arrivals[k][1], arrivals[k][0]); k++; }
    if (buf.sample(now, out)) rows.push({ now, x: out.x, rt: out.rt, extrap: out.extrap, delay: buf.delay });
  }
  return rows;
}

test('interpolates between snapshots at the render time, in the sender clock', () => {
  const b = new SnapBuffer(NET), out = {};
  b.push(snap(1000, 0), 50);
  b.push(snap(1100, 1, { yaw: 1 }), 150);
  b.push(snap(1200, 2, { yaw: 2 }), 250);
  b.sample(250, out);
  // offset (receive - ts) = -950 => render time = 250 + 950 - delay, in the sender's clock
  assert.equal(b.kRaw, -950);
  assert.ok(Math.abs(out.rt - (1200 - b.delay)) < 1e-9);
  const expect = (out.rt - 1000) / 100;
  assert.ok(Math.abs(out.x - expect) < 1e-9, `x ${out.x} vs ${expect}`);
  assert.equal(out.extrap, 0);
  assert.ok(out.vx > 9.9 && out.vx < 10.1, 'velocity from the snapshot pair: 1 m per 100 ms');
});

test('delay stays inside its clamp and grows with jitter', () => {
  const calm = new SnapBuffer(NET), rough = new SnapBuffer(NET);
  play(calm, feed(calm, 150, 4, () => 40), 0, 5000);
  play(rough, feed(rough, 150, 4, () => 40 + Math.random() * 120), 0, 5000);
  assert.ok(calm.delay >= NET.delayMin - 1e-6 && calm.delay < NET.delayMin + 5, `calm delay ${calm.delay}`);
  assert.ok(rough.delay > calm.delay + 40, `rough delay ${rough.delay}`);
  assert.ok(rough.delay <= NET.delayMax + 1e-6);
});

test('a render on a snapshot keeps the soldier moving through its foot plant', () => {
  const b = new SnapBuffer(NET), out = {};
  for (const ts of [1000,1040,1080]) b.push(snap(ts,(ts-1000)*.004),ts);
  b.sample(1080,out);
  for (const ts of [1040,1080]) {
    b.sample(ts+b.delay,out);
    assert.equal(out.rt,ts);
    assert.equal(out.vx,4);
  }
});

test('smooth playback under jitter: drawn path stays close to the true path at the render time', () => {
  const b = new SnapBuffer(NET);
  const rows = play(b, feed(b, 300, 6, () => 100 + Math.random() * 60), 0, 10000).filter((r) => r.now > 3000);
  let worst = 0, extrap = 0;
  for (const r of rows) { worst = Math.max(worst, Math.abs(r.x - 6 * (r.rt - 5000) / 1000)); if (r.extrap > 0) extrap++; }
  assert.ok(worst < 0.05, `worst error ${worst}`);
  assert.ok(extrap / rows.length < 0.05, `extrapolated ${extrap} of ${rows.length} frames`);
});

test('duplicates are ignored and out-of-order packets are put in place', () => {
  const b = new SnapBuffer(NET);
  assert.equal(b.push(snap(1000, 0), 100), true);
  assert.equal(b.push(snap(1066, 2), 166), true);
  assert.equal(b.push(snap(1033, 1), 170), true, 'late but newer than what is drawn');
  assert.equal(b.push(snap(1033, 1), 171), false, 'duplicate');
  assert.deepEqual(b.snaps.map((s) => s.ts), [1000, 1033, 1066]);
  assert.equal(b.push({ ts: NaN, x: 0, y: 0, z: 0 }, 200), false);
  const out = {};
  b.sample(2000, out);
  assert.equal(b.push(snap(b.rt - NET.keep - 50, 0), 2001), false, 'far older than the screen');
});

test('extrapolation is capped, then eases to a stop', () => {
  assert.equal(extrapTime(-5, 150, 100), 0);
  assert.equal(extrapTime(100, 150, 100), 100);
  assert.equal(extrapTime(200, 150, 100), 150 + 50 - 2500 / 200);
  assert.equal(extrapTime(250, 150, 100), 200);
  assert.equal(extrapTime(5000, 150, 100), 200);
  const b = new SnapBuffer(NET), out = {};
  for (let i = 0; i <= 6; i++) b.push(snap(i * 33, i * 0.33), i * 33 + 20); // 10 m/s
  b.sample(6 * 33 + 20, out);
  const last = 6 * 0.33;
  b.sample(6 * 33 + 20 + b.delay + 2000, out); // the feed stopped two seconds ago
  const max = 10 * (NET.extrapMax + NET.extrapEase / 2) / 1000;
  assert.ok(out.x > last && out.x <= last + max + 1e-6, `held at ${out.x}, last ${last}, max ${last + max}`);
  assert.equal(out.vx, 0, 'stopped');
});

test('a 1.5 s stall then a burst: no overshoot, the catch-up is blended, no wild jumps', () => {
  const b = new SnapBuffer(NET);
  // 120 ms one way; everything sent between 4 s and 5.5 s arrives together at 5.62 s
  const arr = feed(b, 300, 5, (i) => { const t = i * 1000 / 30; return t >= 4000 && t < 5500 ? 5620 - t : 120; });
  const rows = play(b, arr, 0, 10000);
  let maxStep = 0, maxAhead = 0;
  for (let i = 1; i < rows.length; i++) {
    maxStep = Math.max(maxStep, Math.abs(rows[i].x - rows[i - 1].x));
    maxAhead = Math.max(maxAhead, rows[i].x - 5 * (rows[i].now - 120 + 0) / 1000); // never ahead of the newest truth
  }
  assert.ok(maxAhead < 0.05, `drawn ahead of reality by ${maxAhead}`);
  assert.ok(maxStep < 0.35, `largest frame-to-frame move ${maxStep} m (true speed 5 m/s = 0.083 m per frame)`);
  const tail = rows.filter((r) => r.now > 9000);
  for (const r of tail) assert.ok(Math.abs(r.x - 5 * (r.rt - 5000) / 1000) < 0.05, 'back on the true path');
});

test('teleports snap instead of sliding', () => {
  const b = new SnapBuffer(NET), out = {};
  for (let i = 0; i < 5; i++) b.push(snap(i * 33, 0), i * 33 + 10);
  for (let i = 5; i < 10; i++) b.push(snap(i * 33, 40), i * 33 + 10);
  const xs = [];
  for (let now = 100; now < 600; now += 16) xs.push(b.sample(now, out).x);
  assert.ok(xs.every((x) => x === 0 || x === 40), `only the two spots: ${xs.join(',')}`);
  assert.ok(xs.includes(0) && xs.includes(40));
  b.reset();
  assert.equal(b.sample(1000, out), null, 'empty after a reset');
});

test('clock offset and round trip from ping / pong', () => {
  const c = new NetClock(NET);
  assert.equal(c.toLocal(100), null);
  assert.equal(c.age(5, 10), 0);
  // their clock = ours + 7000; 200 ms round trip, symmetric
  c.add(1000, 8100, 1200);
  assert.equal(c.rtt, 200); assert.equal(c.offset, 7000);
  // a slow, asymmetric exchange does not replace the quicker estimate
  c.add(2000, 9050, 2600);
  assert.equal(c.offset, 7000);
  assert.ok(c.rtt > 200 && c.rtt < 600);
  assert.equal(c.toLocal(9000), 2000);
  assert.equal(c.age(9000, 2125), 125);
  assert.equal(c.add(10, 0, 5), false, 'negative round trip');
});

test('a frozen clock sample does not corrupt the relay offset', () => {
  const c = new NetClock(NET);
  c.add(1000, 8100, 1200); // their clock = ours + 7000, rtt 200
  assert.equal(c.offset, 7000);
  // a device sleep pauses performance.now(): the receive is stamped at the send time (rtt 0) while the
  // relay's clock ran on, so the offset would jump by the pause (here +800 ms). It must be refused.
  assert.equal(c.add(4000, 11800, 4000), false, 'frozen-clock sample refused');
  assert.equal(c.offset, 7000, 'offset kept the quicker real exchange');
  // a real round trip is never exactly rtt 0, but a coarsened timer may round one down; with a normal
  // offset that sample is still welcome (the jump, not the zero, is the frozen-clock signature)
  assert.equal(c.add(5000, 12000, 5000), true, 'coarsened rtt-0 sample still accepted');
  assert.equal(c.offset, 7000);
  assert.equal(c.add(6000, 13050, 6200), true, 'later sample still measures');
  assert.equal(c.offset, 7000);
});

test('helpers', () => {
  assert.ok(Math.abs(angleLerp(3, -3, 0.5) - Math.PI) < 0.01, 'short way across +-pi');
  assert.equal(percentile([], 0.9), 0);
  assert.equal(percentile([5, 1, 3, 2, 4], 0.5), 3);
});

// frames every 16.7 ms except a page stall [stallAt, stallAt + stallMs): no frame runs and every snapshot that
// arrives meanwhile is delivered when the page wakes up (as the browser does after a long task)
function playStalled(buf, arrivals, from, to, stallAt, stallMs) {
  const out = {}, rows = [];
  let k = 0;
  for (let now = from; now <= to; now += 1000 / 60) {
    if (now >= stallAt && now < stallAt + stallMs) continue;
    while (k < arrivals.length && arrivals[k][0] <= now) { buf.push(arrivals[k][1], Math.max(arrivals[k][0], now > stallAt && now - stallAt < stallMs + 20 ? now : arrivals[k][0])); k++; }
    if (buf.sample(now, out)) rows.push({ now, delay: buf.delay, extrap: out.extrap });
  }
  return rows;
}

test('a page stall (the page building soldiers, compiling shaders) does not raise the delay: no frame was drawn meanwhile', () => {
  const calm = new SnapBuffer(NET), stalled = new SnapBuffer(NET);
  const arr = feed(calm, 150, 4, () => 40);
  play(calm, arr, 0, 5000);
  const rows = playStalled(stalled, feed(stalled, 150, 4, () => 40), 0, 5000, 600, 350);
  const after = rows.filter((r) => r.now > 950 && r.now < 4000);
  const worst = Math.max(...after.map((r) => r.delay));
  assert.ok(worst < calm.delay + 5, `delay after the stall up to ${worst} ms, calm ${calm.delay} ms`);
});

test('a stall at the very first snapshot does not start the delay high either', () => {
  const b = new SnapBuffer(NET), out = {};
  for (let now = 0; now < 200; now += 1000 / 60) b.sample(now, out); // frames before any snapshot
  // the page stalls 200..500 ms; snapshots sent from 200 ms on (40 ms one way) wait for it
  const arr = feed(b, 120, 4, () => 40, 200);
  const rows = playStalled(b, arr, 200, 4000, 200, 300);
  const early = rows.filter((r) => r.now < 1500);
  assert.ok(early.length > 30 && Math.max(...early.map((r) => r.delay)) < NET.delayMin + 15, `delays ${early.map((r) => Math.round(r.delay)).slice(0, 12).join(',')}`);
});

test('a respawn keeps the link estimate (reset(false)); a new sender starts from scratch (reset())', () => {
  const b = new SnapBuffer(NET);
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); // repeatable jitter
  play(b, feed(b, 150, 4, () => 40 + rand() * 80), 0, 5000);
  const target = b.target, k = b.kRaw;
  assert.ok(target > NET.delayMin + 20, `jittery link: target ${target}`);
  b.reset(false);
  assert.equal(b.size, 0);
  const out = {};
  assert.equal(b.sample(5010, out), null, 'no snapshots until the new life\'s first one');
  b.push(snap(5000 + 5100, 0), 5100 + 60);
  b.sample(5170, out);
  assert.ok(Math.abs(b.delay - target) < 20, `delay right after the respawn ${b.delay} vs ${target}`);
  assert.ok(Math.abs(b.kRaw - k) < 1e-9 || b.kRaw < k + 1, 'the clock offset is kept');
  b.reset();
  assert.equal(b.target, NET.delayMin);
  assert.equal(b.kRaw, null);
});

test('FrameClock: heavy frames for a while do not become the usual frame; a slower device adapts', () => {
  const f = new FrameClock(), cfg = { stallMin: 40, stallFrames: 2.5 };
  let t = 0;
  for (let i = 0; i < 120; i++) f.tick(t += 1000 / 60);
  for (let i = 0; i < 20; i++) f.tick(t += 55); // a third of a second of heavy frames (first renders, shader compiles)
  f.tick(t += 16);
  assert.ok(f.stalled(t + 50, cfg), `a 50 ms wait still counts as a stall (usual frame ${f.dt.toFixed(1)} ms)`);
  assert.ok(!f.stalled(t + 16, cfg));
  for (let i = 0; i < 60; i++) f.tick(t += 1000 / 30); // a 30 fps device
  assert.ok(!f.stalled(t + 45, cfg), `30 fps: one frame late is normal (usual frame ${f.dt.toFixed(1)} ms)`);
  assert.ok(f.stalled(t + 120, cfg));
  assert.ok(!new FrameClock().stalled(1e6, cfg), 'no frame seen yet: nothing is known');
});

test('FrameClock: messages handed over in the frame right after a freeze waited for it', () => {
  const f = new FrameClock(), cfg = { stallMin: 40, stallFrames: 2.5 };
  let t = 0;
  for (let i = 0; i < 60; i++) f.tick(t += 1000 / 60);
  f.tick(t += 180); // the page froze 180 ms; this frame runs before the messages that queued meanwhile
  assert.ok(f.stalled(t + 15, cfg), 'delivered after the frame that ended the freeze');
  f.tick(t += 16);
  assert.ok(!f.stalled(t + 5, cfg), 'one frame later: on time again');
});

test('a sender still starting up (its first snapshots late, then on time) does not start the delay high', () => {
  const b = new SnapBuffer(NET);
  // the first three arrive 80 / 50 / 35 ms later than the rest (sent while the sender's page was busy)
  const rows = play(b, feed(b, 150, 5, (i) => 20 + [80, 50, 35][i] || 20), 0, 5000);
  const first = rows.filter((r) => r.now < rows[0].now + 1000), late = rows.filter((r) => r.now > 3000);
  const steady = late[late.length - 1].delay;
  assert.ok(Math.max(...first.map((r) => r.delay)) < steady + 15, `first second up to ${Math.max(...first.map((r) => r.delay))} ms, steady ${steady} ms`);
  let maxStep = 0;
  for (let i = 1; i < rows.length; i++) maxStep = Math.max(maxStep, Math.abs(rows[i].x - rows[i - 1].x));
  assert.ok(maxStep < 0.3, `largest frame-to-frame move ${maxStep} m (5 m/s = 0.083 m per frame): the re-timing is blended`);
});

test('a shared frame clock is ticked only by its owner: puppets sampled mid-frame do not count as frames', () => {
  const f = new FrameClock(), cfg = { stallMin: 40, stallFrames: 2.5 };
  const bufs = [new SnapBuffer(NET, f), new SnapBuffer(NET, f), new SnapBuffer(NET, f)], out = {};
  let t = 0;
  for (let i = 0; i < 60; i++) {
    f.tick(t += 1000 / 60);
    bufs.forEach((b, j) => { b.push({ ts: t, x: i, y: 0, z: 0 }, t); b.sample(t + 2 + j * 2, out); });
  }
  f.tick(t += 180); // a freeze ends
  bufs.forEach((b, j) => b.sample(t + 2 + j * 2, out));
  assert.ok(Math.abs(f.dt - 1000 / 60) < 1, `usual frame ${f.dt.toFixed(1)} ms`);
  assert.ok(f.stalled(t + 10, cfg), 'messages handed over after this frame still count as delayed by the freeze');
});
