import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
// The module samples its variation table at load: fill it from a fixed stream so the areas below repeat.
const random = Math.random;
let seed = 12345;
Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const { MuzzleFlash, FLASH_SHAPE } = await import('../src/viewmodel_fx.js');
Math.random = random;

// Mean flash area per shot (sprite + wisp, projected on a hip view direction in gun space), measured on the
// four-point star version this replaced (release 2026-12-09zt), cm^2.
const STAR_AREA = { ar: 303.5, shotgun: 716.9, sniper: 436.4, revolver: 455.6 };
const VIEW = new THREE.Vector3(0.35, 0.4, 1).normalize();

function area(g) {
  const p = g.attributes.position, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  let a = 0;
  for (let i = 0; i + 2 < g.drawRange.count; i += 3) {
    A.fromBufferAttribute(p, i); B.fromBufferAttribute(p, i + 1).sub(A); C.fromBufferAttribute(p, i + 2).sub(A);
    a += Math.abs(B.cross(C).dot(VIEW)) / 2;
  }
  return a * 1e4;
}

function make(ads = 0) {
  const game = { vmScene: new THREE.Scene(), S: { flash: null }, qualityLevel: 'high', drawn: 0, arsenal: { ads } };
  const f = new MuzzleFlash(game);
  f.attach({ group: new THREE.Group(), muzzle: new THREE.Vector3(), port: new THREE.Vector3(0, 0.02, 0.2) });
  return { f, game };
}

test('rifle flash: two or three gas lobes whose angles change from shot to shot', () => {
  const { f } = make();
  const counts = new Set(), angles = new Set();
  for (let i = 0; i < 60; i++) {
    f.fire('ar');
    const on = f.lobes.filter((l) => l.visible);
    assert.ok(on.length >= FLASH_SHAPE.lobes[0] && on.length <= FLASH_SHAPE.lobes[1]);
    counts.add(on.length);
    angles.add(on[0].rotation.z.toFixed(2));
  }
  assert.deepEqual([...counts].sort(), [2, 3]);
  assert.ok(angles.size > 10, `lobe directions vary per shot (${angles.size} of 60)`);
});

test('aiming keeps every lobe below the sight line and drops the barrel tongues', () => {
  const { f } = make(1);
  for (let i = 0; i < 80; i++) {
    f.fire('ar');
    for (const l of f.lobes) if (l.visible) assert.ok(Math.sin(l.rotation.z) <= 1e-9, 'lobe points down or sideways');
    assert.equal(f.jets.filter((j) => j.visible).length, 0);
  }
});

test('flash plus wisp covers no more area than the star it replaced, hip and aimed', () => {
  for (const ads of [0, 1]) for (const [id, star] of Object.entries(STAR_AREA)) {
    const { f } = make(ads);
    let s = 0;
    const N = 400;
    for (let i = 0; i < N; i++) { f.fire(id); s += area(f.sprite.geometry) + (f.wispGroup.visible ? area(f.wisp.geometry) : 0); }
    assert.ok(s / N <= star, `${id} ads=${ads}: ${(s / N).toFixed(1)} > ${star}`);
  }
});

test('the smoke wisp outlives the flash, rises, fades and then hides', () => {
  const { f, game } = make();
  f.fire('ar');
  assert.equal(f.wispGroup.visible, true);
  const y0 = f.wisp.position.y;
  game.drawn++; f.update(1 / 60);
  game.drawn++; f.update(1 / 60);
  game.drawn++; f.update(1 / 60);
  assert.equal(f.group.visible, false, 'flash gone after its frames');
  assert.equal(f.wispGroup.visible, true, 'wisp still there');
  assert.ok(f.wisp.position.y > y0, 'wisp rises');
  const c1 = f.wispMat.color.r;
  for (let t = 0; t < FLASH_SHAPE.wisp.seconds; t += 1 / 60) { game.drawn++; f.update(1 / 60); }
  assert.equal(f.wispGroup.visible, false);
  assert.ok(c1 > 0 && c1 < 0.2, 'faint additive grey');
});

test('the wisp shares the flash program: same material class, blending and flags', () => {
  const { f } = make();
  for (const k of ['type', 'blending', 'transparent', 'depthTest', 'depthWrite', 'side', 'fog', 'toneMapped', 'forceSinglePass']) {
    assert.equal(f.wispMat[k], f.mat[k], k);
  }
  assert.equal(f.wispMat.map, f.mat.map);
});
