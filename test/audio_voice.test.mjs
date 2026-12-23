// Voice cap and priority (src/audio_voice.js), event hooks (src/audio_hooks.js) and the AudioSys entry
// points other systems call, against a fake Web Audio context (no browser).
import test from 'node:test';
import assert from 'node:assert/strict';
import { VoicePool } from '../src/audio_voice.js';
import { hookAudio } from '../src/audio_hooks.js';
import { emitSoldier } from '../src/soldier_events.js';
import { AudioSys } from '../src/audio.js';
import { step, shot } from '../src/audio_events.js';
import { duckAmbience } from '../src/audio_mix_states.js';
import { matchRules } from '../src/rules.js';
import { HOOKS, MIX_STATES, SPACE } from '../src/config_audio.js';
import { STEP_FOOTING } from '../src/config_steps.js';

function param(v = 0) { return { value: v, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} }; }
function node(extra = {}) { return { connect() {}, disconnect() {}, ...extra }; }
function fakeCtx() {
  const ctx = {
    currentTime: 0, made: 0,
    createGain: () => { ctx.made++; return node({ gain: param(1) }); },
    createBiquadFilter: () => { ctx.made++; return node({ frequency: param(1000), Q: param(1), type: '' }); },
    createStereoPanner: () => { ctx.made++; return node({ pan: param(0) }); },
    createPanner: () => { ctx.made++; return node({ positionX: param(), positionY: param(), positionZ: param() }); },
    createBufferSource: () => { ctx.made++; return node({ buffer: null, playbackRate: param(1), start() {}, stop() {} }); },
  };
  return ctx;
}
function fakeSys() {
  const ctx = fakeCtx();
  return { ctx, sfx: node(), revIn: node(), revOut: node(), relPan: () => 0.5 };
}
const BUF = { duration: 0.5 };

test('voices: cap respected, quieter / older ones stolen, unimportant new ones dropped', () => {
  const sys = fakeSys(), V = new VoicePool(sys);
  V.cap = 3;
  const open = (prio) => V.open({ prio, at: sys.ctx.currentTime, dur: 1, pos: { x: 1, y: 0, z: 0 }, gain: 1, cutoff: 5000, sendIn: 0.1, sendOut: 0.1 });
  for (const p of [5, 1, 9]) V.layer(open(p), BUF);
  assert.equal(V.count, 3);
  assert.equal(open(0.5), null);            // less important than everything playing: dropped
  assert.equal(V.dropped, 1);
  const v = open(4);                         // steals the prio-1 voice
  assert.ok(v);
  assert.equal(V.stolen, 1);
  assert.equal(V.live.filter((x) => x.dying).length, 1);
  sys.ctx.currentTime = 0.1; V.sweep(0.1);   // the stolen one has faded and is freed
  assert.equal(V.count, 3);
  // age: a voice well past its start counts for less than a fresh one of the same class
  sys.ctx.currentTime = 2; V.sweep(0); V.live.forEach((x) => { x.end = 10; });
  assert.ok(open(5));
  assert.equal(V.stolen, 2);
});

test('voices: finished sounds are swept; quality sets the cap (touch is capped lower)', () => {
  const sys = fakeSys(), V = new VoicePool(sys);
  V.layer(V.open({ prio: 1, at: 0, dur: 0.2, pos: null, gain: 1 }), BUF);
  V.sweep(5);
  assert.equal(V.count, 0);
  V.setQuality('ultra', false); const hi = V.cap;
  V.setQuality('ultra', true); assert.ok(V.cap < hi);
});

