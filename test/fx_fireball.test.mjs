// Flipbook fireballs and shock front (src/fx_fireball.js, src/fx_blast_front.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { Fireballs, KIND, SHEET, bookFrame } from '../src/fx_fireball.js';
import { DamageView } from '../src/damage_view.js';
import { blastFront } from '../src/fx_blast_front.js';
import { embeddedAssetFiles } from '../build.mjs';
import { FIREBALL, FRAG_BLAST, ROCKET_BLAST, SPARK_LOOK, HOLE_LOOK } from '../src/fx_look.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const particles = () => ({
  normal: { mesh: { material: { uniforms: { uDepthTex: { value: null }, uDepthMode: { value: 0 }, uToPrevClip: { value: new THREE.Matrix4() }, uAmb: { value: new THREE.Color(1, 1, 1) }, uSunPower: { value: 1 } } } } },
  bound: 0, _bindDepth() { this.bound++; }, spawned: [], spawn(o) { this.spawned.push({ ...o, vel: o.vel.clone() }); },
});
const mk = (ready = true) => { const p = particles(), f = new Fireballs(p); f.ready = ready; return { p, f }; };
const ball = (extra = {}) => ({ kind: KIND.bookA, pos: V(0, 1, 0), size0: 1, size1: 3, life: 1, color: new THREE.Color(1, 1, 1), ...extra });
const seeded = () => { let s = 7; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };

test('the sheet ships in both builds and has the size the shader cells assume', () => {
  for (const embed of [true, false]) assert.ok(embeddedAssetFiles(embed).includes(SHEET.file));
  const b = fs.readFileSync(new URL('../assets/' + SHEET.file, import.meta.url));
  assert.equal(b.toString('latin1', 12, 16), 'VP8X');
  assert.deepEqual([b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1], [SHEET.width, SHEET.height]);
  assert.ok(b.length < 480 * 1024, 'page-size budget');
});

test('playback starts fast, never leaves the book, and honours a late start', () => {
  assert.equal(bookFrame(0), 0);
  assert.equal(bookFrame(1), SHEET.frames - 1);
  assert.equal(bookFrame(5), SHEET.frames - 1);
  assert.ok(bookFrame(0.1) > 0.1 * (SHEET.frames - 1));
  assert.equal(bookFrame(0, 4), 4);
});

test('a ball grows, ends, and leaves one invisible instance; delay hides it', () => {
  const { f } = mk();
  f.spawn(ball({ delay: 0.1 }));
  f.update(0.05);
  assert.equal(f.attrs[2].array[3], 0, 'still delayed');
  f.update(0.1); const early = f.attrs[0].array[3];
  f.update(0.1); assert.ok(f.attrs[0].array[3] > early);
  for (let i = 0; i < 20; i++) f.update(0.1);
  assert.equal(f.n, 0);
  assert.equal(f.mesh.geometry.instanceCount, 1);
  assert.equal(f.attrs[0].array[3], 0);
});

test('a full pool recycles, bad requests and a missing sheet draw nothing', () => {
  const { f } = mk();
  for (let i = 0; i < FIREBALL.pool + 9; i++) f.spawn(ball());
  assert.equal(f.n, FIREBALL.pool);
  f.clear();
  assert.equal(f.spawn(ball({ pos: V(NaN, 0, 0) })), null);
  assert.equal(f.spawn(ball({ life: 0 })), null);
  const bare = mk(false).f;
  assert.equal(bare.spawn(ball()), null, 'no sheet yet');
  assert.ok(bare.spawn(ball({ kind: KIND.skirt })), 'the shock front needs no sheet');
});

test('blastFront: balls, skirt, shell and jets; none of the ground parts in mid-air; reduced motion drops the shell and the white frames', () => {
  const run = (o = {}) => {
    const { p, f } = mk();
    blastFront({ fireballs: f, particles: p }, V(0, 0.1, 0), { recipe: FRAG_BLAST, counts: FRAG_BLAST.tiers.high, dust: new THREE.Color(0.6, 0.5, 0.4), floor: 0, flashOn: true, open: 1, rand: seeded(), ...o });
    return { jets: p.spawned, balls: f.balls.slice(0, f.n) };
  };
  const full = run(), kinds = (r, k) => r.balls.filter((b) => b.kind === k).length;
  assert.equal(full.jets.length, FRAG_BLAST.tiers.high.jets);
  assert.equal(kinds(full, KIND.bookA) + kinds(full, KIND.bookB), FRAG_BLAST.tiers.high.balls);
  assert.equal(kinds(full, KIND.skirt), 1); assert.equal(kinds(full, KIND.shell), 1);
  const air = run({ floor: undefined });
  assert.equal(air.jets.length, 0); assert.equal(kinds(air, KIND.skirt), 0);
  const calm = run({ flashOn: false });
  assert.equal(kinds(calm, KIND.shell), 0);
  assert.ok(calm.balls.filter((b) => b.kind < 2).every((b) => b.start === FIREBALL.reducedStart && b.heat < FRAG_BLAST.ball.heat));
});

test('tiers rise from low to ultra and the tuning tables are sane', () => {
  for (const R of [FRAG_BLAST, ROCKET_BLAST]) {
    const n = ['low', 'tablet', 'medium', 'high', 'ultra'].map((q) => R.tiers[q].balls + R.tiers[q].jets);
    assert.deepEqual(n, [...n].sort((a, b) => a - b));
    assert.ok(R.tiers.ultra.balls + 2 <= FIREBALL.pool / 4, 'four blasts at once fit the pool');
  }
  assert.ok(SPARK_LOOK.skew > 1 && Object.values(HOLE_LOOK).every((v) => v >= 1 && v < 2));
});

test('the floor height reaches the shader, and a burst in mid-air has none', () => {
  const { f } = mk();
  const at = { kind: KIND.shell, pos: { x: 0, y: 2, z: 0 }, life: 1, size1: 2, color: { r: 1, g: 1, b: 1 } };
  f.spawn({ ...at, floor: 1.5 }); f.spawn({ ...at, floor: undefined }); f.update(1 / 60);
  assert.equal(f.arrays[3][2], 1.5);
  assert.ok(f.arrays[3][5] < -1000);
});

test('the crater material has its tier variant when the map loads, so the first blast compiles nothing', () => {
  for (const [tier, lite] of [['tablet', 1], ['high', undefined]]) {
    const v = new DamageView({ qualityLevel: tier, scene: null });
    v.onMap(null);
    assert.equal(v.mat.defines?.DMG_LITE, lite);
  }
});
