// SOUND2: air absorption and travel delay by distance, the tail's space from shooter and listener, the stereo
// elevation cue, the supersonic crack law, per-category gain points and the bed without an audible loop.
// Node only (a small fake AudioContext); the renders that measure the sound are tools/sound2-check.mjs.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { airCutoff, travelDelay } from '../src/audio_space.js';
import { blendSpace, listenerShare, elevationCut, crackGain, crackVariant, passAudible, catTable, setCat } from '../src/audio_env.js';
import { AudioSys } from '../src/audio.js';
import { SPACE, PASSBY, LISTEN_SPACE, CATEGORIES, AMB_BED } from '../src/config_audio.js';

const param = (v = 0) => ({ value: v, inputs: [], setValueAtTime(x) { this.value = x; }, linearRampToValueAtTime(x) { this.value = x; }, exponentialRampToValueAtTime(x) { this.value = x; },
  setTargetAtTime(x) { this.value = x; }, cancelScheduledValues() {} });
function fakeCtx() {
  const node = (extra) => ({ connect(to) { if (to && to.inputs) to.inputs.push(this); }, disconnect() {}, ...extra });
  const ctx = {
    sampleRate: 16000, state: 'running', currentTime: 0, destination: node(), sources: [], oscs: [],
    listener: { positionX: param(), positionY: param(), positionZ: param(), forwardX: param(), forwardY: param(), forwardZ: param(-1), upX: param(), upY: param(1), upZ: param() },
    createGain: () => node({ gain: param(1) }),
    createBiquadFilter: () => node({ frequency: param(1000), Q: param(1), gain: param(0), type: '' }),
    createStereoPanner: () => node({ pan: param(0) }),
    createPanner: () => node({ positionX: param(), positionY: param(), positionZ: param() }),
    createDynamicsCompressor: () => node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createConvolver: () => node({ buffer: null }),
    createOscillator() { const o = node({ frequency: param(440), type: 'sine', start() {}, stop() { o.stopped = true; } }); ctx.oscs.push(o); return o; },
    createBufferSource() { const s = node({ buffer: null, loop: false, playbackRate: param(1), start(t, off) { s.when = t; s.offset = off; }, stop() { s.stopped = true; } }); ctx.sources.push(s); return s; },
    createBuffer: (ch, n, sr) => fakeBuffer(n, sr),
    decodeAudioData: () => Promise.resolve(fakeBuffer(800, 16000)),
    resume: () => Promise.resolve(), suspend: () => Promise.resolve(),
  };
  return ctx;
}
function fakeBuffer(n, sr) {
  const d = new Float32Array(n);
  return { numberOfChannels: 1, length: n, sampleRate: sr, duration: n / sr, getChannelData: () => d, copyToChannel(s) { d.set(s); } };
}
async function sys() {
  const A = new AudioSys();
  let seed = 7; A.rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  A.init(fakeCtx());
  await A.ready;
  A.world.physics = { los: () => true, raycast: () => false };
  return A;
}

describe('SOUND2 distance', () => {
  test('air absorption follows the 3 dB point of ISO 9613-1 absorption, clamped', () => {
    const A = SPACE.air;
    assert.equal(airCutoff(0), A.near);
    assert.equal(airCutoff(5), A.near);
    for (const [d, hz] of [[50, 5639], [200, 2371], [400, 1537]]) assert.ok(Math.abs(airCutoff(d) - hz) / hz < 0.01, d + ' m');
    assert.equal(airCutoff(1e6), A.min);
    let last = Infinity;
    for (let d = 10; d < 2000; d += 10) { const c = airCutoff(d); assert.ok(c <= last); last = c; }
    // at the cutoff the accumulated absorption is 3 dB
    const d = 120, f = airCutoff(d);
    assert.ok(Math.abs(A.dbPerM * Math.pow(f / A.refHz, A.exp) * d - 3) < 0.01);
  });

  test('the report of a far shot arrives by the speed of sound beyond 200 m', () => {
    assert.ok(Math.abs(travelDelay(400) - 400 / SPACE.c) < 1e-9);
    assert.equal(travelDelay(1e5), SPACE.maxDelay);
    assert.ok(SPACE.maxDelay >= 1.2);
  });
});

describe('SOUND2 space', () => {
  const src = { open: 1, urban: 0, indoor: 0, room: 0 }, lis = { open: 0, urban: 1, indoor: 0, room: 0 };
  test('next to you the shooter\'s space alone; further away the listener\'s space joins', () => {
    assert.deepEqual(blendSpace(src, lis, 0, {}), src);
    const far = blendSpace(src, lis, 500, {});
    assert.ok(Math.abs(far.urban - LISTEN_SPACE.share) < 1e-9 && Math.abs(far.open - (1 - LISTEN_SPACE.share)) < 1e-9);
    const mid = blendSpace(src, lis, LISTEN_SPACE.at / 2, {});
    assert.ok(Math.abs(mid.open + mid.urban + mid.indoor + mid.room - 1) < 1e-9);
    assert.ok(mid.urban > 0 && mid.urban < far.urban);
    assert.deepEqual(blendSpace(src, null, 100, {}), src);
    assert.equal(listenerShare(-1), 0);
  });

  test('the stereo path darkens a source below, not one level or above', () => {
    assert.equal(elevationCut(0, 5), 1);
    assert.equal(elevationCut(4, 5), 1);
    assert.equal(elevationCut(-1, 5), 1, 'a step down is not a floor below');
    const below = elevationCut(-3, 5);
    assert.ok(below < 0.8 && below >= 0.5, String(below));
    assert.ok(elevationCut(-3, 20) > below, 'shallower from further away');
    assert.equal(elevationCut(NaN, 5), 1);
  });
});

