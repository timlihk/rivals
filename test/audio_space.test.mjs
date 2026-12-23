// Spatial maths of the audio engine (src/audio_space.js) and the world record (src/audio_world.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { distGain, travelDelay, airCutoff, reverbSend, fadeBetween, occlusionLevel, occlusion, behindness, spatial, priority } from '../src/audio_space.js';
import { AudioWorld } from '../src/audio_world.js';
import { SpaceProbe, classifySpace, guessSpace, reflectionDelay } from '../src/audio_space_probe.js';
import { gunLayers, shotSpace, roomSendBalance } from '../src/audio_gun_rec.js';
import { shot } from '../src/audio_events.js';
import { AudioSys } from '../src/audio.js';
import { matchRules } from '../src/rules.js';
import { SPACE, SPACE_PROBE, TAILS } from '../src/config_audio.js';

test('distance gain: 1 inside the reference, falls monotonically, louder sources carry further', () => {
  assert.equal(distGain(0.5), 1);
  let prev = 1;
  for (let d = 3; d < 200; d += 7) { const g = distGain(d); assert.ok(g < prev && g > 0); prev = g; }
  assert.ok(distGain(50, 1.5) > distGain(50, 1));
});

test('sound travels at 343 m/s (capped)', () => {
  assert.ok(Math.abs(travelDelay(34.3) - 0.1) < 1e-9);
  assert.equal(travelDelay(10000), SPACE.maxDelay);
  assert.equal(travelDelay(-1), 0);
});

test('air absorption closes the low-pass with distance, never below the floor', () => {
  assert.ok(airCutoff(0) > 15000);
  assert.ok(airCutoff(30) > airCutoff(80));
  assert.equal(airCutoff(1e5), SPACE.air.min);
});

test('reverb share grows with distance; fades are smooth and clamped', () => {
  assert.ok(reverbSend(60) > reverbSend(5));
  assert.equal(fadeBetween(0, 2, 10), 1); assert.equal(fadeBetween(12, 2, 10), 0);
  const m = fadeBetween(6, 2, 10); assert.ok(m > 0.4 && m < 0.6);
});

test('occlusion: clear, partial, blocked', () => {
  assert.equal(occlusionLevel(true, false), 0);
  assert.equal(occlusionLevel(false, true), 0.5);
  assert.equal(occlusionLevel(false, false), 1);
  const o = {};
  occlusion(1, o); const blocked = { ...o };
  occlusion(0.5, o); const part = { ...o };
  occlusion(0, o);
  assert.equal(o.gain, 1);
  assert.ok(blocked.gain < part.gain && blocked.cutoff < part.cutoff);
});

test('behindness: 0 in front, 1 straight behind', () => {
  assert.equal(behindness(0, -1, 0, -5), 0);
  assert.equal(behindness(0, -1, 0, 5), 1);
  assert.ok(Math.abs(behindness(0, -1, 5, 0)) < 1e-12);
});

test('spatial record: near layers fade out with distance, priority scales with loudness', () => {
  const a = spatial(3, 1, {}), b = spatial(60, 1, {});
  assert.ok(a.mech > b.mech && a.near > b.near && a.gain > b.gain && a.delay < b.delay && a.cutoff > b.cutoff && a.send < b.send);
  assert.equal(b.mech, 0);
  assert.ok(priority(10, 0.5) > priority(10, 0.1));
});

test('AudioWorld.place: occlusion from two rays, indoor sends, behind flag', () => {
  const W = new AudioWorld();
  W.x = 0; W.y = 1.6; W.z = 0; W.fx = 0; W.fz = -1;
  let blocked = true;
  W.physics = { los: (ax, ay) => !blocked || ay > 2.5 };
  const out = {};
  W.place(0, 1.5, -20, 1, out);
  assert.equal(out.occl, 0.5);                   // direct blocked, over the top clear
  blocked = false; W.place(0, 1.5, -20, 1, out);
  assert.equal(out.occl, 0);
  W.place(0, 1.5, 20, 1, out);
  assert.equal(out.back, 1);
  W.sourceIndoor = () => 1;
  W.place(0, 1.5, -20, 1, out);
  assert.ok(out.sendIn > out.sendOut);
  assert.equal(W.relation(-1), 'foe');
  W.myTeam = 0; assert.equal(W.relation(0), 'mate'); assert.equal(W.relation(1), 'foe');
});

