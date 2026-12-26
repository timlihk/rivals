// Another shooter's muzzle flash and scope glint must stay small against his body at every range
// (src/fx_look.js flashSeen / glintSeen), and the scripted check's verdict (tools/fx9-flash-check.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { FLASH_SEEN, GLINT_SEEN, flashSeen, glintSeen } from '../src/fx_look.js';
import { FLASH } from '../src/config_gunfeel.js';
import { FLASH_CHECK, flashVerdict } from '../tools/fx9-flash-check.mjs';

const SHOULDERS = 0.45; // m
const RANGES = [3, 6, 10, 20, 30, 50, 80, 150];

test('a flash seen from outside never grows past a share of the shooter at any range', () => {
  for (const [name, f] of Object.entries(FLASH)) {
    for (const roll of [0.75, 1.25]) {
      const s = f.size * roll * 1.6;
      for (const d of RANGES) {
        const o = flashSeen(s, d);
        assert.ok(o.scale > 0 && o.scale <= 1, `${name} scale at ${d} m`);
        assert.ok(o.core <= FLASH_SEEN.coreMax + 1e-9, `${name} core ${o.core} at ${d} m`);
        if (d >= FLASH_SEEN.far) assert.ok(s * o.scale <= FLASH_SEEN.starFar[0] + FLASH_SEEN.starFar[1] * s + 1e-9, `${name} star at ${d} m`);
        if (d >= FLASH_SEEN.far) assert.ok(s * o.scale < SHOULDERS * 0.75, `${name} star ${s * o.scale} m at ${d} m`);
        assert.ok(o.core < SHOULDERS, `${name} core against the shoulders at ${d} m`);
      }
    }
  }
});

test('close by the flash keeps its real size, and far away its core keeps a few pixels', () => {
  const s = FLASH.rifle.size * 1.6;
  assert.equal(flashSeen(s, FLASH_SEEN.full).scale, 1);
  assert.equal(flashSeen(s, 2).scale, 1);
  // 720p, 65 degree view: about 565 / d pixels per metre
  for (const d of [10, 30]) assert.ok(flashSeen(s, d).core * 565 / d >= 3, `core is ${flashSeen(s, d).core * 565 / d} px at ${d} m`);
  // a bigger gun still shows a bigger flash far away
  assert.ok(FLASH.shotgun.size * flashSeen(FLASH.shotgun.size * 1.6, 30).scale > FLASH.rifle.size * flashSeen(s, 30).scale);
  // bad input falls back to the plain flash
  assert.equal(flashSeen(s, NaN).scale, 1);
  assert.ok(Number.isFinite(flashSeen(0, 10).core));
});

test('the scope glint is a sparkle at the lens: far smaller than a head at fighting range, capped far away', () => {
  for (const d of RANGES) {
    const g = glintSeen(d, 1);
    assert.ok(g.size <= GLINT_SEEN.max + 1e-9 && g.size >= GLINT_SEEN.size, `size ${g.size} at ${d} m`);
    assert.ok(g.streak[0] <= SHOULDERS * 2.2, `streak ${g.streak[0]} m at ${d} m`);
    assert.ok(g.streak[1] < 0.08, `streak height at ${d} m`);
  }
  assert.ok(glintSeen(10, 1).size < 0.25);
  assert.ok(glintSeen(30, 0.5).size < glintSeen(30, 1).size);
  assert.ok(glintSeen(80, 1).size > glintSeen(10, 1).size);
  assert.equal(glintSeen(NaN, 1).size, GLINT_SEEN.size);
});