describe('SOUND2 crack', () => {
  test('the crack falls as miss^-3/4 out to PASSBY.crack and lengthens with the miss', () => {
    assert.equal(crackGain(0.5), PASSBY.gain);
    assert.ok(Math.abs(crackGain(3) - PASSBY.gain * Math.pow(3, -0.75)) < 1e-9);
    assert.equal(crackGain(PASSBY.crack + 0.1), 0);
    let last = Infinity;
    for (let m = 0.5; m <= PASSBY.crack; m += 0.5) { const g = crackGain(m); assert.ok(g <= last && g > 0); last = g; }
    assert.deepEqual([crackVariant(1, 3), crackVariant(3, 3), crackVariant(8, 3), crackVariant(8, 2)], [0, 1, 2, 1]);
  });

  test('supersonic rounds crack far out, subsonic ones only whizz close by', () => {
    assert.equal(passAudible(8, 880), true);
    assert.equal(passAudible(PASSBY.crack + 1, 880), false);
    assert.equal(passAudible(1.5, 300), true);
    assert.equal(passAudible(3, 300), false);
  });

  test('a crack at 8 m opens one voice; a subsonic round at 8 m opens none', async () => {
    const A = await sys();
    const n0 = A.voices.started;
    A.whiz(0, 8, 8, 1.6, 0, 880);
    assert.equal(A.voices.started, n0 + 1);
    A.whiz(0, 8, 8, 1.6, 0, 300);
    assert.equal(A.voices.started, n0 + 1);
  });
});

describe('SOUND2 gain points', () => {
  test('the table holds every category at 1; the setter clamps and validates', () => {
    const t = catTable();
    assert.deepEqual(Object.keys(t), CATEGORIES);
    for (const c of CATEGORIES) assert.equal(t[c], 1);
    assert.equal(setCat(t, 'steps', 0.4), true); assert.equal(t.steps, 0.4);
    assert.equal(setCat(t, 'steps', 9), true); assert.equal(t.steps, 2);
    assert.equal(setCat(t, 'steps', -1), true); assert.equal(t.steps, 0);
    assert.equal(setCat(t, 'steps', 'loud'), false);
    assert.equal(setCat(t, 'toString', 1), false);
    assert.equal(setCat(t, 'rain', 1), false);
  });

  test('a gain point scales the voice of a sound that starts after it is set', async () => {
    const A = await sys();
    const last = () => A.voices.live[A.voices.live.length - 1].out.gain.value;
    const pos = { x: 0, y: 1.45, z: -20 };
    A.gunshot('ar', 0, 0, pos); const full = last();
    assert.equal(A.setMod('shots', 0.5), true);
    A.gunshot('ar', 0, 0, pos); const half = last();
    // the shot level carries a random +-8 % per shot: the ratio sits well under 0.6
    assert.ok(half / full < 0.6 && half / full > 0.4, String(half / full));
    A.setMod('impacts', 0);
    A.impact('metal', 0, 1, -5);
    assert.equal(last(), 0);
    assert.equal(A.setMod('bogus', 1), false);
  });
});

describe('SOUND2 bed', () => {
  async function withBed() {
    const A = await sys();
    const bed = fakeBuffer(16000 * 13, 16000);
    A.pack = { get: (k) => (k.startsWith('bed_') ? bed : null), gain: () => 1, want() {}, release() {}, tick() {}, queue: [] };
    A.world.mapKey = 'pier';
    A.ambience.setMap('pier');
    A.ambience.update(0.1, { rain: 0, wind: 0 });
    return { A, beds: A.ctx.sources.filter((s) => s.buffer === bed && s.loop) };
  }
  test('two copies of the bed at different rates, each swayed by its own slow LFO', async () => {
    const { A, beds } = await withBed();
    const rates = beds.map((s) => s.playbackRate.value).sort();
    assert.ok(rates.includes(1) && rates.includes(AMB_BED.rate2), JSON.stringify(rates));
    const lfo = A.ctx.oscs.filter((o) => AMB_BED.lfo.includes(o.frequency.value));
    assert.equal(lfo.length, 2);
    A.ambience.setMap('town');
    assert.ok(lfo.every((o) => o.stopped), 'the LFOs stop with their beds');
  });

  test('indoors the bed is muffled and the room tone comes up; outdoors it goes back', async () => {
    const { A } = await withBed();
    const amb = A.ambience;
    assert.equal(amb.synth.gain.value, 0);
    A.world.indoor = 1; amb.update(0.2, {});
    assert.ok(Math.abs(amb.bedOut.f.frequency.value - AMB_BED.indoorCut) < 1);
    assert.ok(Math.abs(amb.bedOut.g.gain.value - AMB_BED.indoorGain) < 1e-9);
    assert.ok(Math.abs(amb.synth.gain.value - AMB_BED.roomTone) < 1e-9);
    A.world.indoor = 0; amb.update(0.3, {});
    assert.ok(amb.bedOut.f.frequency.value > 17000);
    assert.equal(amb.synth.gain.value, 0);
  });
});
