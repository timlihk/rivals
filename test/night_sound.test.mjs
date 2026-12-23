// The recorded steps, per-weapon bodies, enemy shouts and per-map ambience of the night/sound pass: pure logic and
// config against the pack's files.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cutSteps, stepRecKey, recordedSteps, pickStep, wantSteps } from '../src/audio_step_rec.js';
import { FoeVoice } from '../src/foe_voice.js';
import { FOE_LINES, FOE_FROM_KIND, FOE_VOICE } from '../src/config_foe_voice.js';
import { STEP_REC, AMBIENCE, PACK_AUDIO, GUN_CLASS, EXPLO_REC, AMB_BED } from '../src/config_audio.js';
import { STEP_LEVEL, STEP_RECIPES } from '../src/config_steps.js';
import { VOICE_KINDS } from '../src/config_voice.js';
import { gunBodies, Picker } from '../src/audio_variants.js';
import { ambienceKeys } from '../src/audio_ambience.js';
import { categoryOf } from '../src/audio_pack.js';

const MAN = JSON.parse(fs.readFileSync(new URL('../assets/audio_pack/MANIFEST.json', import.meta.url)));
const SRC = JSON.parse(fs.readFileSync(new URL('../assets/audio_src/SOURCES.json', import.meta.url)));
const FILES = new Map(MAN.files.map((f) => [f.key, f]));
const SR = 8000;

function sprite() {
  const x = new Float32Array(Math.round(SR * STEP_REC.slot * STEP_REC.count));
  for (let i = 0; i < STEP_REC.count; i++) {
    const at = Math.round((i * STEP_REC.slot + STEP_REC.lead + 0.01 * i) * SR); // the contact drifts from slot to slot
    for (let k = 0; k < 1600; k++) x[at + k] = 0.1 * (i + 1) * Math.exp(-k / 300) * Math.sin(k * 0.7 + 1);
  }
  return x;
}

describe('recorded footsteps', () => {
  test('a sprite is cut at each contact and every step sits at the synthesised loudness', () => {
    const level = 0.12, cuts = cutSteps(sprite(), SR, level);
    assert.equal(cuts.length, STEP_REC.count);
    for (const y of cuts) {
      const w = Math.round(STEP_LEVEL.window * SR);
      let e = 0;
      for (let i = 0; i < w; i++) e += y[i] * y[i];
      assert.ok(Math.abs(20 * Math.log10(Math.sqrt(e / w) / level)) < 1, 'level');
      assert.ok(Math.abs(y[Math.round(0.004 * SR)]) > 0 && Math.max(...y.slice(0, Math.round(0.01 * SR))) > 0.1, 'starts at the contact');
      assert.ok(Math.abs(y[y.length - 1]) < 1e-3, 'fades out');
      assert.ok(y.every((v) => Math.abs(v) <= STEP_LEVEL.peak + 1e-6));
    }
    assert.deepEqual(cutSteps(new Float32Array(SR * 3), SR), [], 'silence gives nothing');
  });

  test('recorded and synthesised layers together keep the old loudness (power sum within 0.5 dB)', () => {
    assert.ok(Math.abs(10 * Math.log10(STEP_REC.gain ** 2 + STEP_REC.synth ** 2)) < 0.5);
  });

  test('every surface has a sprite in the pack; steps are asked per map and fall back to nothing without one', () => {
    for (const s of Object.keys(STEP_RECIPES)) assert.ok(FILES.has(stepRecKey(s)), s);
    const asked = [];
    const x = sprite(), buf = { getChannelData: () => x, sampleRate: SR };
    let ready = false;
    const sys = { picker: new Picker(), bank: { wrap: (y, sr) => ({ y, sr }) }, pack: { has: () => true, get: () => (ready ? buf : null), want: (k) => asked.push(...k) } };
    wantSteps(sys, ['concrete', 'metal']);
    assert.deepEqual(asked, ['step_concrete_1', 'step_metal_1']);
    assert.equal(pickStep(sys, 'concrete', 'walk', Math.random), null);
    ready = true;
    assert.equal(recordedSteps(sys, 'concrete').length, STEP_REC.count);
    const soft = pickStep(sys, 'concrete', 'crouch', () => 0.5).gain, loud = pickStep(sys, 'concrete', 'sprint', () => 0.5).gain;
    assert.ok(soft < loud);
    let last = null;
    for (let i = 0; i < 100; i++) { const b = pickStep(sys, 'concrete', 'walk', Math.random).buf; assert.notEqual(b, last); last = b; }
    assert.equal(pickStep({ pack: null }, 'concrete', 'walk', Math.random), null);
  });
});

