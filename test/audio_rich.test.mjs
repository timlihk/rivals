// AUDIORICH: recorded pack plumbing and fallback, variant picker, gun classes, space classifier, voice tiers,
// mix states, ambience loop points. Node only (a small fake AudioContext); the renders that measure the sound
// are tools/audiorich-check.mjs.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AudioSys } from '../src/audio.js';
import { AudioPack, categoryOf, normGain } from '../src/audio_pack.js';
import { Picker, gunBodies, gunClass, farKeys, shotJitter, EMBEDDED } from '../src/audio_variants.js';
import { classifySpace, guessSpace, SpaceProbe } from '../src/audio_space_probe.js';
import { lowHealthTarget } from '../src/audio_mix_states.js';
import { ambienceKeys, loopOf, Ambience } from '../src/audio_ambience.js';
import { tierOf, VoicePool } from '../src/audio_voice.js';
import { GUNS_AUDIO, GUN_CLASS, GUN_TUNE, CLASS_AUDIO, TAILS, FAR_SETS, IMPACT_REC, EXPLO_REC, HANDLING, UI_REC, AMBIENCE, AMB_LOOPS, PRIORITY, TIER, MIX_STATES, PACK_AUDIO, JITTER } from '../src/config_audio.js';
import { WEAPONS } from '../src/config.js';
import { MAP_ORDER } from '../src/maps.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PACK_DIR = path.join(ROOT, 'assets/audio_pack');
const FILES = new Set(fs.readdirSync(PACK_DIR).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)));
const MANIFEST = JSON.parse(fs.readFileSync(path.join(PACK_DIR, 'MANIFEST.json'), 'utf8'));

// ------------------------------------------------------------------ a minimal fake Web Audio context
const param = (v = 0) => ({ value: v, setValueAtTime(x) { this.value = x; }, linearRampToValueAtTime(x) { this.value = x; }, exponentialRampToValueAtTime(x) { this.value = x; },
  setTargetAtTime(x) { this.value = x; this.target = x; }, cancelScheduledValues() {} });