test('reflectionDelay uses second-smallest wall, clamps 6..65 ms, blends by enclosure, and keeps classifySpace keys', () => {
  assert.deepEqual(Object.keys(classifySpace(1, [2, 2], 8, {})).sort(), ['indoor', 'open', 'room', 'urban']);
  assert.deepEqual(Object.keys(guessSpace(0, 'open', {})).sort(), ['indoor', 'open', 'room', 'urban']);

  const outlier = reflectionDelay([0.5, 2.0, 2.5, 2.2, 2.1, 2.0, 2.4, 2.3], 8, TAILS.delay, {});
  assert.equal(outlier.wallDist, 2.0);
  assert.ok(Math.abs(outlier.delay - (4.0 / SPACE.c)) < 1e-6);

  const tiny = reflectionDelay([0.8, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0], 8, TAILS.delay, {});
  assert.equal(tiny.delay, 0.006);

  const classroom = reflectionDelay([4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5], 8, TAILS.delay, {});
  assert.ok(Math.abs(classroom.delay - (9.0 / SPACE.c)) < 1e-6);

  const hall = reflectionDelay([12, 12, 12, 12, 12, 12, 12, 12], 8, TAILS.delay, {});
  assert.equal(hall.delay, 0.065);

  const open = reflectionDelay([], 8, TAILS.delay, {});
  assert.equal(open.delay, TAILS.delay);

  const partial = reflectionDelay([12, 12, 12, 12], 8, TAILS.delay, {});
  assert.ok(Math.abs(partial.delay - (TAILS.delay + (0.065 - TAILS.delay) * 0.5)) < 1e-6);
});

test('SpaceProbe.warm primes listener cell on first Realistic frame for first-shot reflection delay and sends', () => {
  const param = (v = 0) => ({ value: v, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = (extra = {}) => ({ connect() {}, disconnect() {}, ...extra });
  const starts = [];
  const opened = [];
  const makeSys = (realistic) => {
    const A = new AudioSys();
    A.rnd = () => 0.5;
    A.ctx = {
      currentTime: 0, state: 'running', sampleRate: 24000,
      listener: { setPosition() {}, setOrientation() {} },
      createGain: () => node({ gain: param(1) }),
      createBiquadFilter: () => node({ frequency: param(1000), Q: param(1), type: '' }),
      createStereoPanner: () => node({ pan: param(0) }),
      createBufferSource: () => node({ buffer: null, playbackRate: param(1), start(t) { starts.push(t); }, stop() {} }),
    };
    A.sfx = node(); A.revIn = node({ buffer: true }); A.revOut = node({ buffer: true }); A.ambDuck = { gain: param(1) };
    A._planned = 'school';
    A.bank = {
      queue: [], warm() {},
      body: () => ({ duration: 0.4 }), far: () => ({ duration: 0.4 }),
      mech: () => ({ duration: 0.1 }), thump: () => ({ duration: 0.1 }),
    };
    A.ambience = { update() {}, setMap() {} };
    const tailBuf = { duration: 0.8, isTail: true };
    A.pack = { get: (k) => (k.startsWith('tail_') ? tailBuf : null), gain: () => 1, tick() {} };
    A.voices = {
      hrtf: false, cap: 16,
      open(o) { opened.push(o); return { ...o, nodes: [], srcs: [], input: node(), out: node({ gain: param(o.gain) }) }; },
      layer(v, buf, gain, rate, delay = 0) { if (buf && buf.isTail) starts.push({ tailDelay: delay }); },
      orient() {}, refresh() {}, sweep() {}, setQuality() {},
    };
    const roomPhys = {
      los: () => true,
      raycast(ox, oy, oz, dx, dy, dz, max, hit) {
        hit.t = Math.abs(dy) > 0.5 ? 3 : 4.5;
        return hit.t <= max;
      },
    };
    const game = {
      state: 'live',
      matchRules: realistic ? matchRules('realistic') : undefined,
      camera: { matrixWorld: { elements: [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,1.6,0,1] } },
      physics: roomPhys,
      player: { hp: 100, alive: true, body: { x: 0, y: 0, z: 0 } },
      weather: null, fx: null, mapKey: 'school',
    };
    return { A, game };
  };

  // Standard: update does NOT warm listener cell before first shot
  const std = makeSys(false);
  std.A.update(0.016, std.game);
  assert.equal(std.A.space.probes, 0);
  shot(std.A, 'ar', null);
  assert.ok(Math.abs(starts[0].tailDelay - (TAILS.delay + 0.0015)) < 1e-9, `std tailDelay ${starts[0].tailDelay}`);

  // Realistic: update warms listener cell (<= 1 probe/frame), so first shot uses 4.5 m classroom delay (~26.2 ms + bodyAt)
  starts.length = 0; opened.length = 0;
  const real = makeSys(true);
  real.A.update(0.016, real.game);
  assert.equal(real.A.space.probes, SPACE_PROBE.perFrame);
  shot(real.A, 'ar', null);
  assert.ok(Math.abs(starts[0].tailDelay - (9.0 / SPACE.c + 0.0015)) < 1e-4, `expected ~26.2ms + bodyAt tail delay, got ${starts[0].tailDelay}`);

  // Spatial send balance differentiates small room vs open field even without pack
  const small = roomSendBalance(classifySpace(1, [2, 2, 2, 2, 2, 2, 2, 2], 8, {}), {});
  const field = roomSendBalance(classifySpace(0, [], 8, {}), {});
  assert.ok(small.inW > field.inW && field.outW > small.outW);
});