test('the flash check fails a flash that covers the soldier, lasts, or cannot be seen', () => {
  const row = (o) => ({ q: 'high', light: 'sun', d: 30, view: 'front', weapon: 'ar', area: 300, rows: [{ bright: 30, cover: 10, frames: 2 }], ...o });
  assert.equal(flashVerdict([row({})], [10, 30, 80]).pass, true);
  assert.equal(flashVerdict([row({ rows: [{ bright: 30, cover: 10, frames: 2 }, { bright: 300 * FLASH_CHECK.bright + 2, cover: 10, frames: 2 }] })], [30]).pass, false);
  assert.equal(flashVerdict([row({ rows: [{ bright: 60, cover: 300 * FLASH_CHECK.cover + 2, frames: 2 }] })], [30]).pass, false);
  assert.equal(flashVerdict([row({ rows: [{ bright: 30, cover: 10, frames: FLASH_CHECK.frames + 1 }] })], [30]).pass, false);
  assert.equal(flashVerdict([row({ rows: [{ bright: 0, cover: 0, frames: 0 }] })], [30]).pass, false, 'unseen at 30 m');
  assert.equal(flashVerdict([row({ d: 80, rows: [{ bright: 0, cover: 0, frames: 0 }] })], [80]).pass, true, 'a flash may vanish at 80 m');
  assert.equal(flashVerdict([row({ d: 3, rows: [{ bright: 900, cover: 200, frames: 2 }] })], [10, 30, 80]).pass, true, '3 m is reported, not judged');
  assert.equal(flashVerdict([row({ d: 80, area: 40, rows: [{ bright: FLASH_CHECK.floorPx, cover: 0, frames: 1 }] })], [80]).pass, true, 'a few pixels are always allowed');
  assert.equal(flashVerdict([row({ d: 80, area: 40, rows: [{ bright: FLASH_CHECK.floorPx + 1, cover: 0, frames: 1 }] })], [80]).pass, false);
  assert.equal(flashVerdict([row({ noise: 80, rows: [{ bright: 150, cover: 60, frames: 2 }] })], [30]).pass, true, 'frame-to-frame noise of the tier is taken off');
  assert.equal(flashVerdict([row({ noise: 80, rows: [{ bright: 300, cover: 60, frames: 2 }] })], [30]).pass, false);
  assert.equal(flashVerdict([], [30]).pass, false, 'no results is not a pass');
  assert.equal(flashVerdict([row({ weapon: 'glint', rows: [{ bright: 30, cover: 10, frames: 99 }] })], [30]).pass, true, 'a glint stays on');
});

// ---- the flash as drawn (src/fx_shot.js) ----
const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
const THREE = await import('three');
const { ShotFx } = await import('../src/fx_shot.js');
const { TILE } = await import('../src/fx_atlas.js');

function fired(weapon, dist) {
  const spawned = [];
  const fx = { game: { later: noop, camera: { position: new THREE.Vector3(0, 1.6, dist) } }, quality: 'high', remoteMuzzles: 0, flash: noop, sourceWind: () => 1,
    particles: { spawn: (o) => spawned.push({ tile: o.tile, size: o.size0, frames: o.frames, additive: o.additive, stretch: o.stretch, lum: o.color.r + o.color.g + o.color.b }) }, casings: { eject: noop } };
  new ShotFx(fx).fire({ id: null, weapon, muzzle: new THREE.Vector3(0, 1.6, 0), dir: new THREE.Vector3(1, 0, 0), firstPerson: false, vx: 0, vz: 0 });
  return spawned.filter((p) => p.additive && p.tile !== TILE.streak);
}

test('drawn: beyond 12 m no flash sprite of any gun is wider than a third of a metre', () => {
  for (const w of ['ar', 'mp7', 'minigun', 'revolver', 'shotgun', 'sniper', 'railgun', 'plasma', 'bazooka', 'gl']) {
    for (const d of [12, 30, 80]) for (let k = 0; k < 12; k++) {
      const parts = fired(w, d);
      assert.ok(parts.length > 0, `${w} shows a flash at ${d} m`);
      for (const p of parts) assert.ok(p.size <= 0.33, `${w} at ${d} m: ${p.size} m`);
      for (const p of parts) assert.ok(p.size + p.stretch <= 0.75, `${w} at ${d} m: a jet of ${p.size + p.stretch} m`);
    }
  }
});

test('drawn: with the eye on the gun (a drone pilot) the flash is a small one-frame flicker with no core', () => {
  for (let k = 0; k < 12; k++) {
    const parts = fired('dronegun', 0.28), real = FLASH.smg.size * 1.6 * 1.25;
    assert.ok(parts.length > 0);
    for (const p of parts) {
      assert.equal(p.frames, 1);
      assert.ok(p.size <= real * FLASH_SEEN.nearScale + 1e-9, `size ${p.size}`);
      assert.notEqual(p.tile, TILE.glow);
    }
    // the same gun seen from 5 m keeps its two frames and its core
    const out = fired('dronegun', 5);
    assert.ok(out.some((p) => p.tile === TILE.glow) && out.every((p) => p.frames === 2));
  }
});