test('hooks: impacts, cases and soldier events reach the sound', () => {
  const calls = [];
  const sys = { rnd: () => 0.99, stepEvent: {}, impact: (...a) => calls.push(['impact', ...a]), ricochet: () => calls.push(['ric']), tink: (...a) => calls.push(['tink', ...a]),
    footstepAt: (e, action) => calls.push(['step', e.id, action]), bodyFall: () => calls.push(['fall']) };
  const fxL = {};
  const root = {}, me = {};
  const game = { time: 3, fx: { on: (t, fn) => { fxL[t] = fn; return () => delete fxL[t]; } },
    roster: { localId: 1, list: [{ id: 1, ent: { id: 1, model: { root: me } } }, { id: 7, ent: { id: 7, team: 1, model: { root } } }] } };
  const off = hookAudio(sys, game);
  fxL.impact({ x: 1, y: 2, z: 3, material: 'metal', big: false });
  fxL.casing({ x: 0, y: 0, z: 0, material: 'concrete', speed: 2, type: 'rifle' });
  emitSoldier('footstep', root, { x: 0, y: 0, z: 0 }, 'l', 6);
  emitSoldier('footstep', me, { x: 0, y: 0, z: 0 }, 'l', 6);   // the local player's own model: ignored
  emitSoldier('land', root, { x: 0, y: 0, z: 0 }, 5);
  emitSoldier('bodyFall', root, { x: 0, y: 0, z: 0 }, 3);
  off();
  emitSoldier('bodyFall', root, { x: 0, y: 0, z: 0 }, 3);       // unsubscribed
  assert.deepEqual(calls.map((c) => c[0]), ['impact', 'tink', 'step', 'step', 'fall']);
  assert.equal(calls[2][2], 'sprint');
  assert.equal(calls[3][2], 'land');
  assert.equal(sys.stepEvent[7], 3);
});

test('AudioSys entry points are safe before the context exists', () => {
  const A = new AudioSys();
  assert.doesNotThrow(() => {
    A.gunshot('ar', 10, 0.3); A.gunshot('ar', 0, 0, { x: 1, y: 1, z: 1 }); A.step(true); A.step(false, 0, 5, { id: 3, body: { x: 1, y: 0, z: 1 }, team: 0 });
    A.whiz(0.2, 1, 0, 1.6, 0, 880); A.impact('metal', 0, 0, 0); A.casing('rifle', 0, 0, 0); A.tink('rifle', 0, 0, 0, 'concrete', 3);
    A.bodyFall(0, 0, 0); A.footstepAt({ x: 0, y: 0, z: 0 }, 'land'); A.ricochet(0, 0, 0); A.explosion(4, 0, { x: 0, y: 0, z: 0 }); A.land(6);
    A.hit(true); A.kill(); A.ui(); A.magIn(); A.update(0.016, { camera: null });
  });
});

test('AudioSys.step skips distance-based steps while a soldier sends its own', () => {
  const A = new AudioSys();
  const seen = [];
  A.footstepAt = (e, a) => seen.push(a);
  A.game = { time: 10 };
  const bot = { id: 4, body: { x: 0, y: 0, z: 0 }, team: 1 };
  A.step(false, 0, 3, bot);
  A.stepEvent[4] = 9.5;
  A.step(false, 0, 3, bot);
  A.game.time = 10 + HOOKS.fresh + 1;
  A.step(true, 0, 3, bot);
  assert.deepEqual(seen, ['walk', 'sprint']);
});

test('AudioSys.init builds its graph without shadowing any method (e.g. ui())', async () => {
  const ctx = fakeCtx();
  Object.assign(ctx, {
    sampleRate: 24000, state: 'suspended', destination: node(), listener: {},
    createDynamicsCompressor: () => node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createConvolver: () => node({ buffer: null }),
    createOscillator: () => node({ frequency: param(), start() {}, stop() {} }),
    createBuffer: (ch, n, sr) => { const d = Array.from({ length: ch }, () => new Float32Array(n)); return { numberOfChannels: ch, length: n, sampleRate: sr, duration: n / sr, getChannelData: (c) => d[c] }; },
    decodeAudioData: (ab, ok, err) => { err(new Error('no decoder')); },
  });
  const A = new AudioSys();
  const methods = Object.getOwnPropertyNames(AudioSys.prototype).filter((k) => k !== 'constructor');
  A.init(ctx);
  await A.ready;
  for (const k of methods) assert.equal(typeof A[k], 'function', k + ' was shadowed by a property');
  assert.ok(A.sfx && A.uiBus && A.revIn && A.revOut && A.limiter);
  assert.doesNotThrow(() => { A.ui(); A.hit(false); A.gunshot('ar', 0, 0); A.gunshot('ar', 0, 0, { x: 0, y: 1.5, z: -20 }); A.step(false); });
});