describe('weapons, blasts and ambience', () => {
  test('no two weapons share a recorded body', () => {
    const seen = new Set();
    for (const id of Object.keys(GUN_CLASS)) for (const k of new Set(gunBodies(id))) { assert.ok(FILES.has(k), k); assert.ok(!seen.has(k), k); seen.add(k); }
    assert.ok(EXPLO_REC.close.length >= 3);
  });

  test('the maps the owner named have their own places in the bed and one-shots', () => {
    const has = (m, ...ks) => { const keys = ambienceKeys(m); for (const k of ks) assert.ok(keys.includes(k), m + ' ' + k); };
    has('pier', 'bed_lap_1', 'amb_rope_1', 'amb_horn_1');
    has('hkcentral', 'bed_street_1', 'bed_lane_1', 'amb_bus_1', 'amb_crossing_1');
    has('school', 'bed_school_1', 'bed_children_1', 'amb_hkbird_1');
    has('oceanpark', 'bed_waves_1', 'bed_children_1', 'amb_koel_1');
    assert.ok(AMB_BED.pan > 0.5, 'the two bed copies sit apart');
  });

  test('decoded memory: the one-shots, every surface and any one map ambience stay inside the budget', () => {
    const SECS = (k) => FILES.get(k).duration_s, mb = (s) => s * 48000 * 4 / 1048576;
    const core = [...FILES.keys()].filter((k) => !['bed', 'amb', 'step'].includes(categoryOf(k)));
    for (const m of Object.keys(AMBIENCE)) {
      const keys = new Set([...core, ...ambienceKeys(m), ...Object.keys(STEP_RECIPES).map(stepRecKey)]);
      const total = mb([...keys].reduce((s, k) => s + SECS(k), 0));
      assert.ok(total < PACK_AUDIO.budgetMB, `${m}: ${total.toFixed(1)} MB`);
    }
  });

  test('every pack file names a CC0 source on record', () => {
    for (const f of MAN.files) for (const id of [f.source.id, ...(f.source.also || [])]) assert.match(SRC[id].licence, /Creative Commons 0|CC0/, f.file + ' ' + id);
  });
});

describe('enemy shouts', () => {
  function game({ kind = 'bot', team = 1, x = 10, callouts = true } = {}) {
    const calls = [], me = { id: 1, team: 0, kind: 'local', ent: { alive: true, body: { x: 0, y: 0, z: 0 } } };
    const foe = { id: 2, team, kind, ent: { id: 2, alive: true, remote: true, reloading: false, body: { x, y: 0, z: 0 } } };
    const list = [me, foe];
    const audio = {
      live: () => true, ctx: { currentTime: 0 }, world: { x: 0, y: 0, z: 0, place: (a, b, c, r, P) => Object.assign(P, { gain: 0.5, delay: 0, cutoff: 9000, sendIn: 0, sendOut: 0 }) },
      pack: { get: () => ({ duration: 1 }), gain: () => 1 },
      voices: { open: (o) => { calls.push(o); return o; }, layer() {} },
    };
    const g = { time: 100, settings: { callouts, voiceVol: 0.8 }, audio, nades: { list: [] }, roster: { local: me, list, get: (i) => list.find((c) => c.id === i), hostile: (a, b) => list.find((c) => c.id === a).team !== list.find((c) => c.id === b).team } };
    return { g, foe, calls, v: new FoeVoice(g, () => 0) };
  }

  test('lines map to pack files for both voices, and the squad kinds that map exist', () => {
    for (const v of FOE_VOICE.voices) for (const [l, L] of Object.entries(FOE_LINES)) for (const w of [l, L.alt].filter(Boolean)) assert.ok(FILES.has(`voice_${v}_${w}`), `${v} ${w}`);
    for (const [k, l] of Object.entries(FOE_FROM_KIND)) { assert.ok(VOICE_KINDS.includes(k)); assert.ok(FOE_LINES[l]); }
  });

  test('a hostile bot shouts at its own place; a human opponent, a team-mate and a far bot never do', () => {
    const a = game();
    assert.equal(a.v.heard('spot', 2), true);
    assert.equal(a.calls[0].pos.x, 10);
    assert.equal(game({ kind: 'remote' }).v.heard('spot', 2), false);
    assert.equal(game({ team: 0 }).v.heard('spot', 2), false);
    assert.equal(game({ x: FOE_VOICE.maxM + 5 }).v.heard('spot', 2), false);
    assert.equal(game({ callouts: false }).v.heard('spot', 2), false);
    const m = game(); m.g.settings.voiceVol = 0;
    assert.equal(m.v.heard('spot', 2), false);
    const dead = game(); dead.foe.ent.alive = false;
    assert.equal(dead.v.heard('spot', 2), false);
  });

  test('a reload starting and a grenade leaving the hand are shouted once', () => {
    const { g, foe, calls, v } = game();
    v.tick(1);
    foe.ent.reloading = true; v.tick(1); v.tick(1);
    assert.equal(calls.length, 1);
    g.time += 20;
    g.nades.list.push({ owner: 2 }); v.tick(1); v.tick(1);
    assert.equal(calls.length, 2);
  });

  test('rests: a line keeps its cooldown, a grenade may break the gap', () => {
    const { g, calls, v } = game();
    assert.equal(v.say('contact', 2), true);
    g.time += 1;
    assert.equal(v.say('reload', 2), false);
    assert.equal(v.say('grenade', 2), true);
    g.time += 1;
    assert.equal(v.say('grenade', 2), false);
    g.time += 30;
    assert.equal(v.say('contact', 2), true);
    assert.equal(calls.length, 3);
  });
});