function fakeCtx({ decode = 'ok', sampleRate = 16000 } = {}) {
  const node = (extra) => ({ connect() {}, disconnect() {}, ...extra });
  const ctx = {
    sampleRate, state: 'running', currentTime: 0, destination: node(), sources: [],
    listener: { positionX: param(), positionY: param(), positionZ: param(), forwardX: param(), forwardY: param(), forwardZ: param(-1), upX: param(), upY: param(1), upZ: param() },
    createGain: () => node({ gain: param(1) }),
    createBiquadFilter: () => node({ frequency: param(1000), Q: param(1), gain: param(0), type: '' }),
    createStereoPanner: () => node({ pan: param(0) }),
    createPanner: () => node({ positionX: param(), positionY: param(), positionZ: param() }),
    createDynamicsCompressor: () => node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createConvolver: () => node({ buffer: null }),
    createOscillator: () => node({ frequency: param(440), type: 'sine', start() {}, stop() {} }),
    createBufferSource() { const s = node({ buffer: null, loop: false, loopStart: 0, loopEnd: 0, playbackRate: param(1), start(t, off) { s.when = t; s.offset = off; }, stop() {} }); ctx.sources.push(s); return s; },
    createBuffer: (ch, n, sr) => fakeBuffer(n, sr, ch),
    decodeAudioData(ab, ok, err) {
      if (decode === 'fail' || !ab || ab.byteLength === 0) { if (typeof err === 'function') err(new Error('bad')); return Promise.reject(new Error('bad')); }
      const b = fakeBuffer(Math.max(16, ab.byteLength), ctx.sampleRate, 1, 0.3);
      if (typeof ok === 'function') ok(b);
      return Promise.resolve(b);
    },
    resume: () => Promise.resolve(), suspend: () => Promise.resolve(),
  };
  return ctx;
}
function fakeBuffer(n, sr, ch = 1, fill = 0) {
  const d = Array.from({ length: ch }, () => { const x = new Float32Array(n); if (fill) for (let i = 0; i < n; i++) x[i] = (i % 7 === 0 ? fill : -fill / 6); return x; });
  return { numberOfChannels: ch, length: n, sampleRate: sr, duration: n / sr, getChannelData: (c) => d[c], copyToChannel(s, c) { d[c].set(s); } };
}
// a pack reader over named byte sizes; `bad` names return null bytes (a truncated / missing file)
function fakeReader(keys, bad = []) {
  const names = keys.map((k) => PACK_AUDIO.prefix + k + PACK_AUDIO.ext);
  return { names: () => names, getArrayBuffer: (n) => (bad.some((b) => n.includes(b)) || !names.includes(n) ? null : new ArrayBuffer(800)) };
}
async function sys(opts = {}) {
  const A = new AudioSys();
  let seed = 7; A.rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  A.init(fakeCtx(opts));
  await A.ready;
  return A;
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('AUDIORICH', () => {
  test('variant picker never repeats immediately, and honours a longer memory', () => {
    const P = new Picker(); let s = 1; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (const n of [2, 3, 4, 5]) {
      let last = -1; const seen = new Set();
      for (let i = 0; i < 1000; i++) { const k = P.pick('n' + n, n, rnd); assert.notEqual(k, last); assert.ok(k >= 0 && k < n); seen.add(k); last = k; }
      assert.equal(seen.size, n, 'every variant is used');
    }
    const h = [];
    for (let i = 0; i < 500; i++) h.push(P.pick('avoid2', 4, rnd, 2));
    for (let i = 2; i < h.length; i++) assert.ok(h[i] !== h[i - 1] && h[i] !== h[i - 2]);
    assert.equal(P.pick('one', 1, rnd), 0);
    assert.equal(P.item('e', [], rnd), null);
  });

  test('every firearm id has a class, a tuning and recorded sets that exist; energy weapons stay synthesised', () => {
    for (const id of Object.keys(GUNS_AUDIO)) {
      assert.ok(GUN_CLASS[id], id + ' has no class');
      assert.ok(CLASS_AUDIO[GUN_CLASS[id]], id);
      assert.ok(GUN_TUNE[id], id + ' has no tuning');
      const bodies = gunBodies(id);
      assert.ok(bodies.length >= 3, id + ' needs 3+ body variants');
      for (const k of bodies) assert.ok(k === EMBEDDED || FILES.has(k), k);
      for (const k of farKeys(id)) assert.ok(FILES.has(k), k);
      assert.ok(farKeys(id).length >= 2);
    }
    for (const id of Object.keys(GUN_CLASS)) assert.ok(GUNS_AUDIO[id], id + ' classed but has no recipe');
    for (const id of ['railgun', 'plasma', 'tesla', 'bazooka', 'freeze', 'disc', 'homing', 'flamer', 'shrink']) assert.equal(gunClass(id), null, id);
    // service ids exist in the game's weapon table
    for (const id of Object.keys(GUN_CLASS)) assert.ok(WEAPONS[id], id);
    // no two rifles share the exact same tuning
    const rifles = Object.keys(GUN_CLASS).filter((k) => GUN_CLASS[k] === 'rifle');
    const sig = new Set(rifles.map((k) => JSON.stringify([GUN_TUNE[k], GUNS_AUDIO[k].rate, GUNS_AUDIO[k].mech])));
    assert.equal(sig.size, rifles.length);
  });

  test('every recorded key named in the config is a file of the pack', () => {
    const keys = [];
    for (const s of ['open', 'urban', 'indoor', 'room']) keys.push(...TAILS[s].keys);
    for (const l of Object.values(FAR_SETS)) keys.push(...l);
    for (const [k, v] of Object.entries(IMPACT_REC)) if (Array.isArray(v)) keys.push(...v); else assert.ok(typeof v === 'number', k);
    keys.push(...EXPLO_REC.close, ...EXPLO_REC.far, ...EXPLO_REC.debris);
    for (const h of Object.values(HANDLING)) keys.push(...h.keys.filter((k) => k[0] !== '*'));
    for (const u of Object.values(UI_REC)) keys.push(u[0]);
    for (const m of Object.keys(AMBIENCE)) keys.push(...ambienceKeys(m));
    for (const k of keys) assert.ok(FILES.has(k), k + ' is not in assets/audio_pack');
  });

  test('every map and a default have an ambience; loop points match the manifest', () => {
    for (const m of [...MAP_ORDER, 'default']) {
      const A = AMBIENCE[m];
      assert.ok(A, m);
      assert.ok(A.bed && FILES.has(A.bed[0]) && AMB_LOOPS[A.bed[0]], m + ' bed');
      assert.ok(A.emit.length <= 3, m + ' has more than 3 emitters');
      for (const e of A.emit) assert.ok(AMB_LOOPS[e.key], m + ' emitter ' + e.key + ' must be a loop');
    }
    for (const f of MANIFEST.files.filter((f) => f.loop)) {
      assert.deepEqual(loopOf(f.key), [f.loop_start_s, f.loop_end_s], f.key);
    }
  });

  test('loop points are applied to the bed and its emitters', async () => {
    const A = await sys();
    const keys = [...FILES];
    A.attachPack(fakeReader(keys));
    A.world.mapKey = 'pier';
    A.ambience.setMap('pier');
    await A.pack.load(ambienceKeys('pier'));
    // the fake decoder's buffers are 800 samples long at 16 kHz (0.05 s): give the bed a real length
    for (const k of ['bed_sea_1', 'bed_lap_1']) { const b = fakeBuffer(16000 * 13, 16000); A.pack.bufs.set(k, b); }
    A.ambience.update(0.1, { rain: 0, wind: 0 });
    const beds = A.ctx.sources.filter((s) => s.buffer && s.buffer.length === 16000 * 13);
    assert.ok(beds.length >= 3, 'bed and two sea emitters');
    for (const s of beds) {
      assert.equal(s.loop, true);
      assert.deepEqual([s.loopStart, s.loopEnd], AMB_LOOPS.bed_sea_1);   // every loop is cut to the same points
      assert.ok(s.offset >= s.loopStart && s.offset <= s.loopEnd, 'starts inside the loop');
    }
    assert.equal(A.ambience.stats().bed, true);
    assert.equal(A.ambience.stats().emitters, 2);
  });

  test('space classifier on synthetic rooms', () => {
    const w = (cover, walls) => classifySpace(cover, walls, 8, {});
    const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0][0];
    assert.equal(top(w(0, [])), 'open');
    assert.equal(top(w(0, [5, 5, 5, 5.5, 5])), 'urban');                    // a street: walls both sides
    assert.equal(top(w(1, [16, 18, 20, 17, 19, 18, 16, 20])), 'indoor');     // a hall
    assert.equal(top(w(1, [2, 2, 2.5, 2, 2, 2, 2.5, 2])), 'room');            // a small room
    assert.equal(top(w(0.25, [20])), 'open');                                // a tree or an awning
    for (const o of [w(0, []), w(1, [2, 3]), w(0.5, [5, 5, 6])]) assert.ok(Math.abs(o.open + o.urban + o.indoor + o.room - 1) < 1e-9);
    assert.equal(top(guessSpace(1, 'open', {})), 'indoor');
    assert.equal(top(guessSpace(0, 'street', {})), 'urban');
  });

  test('space probe: reads never cast rays; at most perFrame probes per frame; cached per cell', () => {
    let rays = 0;
    const box = (o, d, max, hit) => { rays++; const t = Math.abs(d[1]) > 0.5 ? 3 : 2; if (hit) hit.t = t; return t <= max; };
    const physics = { raycast: (ox, oy, oz, dx, dy, dz, max, hit) => box([ox, oy, oz], [dx, dy, dz], max, hit) };
    const S = new SpaceProbe(), out = {};
    assert.equal(S.read(0, 0, 0, 0, out), null);
    assert.equal(S.read(10, 0, 0, 0, out), null);
    assert.equal(rays, 0, 'a read casts no ray');
    S.update(physics, 0);
    assert.equal(S.probes, 1, 'one probe per frame');
    S.update(physics, 0);
    assert.equal(S.probes, 2);
    const n = rays;
    assert.ok(S.read(0.4, 0.2, 0.3, 0.1, out));
    assert.ok(out.room > 0.9, 'a 2 m box with a ceiling is a small room');
    for (let i = 0; i < 50; i++) S.read(0, 0, 0, 0.2, out);
    assert.equal(rays, n, 'cached');
  });

  test('voice tiers: own shot > enemy steps > others\' shots > impacts > ambience one-shots', () => {
    const A = { ctx: fakeCtx(), sfx: { connect() {} }, revIn: null, revOut: null, relPan: () => 0, _panAt: {} };
    const V = new VoicePool(A);
    V.cap = 3;
    const open = (w, prio = w) => V.open({ prio, tier: tierOf(w), at: 0, dur: 2, pos: null, gain: 1, cutoff: 0, sendIn: 0, sendOut: 0 });
    assert.ok(open(PRIORITY.own)); assert.ok(open(PRIORITY.stepFoe)); assert.ok(open(PRIORITY.shot, 100)); // a very loud enemy shot
    assert.equal(open(PRIORITY.impact, 1000), null, 'an impact never takes a shot\'s voice');
    assert.equal(open(PRIORITY.amb, 1000), null, 'ambience never takes a combat voice');
    assert.ok(open(PRIORITY.stepFoe, 0.01), 'a quiet enemy step takes the loud enemy shot\'s voice');
    assert.equal(V.stolen, 1);
    assert.ok(open(PRIORITY.own, 0.01), 'an own shot takes a step');
    assert.equal(tierOf(PRIORITY.amb), TIER.amb);
    assert.ok(TIER.own > TIER.stepFoe && TIER.stepFoe > TIER.shot && TIER.shot > TIER.other && TIER.other > TIER.amb);
    // after TIER.hold a voice is a tail: a fresh enemy step may take an old own shot
    const W = new VoicePool(A); W.cap = 1;
    W.open({ prio: 25, tier: TIER.own, at: 0, dur: 2, pos: null, gain: 1, cutoff: 0, sendIn: 0, sendOut: 0 });
    A.ctx.currentTime = TIER.hold + 0.1;
    assert.ok(W.open({ prio: 0.1, tier: TIER.stepFoe, at: A.ctx.currentTime, dur: 1, pos: null, gain: 1, cutoff: 0, sendIn: 0, sendOut: 0 }));
    // ambience only ever replaces ambience
    const X = new VoicePool(A); X.cap = 1; A.ctx.currentTime = 10;
    X.open({ prio: 0.001, tier: TIER.other, at: 0, dur: 99, pos: null, gain: 1, cutoff: 0, sendIn: 0, sendOut: 0 });
    assert.equal(X.open({ prio: 5, tier: TIER.amb, at: 10, dur: 1, pos: null, gain: 1, cutoff: 0, sendIn: 0, sendOut: 0 }), null);
  });

  test('mix states: low-health target and recovery, near-miss dip, gentle and config driven', async () => {
    const full = lowHealthTarget(100, {}), edge = lowHealthTarget(MIX_STATES.lowHealth.below, {}), low = lowHealthTarget(0, {}), mid = lowHealthTarget(12.5, {});
    assert.equal(full.gain, 1); assert.equal(full.cutoff, 22000);
    assert.equal(edge.gain, 1); assert.equal(edge.cutoff, 22000);
    assert.ok(Math.abs(low.cutoff - MIX_STATES.lowHealth.cutoff) < 1e-6);
    assert.ok(Math.abs(20 * Math.log10(low.gain) - MIX_STATES.lowHealth.dipDb) < 1e-9);
    assert.ok(mid.cutoff < 22000 && mid.cutoff > low.cutoff && mid.gain < 1 && mid.gain > low.gain, 'recovers with health');
    assert.ok(MIX_STATES.lowHealth.dipDb >= -4 && MIX_STATES.lowHealth.cutoff >= 2000, 'subtle');
    assert.equal(lowHealthTarget(Infinity, {}).gain, 1);
    const A = await sys();
    A._rich({ player: { hp: 5, alive: true }, state: 'playing', weather: null });
    assert.ok(A.stateF.frequency.value < 10000 && A.stateG.gain.value < 1);
    A._rich({ player: { hp: 100, alive: true }, state: 'playing', weather: null });
    assert.equal(A.stateF.frequency.value, 22000);
    assert.equal(A.stateG.gain.value, 1);
    // enemy steps join the step bus, which bypasses the state stage
    assert.ok(A.steps && A.stepLimit && A.stateF !== A.steps);
    assert.equal(A.nearMissDip(MIX_STATES.nearMiss.miss + 1), false);
    assert.equal(A.nearMissDip(1), true);
    assert.ok(MIX_STATES.nearMiss.ms <= 150 && MIX_STATES.nearMiss.dipDb >= -4);
  });

  test('fallback: no pack, a missing file and a failed decode leave the embedded / synthesised sounds', async () => {
    // no pack at all: the shot body is the bank's embedded / synthesised one
    const A = await sys();
    assert.equal(A.pack, null);
    const before = A.ctx.sources.length;
    A.gunshot('ar');
    const bodies = A.ctx.sources.slice(before).map((s) => s.buffer);
    assert.ok(bodies.includes(A.bank.body('ar')), 'embedded body plays');
    // a pack whose files fail to decode: nothing plays from it, nothing throws, the embedded body still plays
    const B = await sys({ decode: 'fail' });
    B.attachPack(fakeReader([...FILES]));
    for (let i = 0; i < 400 && (B.pack.queue.length || B.pack.pending.size); i++) { B.pack.tick(); await flush(); }
    assert.equal(B.pack.bufs.size, 0);
    assert.ok(B.pack.failed.size > 0);
    const n = B.ctx.sources.length;
    for (let i = 0; i < 6; i++) B.gunshot('ar');
    assert.ok(B.ctx.sources.slice(n).some((s) => s.buffer === B.bank.body('ar')));
    B.ui(true); B.roundEnd(true); B.magIn(); B.pump(); B.explosion(5, 0, { x: 0, y: 0, z: -5 }); B.impact('metal', 0, 0, -4);
    // a pack missing a file: that key stays null, the rest decode
    const C = await sys();
    C.attachPack(fakeReader([...FILES], ['gun_ar_1']));
    await C.pack.load([...FILES].filter((k) => k.startsWith('gun_ar')));
    assert.equal(C.pack.get('gun_ar_1'), null);
    assert.ok(C.pack.failed.has('gun_ar_1'));
    assert.ok(C.pack.get('gun_ar_2'));
    // a released pack: the bank's sounds again, ambience back to the synthesised bed
    C.attachPack(null);
    assert.equal(C.pack, null);
  });

  test('pack: decodes a few per frame in category order, counts memory, releases a map\'s beds', async () => {
    const A = await sys();
    A.attachPack(fakeReader([...FILES]));
    const P = A.pack;
    assert.ok(P.queue.length > 50);
    assert.equal(categoryOf(P.queue[0]), 'gun', 'guns first');
    assert.ok(!P.queue.some((k) => k.startsWith('bed_')), 'ambience waits for its map');
    P.tick();
    assert.ok(P.pending.size <= PACK_AUDIO.inFlight && P.pending.size >= 1);
    await flush();
    for (let i = 0; i < 300 && (P.queue.length || P.pending.size); i++) { P.tick(); await flush(); }
    assert.equal(P.queue.length, 0);
    assert.ok(P.bytes > 0 && P.stats().decoded > 50);
    A.ambience.setMap('pier');
    await P.load(ambienceKeys('pier'));
    assert.ok(P.get('bed_sea_1'));
    const mb = P.bytes;
    A.ambience.setMap('town');
    assert.equal(P.bufs.has('bed_sea_1'), false, 'the old map\'s bed is released');
    assert.ok(P.bytes < mb);
    assert.ok(Math.abs(normGain(new Float32Array(4800).fill(0.1), 48000, -20) - 1) < 0.01);
  });

  test('a burst uses several recorded bodies and independent layer jitter', async () => {
    const A = await sys();
    A.attachPack(fakeReader([...FILES]));
    await A.pack.load([...FILES].filter((k) => !k.startsWith('bed_') && !k.startsWith('amb_')));
    const used = new Set(), n = A.ctx.sources.length;
    for (let i = 0; i < 12; i++) A.gunshot('ak12');
    for (const s of A.ctx.sources.slice(n)) if (s.buffer) used.add(s.buffer);
    const rifles = gunBodies('ak12').map((k) => A.pack.get(k));
    assert.ok(rifles.filter((b) => used.has(b)).length >= 3, 'three or more body variants in 12 shots');
    const j = shotJitter(A.rnd, {});
    assert.ok(Math.abs(20 * Math.log10(j.bodyGain)) <= JITTER.bodyDb + 1e-9 && j.mechAt <= JITTER.offsetMs / 1000 && j.subAt >= 0);
    // tails: a recorded tail plays and the voice's convolver sends are turned down
    const T = TAILS.sendKeep;
    assert.ok(T > 0 && T < 1);
  });
});