test('footsteps: soldier l/r foot tokens normalize to 0/1 and produce distinct left/right rate and gain', () => {
  const seen = [];
  const sys = {
    rnd: () => 0.5, stepEvent: {}, impact() {}, ricochet() {}, tink() {}, bodyFall() {},
    footstepAt: (e, action, team, pos, foot) => seen.push({ id: e.id, action, foot }),
  };
  const root = {};
  const game = {
    time: 5, fx: null,
    roster: { localId: 1, list: [{ id: 7, ent: { id: 7, team: 1, crouching: false, body: { vx: 0, vz: 0 }, yaw: 0, model: { root } } }] },
  };
  const off = hookAudio(sys, game);
  emitSoldier('footstep', root, { x: 0, y: 0, z: 0 }, 'l', 4);
  emitSoldier('footstep', root, { x: 0, y: 0, z: 0 }, 'r', 4);
  off();
  assert.deepEqual(seen.map((s) => s.foot), [0, 1]);

  const layers = [];
  const fakeStepSys = {
    live: () => true,
    rnd: () => 0.5,
    ctx: { currentTime: 0 },
    wet: 0, snow: 0,
    steps: node(),
    world: { map: { ground: 'concrete', outdoor: 'open' }, indoor: 0, place() {} },
    voices: { hrtf: false, open: (o) => ({ o }), layer: (v, buf, gain, rate) => layers.push({ buf, gain, rate, voiceGain: v.o.gain }) },
    bank: { step: (surf, part, i) => ({ surf, part, i }), gear: (i) => ({ part: 'gear', i }) },
  };
  step(fakeStepSys, null, 'walk', 'concrete', '', 'own', 1, 'l');
  const left = layers.filter((l) => l.buf.part === 'heel').pop();
  step(fakeStepSys, null, 'walk', 'concrete', '', 'own', 1, 'r');
  const right = layers.filter((l) => l.buf.part === 'heel').pop();
  step(fakeStepSys, null, 'walk', 'concrete', '', 'own', 1, -1);
  const neutral = layers.filter((l) => l.buf.part === 'heel').pop();
  assert.ok(left.rate < neutral.rate && right.rate > neutral.rate, `rates l=${left.rate} n=${neutral.rate} r=${right.rate}`);
  assert.ok(left.voiceGain < neutral.voiceGain && right.voiceGain > neutral.voiceGain, `gains l=${left.voiceGain} n=${neutral.voiceGain} r=${right.voiceGain}`);
});

test('footsteps: realistic uses real crouching flag at 2.5 m/s while standard preserves speed threshold', () => {
  const calls = [];
  const sys = {
    rnd: () => 0.5, stepEvent: {}, impact() {}, ricochet() {}, tink() {}, bodyFall() {},
    footstepAt: (e, action) => calls.push(action),
  };
  const root = {};
  const bot = { id: 7, team: 1, crouching: true, body: { vx: 0, vz: -2.5 }, yaw: 0, model: { root } };
  const stdGame = { time: 1, roster: { localId: 1, list: [{ id: 7, ent: bot }] } };
  let off = hookAudio(sys, stdGame);
  emitSoldier('footstep', root, { x: 0, y: 0, z: 0 }, 'l', 2.5);
  off();
  const realGame = { time: 2, matchRules: matchRules('realistic'), roster: { localId: 1, list: [{ id: 7, ent: bot }] } };
  off = hookAudio(sys, realGame);
  emitSoldier('footstep', root, { x: 0, y: 0, z: 0 }, 'r', 2.5);
  off();
  assert.deepEqual(calls, ['walk', 'crouch']);
});

test('footsteps: local player samples per-foot lateral offset on two-material seam with centre fallback', () => {
  const A = new AudioSys();
  A.rnd = () => 0.5;
  A.ctx = { currentTime: 0, state: 'running', listener: {} };
  A.bank = { step: (surf, part, i) => ({ surf, part, i }), gear: (i) => ({ part: 'gear', i }) };
  const plays = [];
  A.voices = {
    hrtf: false,
    open: (o) => ({ o }),
    layer: (v, buf, gain, rate) => { if (buf.part === 'heel') plays.push({ surf: buf.surf, rate, gain: v.o.gain }); },
  };
  let rays = 0;
  let dropOffset = false;
  const seamPhysics = {
    raycast(ox, oy, oz, dx, dy, dz, max, hit) {
      rays++;
      if (dropOffset && Math.abs(ox) > 0.01) return false;
      hit.solid = { surface: ox < 0 ? 'concrete' : 'wood' };
      hit.t = 0.1;
      return true;
    },
  };
  A.world.physics = seamPhysics;
  A.world.map = { ground: 'concrete', outdoor: 'open' };
  const player = { body: { x: 0, y: 0, z: 0, vx: 0, vz: -4 }, yaw: 0, crouching: false };
  A.game = { player, time: 0 };

  for (let i = 0; i < 20; i++) A.step(false, 0, 0, null, i % 2, { vx: 0, vz: -4, yaw: 0 });
  assert.equal(rays, 20, 'replaces the centre ray rather than adding an extra ray');
  const surfs = plays.map((p) => p.surf);
  for (let i = 0; i < 20; i++) assert.equal(surfs[i], i % 2 === 0 ? 'concrete' : 'wood');
  assert.ok(plays[0].rate < plays[1].rate && plays[0].gain < plays[1].gain);

  // Centre fallback when offset ray misses support
  dropOffset = true;
  plays.length = 0;
  A.step(false, 0, 0, null, 0, { vx: 0, vz: -4, yaw: 0 });
  assert.equal(plays[0].surf, 'wood', 'falls back to centre ground sample at x=0');

  // Yaw rotation: facing -X (yaw = Math.PI / 2), left foot (0) offsets +Z, right foot (1) offsets -Z
  dropOffset = false;
  plays.length = 0;
  const probedZ = [];
  A.world.physics = {
    raycast(ox, oy, oz, dx, dy, dz, max, hit) {
      probedZ.push(oz);
      hit.solid = { surface: oz > 0 ? 'gravel' : 'metal' };
      hit.t = 0.1;
      return true;
    },
  };
  A.step(false, 0, 0, null, 0, { vx: -4, vz: 0, yaw: Math.PI / 2 });
  A.step(false, 0, 0, null, 1, { vx: -4, vz: 0, yaw: Math.PI / 2 });
  assert.ok(probedZ[0] > 0.05 && probedZ[1] < -0.05);
  assert.deepEqual(plays.map((p) => p.surf), ['gravel', 'metal']);
});

test('ambience dip: timed to distant report arrival, skipped on rejected voice, merges <=40ms and handles out-of-order queue', () => {
  const events = [];
  const makeSys = (cap = 16) => {
    const ctx = {
      currentTime: 0, state: 'running', sampleRate: 24000,
      createGain: () => node({ gain: param(1) }),
      createBiquadFilter: () => node({ frequency: param(1000), Q: param(1), type: '' }),
      createStereoPanner: () => node({ pan: param(0) }),
      createBufferSource: () => node({ buffer: null, playbackRate: param(1), start() {}, stop() {} }),
    };
    const ambGain = {
      value: 1,
      setTargetAtTime(val, at, tau) { events.push({ val, at, tau }); },
      cancelScheduledValues(at) { events.push({ cancel: at }); },
    };
    const A = new AudioSys();
    A.ctx = ctx;
    A.sfx = node();
    A.ambDuck = { gain: ambGain };
    A.voices.cap = cap;
    A.bank = {
      body: () => BUF, far: () => BUF,
      mech: () => BUF, thump: () => BUF,
    };
    A.world.physics = { los: () => true };
    A.rnd = () => 0.5;
    return A;
  };

  // 1. Distant shot at 20 m -> travelDelay = 20 / 343 ~= 58.3 ms; ambience dip must start at v.at, NOT t=0
  const A = makeSys(16);
  shot(A, 'ar', { x: 0, y: 1.5, z: -20 });
  const expected20 = 20 / SPACE.c;
  const firstDip = events.find((e) => e.val !== undefined && e.val < 0.99);
  assert.ok(firstDip, 'ambience dip scheduled');
  assert.ok(Math.abs(firstDip.at - expected20) < 1e-4, `expected dip at ${expected20.toFixed(4)}s, got ${firstDip.at}`);

  // 2. Rejected voice (cap = 0) produces NO ambience dip
  events.length = 0;
  const B = makeSys(0);
  shot(B, 'ar', { x: 0, y: 1.5, z: -5 });
  assert.equal(events.length, 0, 'rejected voice must not schedule an ambience dip');

  // 3. Out-of-order arrivals: 50 m distant shot (at=0.1458s, level=0.35), then 5 m close shot (at=0.0146s, level=0.8)
  events.length = 0;
  const C = makeSys(16);
  const t50 = 50 / SPACE.c, t5 = 5 / SPACE.c;
  assert.equal(duckAmbience(C, 0.35, t50), true);
  events.length = 0;
  assert.equal(duckAmbience(C, 0.8, t5), true);
  const sched = events.filter((e) => e.val !== undefined);
  const closeDip = sched.find((e) => Math.abs(e.at - t5) < 1e-6);
  assert.ok(closeDip && closeDip.val < 0.75, 'closer stronger dip starts at 5m arrival');
  // At t50, the close shot is still inside its hold (t5 + 0.35), so it must NOT jump up to 1 or step down in level
  const atT50 = sched.filter((e) => Math.abs(e.at - t50) < 1e-6);
  assert.equal(atT50.length, 0, 'close dip stays held past 50m arrival');
  const afterCloseHold = sched.find((e) => Math.abs(e.at - (t5 + MIX_STATES.ambDuck.hold)) < 1e-6);
  assert.ok(afterCloseHold && afterCloseHold.val < 0.99 && afterCloseHold.val > closeDip.val, 'releases toward 50m level first');
  const finalRelease = sched[sched.length - 1];
  assert.ok(Math.abs(finalRelease.at - (t50 + MIX_STATES.ambDuck.hold)) < 1e-6 && finalRelease.val === 1);

  // 4. Merging within 40 ms retains stronger level and merged window
  events.length = 0;
  const D = makeSys(16);
  duckAmbience(D, 0.3, 0.1);
  duckAmbience(D, 0.8, 0.13);
  assert.equal(D._ambQ.count, 1, 'arrivals within 40 ms merge into one event');
  assert.equal(D._ambQ.items[0].level, 0.8);
  assert.ok(Math.abs(D._ambQ.items[0].at - 0.1) < 1e-6);
  assert.ok(Math.abs(D._ambQ.items[0].end - (0.13 + MIX_STATES.ambDuck.hold)) < 1e-6);

  // 5. Bounded queue of 8 events
  const E = makeSys(16);
  for (let i = 0; i < 12; i++) duckAmbience(E, 0.2 + i * 0.05, 0.2 * (i + 1));
  assert.ok(E._ambQ.count <= 8, `queue bounded at 8, got ${E._ambQ.count}`);
});

test('evolving occlusion: moving listener behind cover updates gain & cutoff for equal-power and HRTF under budget', () => {
  const makePool = (hrtf, blockedRef) => {
    const filterCalls = [], gainCalls = [];
    const ctx = {
      currentTime: 0, state: 'running', sampleRate: 24000,
      createGain: () => node({ gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime(val, at, tau) { gainCalls.push({ val, at, tau }); } } }),
      createBiquadFilter: () => node({ frequency: { value: 1000, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime(val, at, tau) { filterCalls.push({ val, at, tau }); } }, Q: param(1), type: '' }),
      createStereoPanner: () => node({ pan: param(0) }),
      createPanner: () => node({ positionX: param(), positionY: param(), positionZ: param() }),
      createBufferSource: () => node({ buffer: null, playbackRate: param(1), start() {}, stop() {} }),
    };
    const A = new AudioSys();
    A.ctx = ctx; A.sfx = node(); A.revIn = node(); A.revOut = node();
    A.realistic = true;
    A.voices.hrtf = hrtf;
    A.voices.cap = 16;
    A.world.x = 0; A.world.y = 1.6; A.world.z = 0; A.world.fx = 0; A.world.fz = -1;
    A.world.physics = { los: () => !blockedRef.blocked };
    return { A, filterCalls, gainCalls };
  };

  for (const hrtf of [false, true]) {
    const state = { blocked: false };
    const { A, filterCalls, gainCalls } = makePool(hrtf, state);
    A.world.place(0, 1.5, -20, 1, {});
    const v = A.voices.open({ prio: 10, tier: 3, at: 0.058, dur: 2.6, pos: { x: 0, y: 1.5, z: -20 }, gain: 0.5, baseGain: 1, reach: 1, cutoff: 14000, sendIn: 0, sendOut: 0.2, evolve: true });
    assert.ok(v);
    if (hrtf) assert.equal(v.panNode, null, 'HRTF voice has no stereo panNode');
    state.blocked = true;
    A.ctx.currentTime = 0.2;
    A.voices.refresh(0.2);
    assert.ok(filterCalls.length >= 1, `hrtf=${hrtf} filter frequency updates when occluded`);
    assert.ok(filterCalls[0].val <= 650, `occluded cutoff ${filterCalls[0].val}`);
    assert.ok(gainCalls.some((g) => g.val < 0.3), 'occluded gain drops');
    assert.equal(v.at, 0.058, 'arrival time never rescheduled');
  }

  // Budget: 6 voices -> at most 1 refreshed per frame, top 3 prioritized, >= 100 ms interval
  const state = { blocked: false };
  const { A } = makePool(false, state);
  const vs = [];
  for (let i = 0; i < 6; i++) {
    const g = 0.1 * (i + 1);
    vs.push(A.voices.open({ prio: g * 10, tier: 3, at: 0, dur: 2.6, pos: { x: 0, y: 1.5, z: -15 }, gain: g, baseGain: g, reach: 1, cutoff: 14000, sendIn: 0, sendOut: 0.1, evolve: true }));
  }
  state.blocked = true;
  A.world.rays = 0;
  A.ctx.currentTime = 0.15;
  A.voices.refresh(0.15);
  assert.ok(A.world.rays <= 2, `<= 2 LOS rays per frame, got ${A.world.rays}`);
  const refreshedTop3 = vs.slice(3).filter((v) => v.evolveAt === 0.15).length;
  const refreshedLow3 = vs.slice(0, 3).filter((v) => v.evolveAt === 0.15).length;
  assert.equal(refreshedTop3, 1);
  assert.equal(refreshedLow3, 0);
  // Immediately calling again within 100 ms refreshes at most 1 of the other top-3 voices, never the same one twice
  A.ctx.currentTime = 0.16;
  A.voices.refresh(0.16);
  assert.equal(vs.slice(3).filter((v) => v.evolveAt >= 0.15).length, 2);
});
