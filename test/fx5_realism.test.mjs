// Round-5 effect realism: flames that burn out on a clock of their own, smoke that holds its density, the
// flame-thrower stream on the photographed fire, and a rocket trail laid by distance.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Fireballs, KIND, SHEET, timedFrame } from '../src/fx_fireball.js';
import { Particles } from '../src/fx_particles.js';
import { emitFlame } from '../src/flame.js';
import { Projectiles } from '../src/projectiles.js';
import { FIREBALL, FRAG_BLAST, ROCKET_BLAST, FLAME_STREAM, ROCKET_TRAIL } from '../src/fx_look.js';
import { TILE } from '../src/fx_atlas.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lit = () => ({ normal: { mesh: { material: { uniforms: { uDepthTex: { value: null }, uDepthMode: { value: 0 }, uToPrevClip: { value: new THREE.Matrix4() }, uAmb: { value: new THREE.Color(1, 1, 1) }, uSunPower: { value: 1 } } } } }, _bindDepth() {} });
const balls = () => { const f = new Fireballs(lit()); f.ready = true; return f; };

test('a timed book has shed its flame after the flame time, whatever the life of its smoke', () => {
  for (const life of [1, 3, 6]) {
    assert.equal(timedFrame(0, life, 0.2), 0);
    assert.ok(Math.abs(timedFrame(0.2, life, 0.2) - FIREBALL.smokeFrame) < 1e-9, 'flame gone at the flame time');
    assert.ok(timedFrame(0.1, life, 0.2) < FIREBALL.smokeFrame);
    assert.equal(timedFrame(life, life, 0.2), SHEET.frames - 1);
    assert.equal(timedFrame(life * 9, life, 0.2), SHEET.frames - 1, 'never leaves the book');
  }
  assert.ok(Math.abs(timedFrame(0.25, 3, 0.25, 2, 16, 8) - 8) < 1e-9, 'an earlier cut');
  let last = -1;
  for (let a = 0; a <= 3; a += 0.01) { const f = timedFrame(a, 3, 0.25, 2, 16); assert.ok(f >= last - 1e-9 && f >= 2 && f <= 16); last = f; }
  assert.equal(timedFrame(-1, 2, 0.2, 4), 4, 'a delayed ball waits on its first frame');
});

test('both explosions burn out within half a second and leave soot for seconds', () => {
  for (const R of [FRAG_BLAST, ROCKET_BLAST]) {
    assert.ok(R.ball.flame > 0.05 && R.ball.flame * 1.15 <= 0.5, 'flame time');
    assert.ok(R.ball.life[0] >= 2, 'the soot outlives the flame');
    for (const q of Object.keys(R.tiers)) assert.ok(R.tiers[q].haze >= 1, 'every tier keeps some haze');
    assert.ok(R.tiers.tablet.haze <= R.tiers.high.haze);
  }
  const f = balls();
  f.spawn({ kind: KIND.bookA, pos: V(0, 1, 0), size0: 1, size1: 2, life: 3, flame: 0.2, color: new THREE.Color(1, 1, 1) });
  for (let i = 0; i < 13; i++) f.update(1 / 60);
  assert.ok(f.attrs[1].array[1] >= FIREBALL.smokeFrame, 'soot only after 13 frames at 60 Hz');
  assert.ok(f.attrs[2].array[3] > 0.99, 'and still fully there');
});

test('a ball keeps its own drag and last frame; the default is the pool drag', () => {
  const f = balls();
  const a = f.spawn({ kind: 0, pos: V(0, 0, 0), vel: V(10, 0, 0), size1: 1, life: 2, color: new THREE.Color() });
  const b = f.spawn({ kind: 0, pos: V(0, 0, 0), vel: V(10, 0, 0), size1: 1, life: 2, drag: 0.5, end: 9, flame: 0.4, color: new THREE.Color() });
  assert.equal(a.drag, FIREBALL.drag);
  for (let i = 0; i < 60; i++) f.update(1 / 60);
  assert.ok(b.x > a.x + 1, 'less drag flies further');
  for (let i = 0; i < 50; i++) f.update(1 / 60);
  assert.ok(f.attrs[1].array[4 + 1] <= 9 + 1e-6, 'stops on its last frame');
});

test('hold keeps a puff at full density for that share of its life, then fades it out', () => {
  const p = new Particles(new THREE.Texture(), 16);
  const base = { pos: V(0, 0, 0), life: 1, size0: 1, color: new THREE.Color(1, 1, 1), alpha: 0.8, tile: TILE.billow, rot: 0 };
  p.spawn({ ...base, hold: 0.5 }); p.spawn(base);
  const run = (n) => { for (let i = 0; i < n; i++) p.update(0.05); }; // one update advances 0.1 s at most
  p.update(0); run(8);
  const a = p.normal.aCol.array;
  assert.ok(Math.abs(a[3] - 0.8) < 1e-6, 'held');
  assert.ok(a[7] < 0.45, 'the plain puff is already thinning');
  run(7);
  assert.ok(a[3] < 0.8 && a[3] > 0.2);
  run(6);
  assert.equal(p.live, 0);
  p.spawn({ ...base, hold: 5 }); assert.ok(p.normal.parts[0].hold <= 0.9, 'clamped: a puff always fades');
  p.spawn({ ...base, hold: NaN }); assert.equal(p.normal.parts[1].hold, 0);
});

function flameGame(ready, wallAt = 0) {
  const made = [], sprites = [];
  const fx = { quality: 'high', S: { smoke: 's', glow: 'g' }, fireballs: { ready, spawn: (o) => made.push({ ...o, pos: o.pos.clone(), vel: o.vel.clone() }) },
    spawn: (o) => sprites.push({ ...o, pos: o.pos.clone() }), flash() {}, sourceOpen: () => 1, sourceWind: () => 1 };
  const physics = { raycast: (x, y, z, dx, dy, dz, r, h) => { if (wallAt && wallAt < r) { h.t = wallAt; return true; } return false; } };
  return { game: { fx, physics }, made, sprites, fx };
}
const FLAMER = { interval: 0.06, flame: { range: 12, cone: 9, speed: 18, particles: 2, core: 10, coreCurve: 1.7, coreNear: 0.14, coreFar: 1.3 } };

test('the flame stream is gobs of the fire book that reach the end of the stream and no further', () => {
  for (const wall of [0, 4]) {
    const { game, made, sprites } = flameGame(true, wall), reach = wall || FLAMER.flame.range;
    for (let i = 0; i < 40; i++) emitFlame(game, V(0, 1.4, 0), V(0, 0, -1), FLAMER);
    const gobs = made.filter((b) => b.start === FLAME_STREAM.start);
    assert.equal(gobs.length, 40 * FLAME_STREAM.gobs.high);
    for (const b of gobs) {
      assert.ok(b.kind === 0 || b.kind === 1);
      assert.ok(b.life >= FLAME_STREAM.life[0] && b.life <= FLAME_STREAM.life[1]);
      assert.ok(b.flame < b.life && b.cut < FIREBALL.smokeFrame && b.end < SHEET.frames, 'bright fire while it burns, soot only at the end');
      // distance flown along the aim under exponential drag: within the reach plus the linger
      const flown = b.vel.length() / b.drag * (1 - Math.exp(-b.drag * b.life));
      assert.ok(flown < reach + 4 && flown > reach * 0.55, `flown ${flown} of ${reach}`);
    }
    assert.ok(new Set(gobs.map((b) => b.kind)).size === 2, 'both photographed fireballs are used');
    const jet = sprites.filter((s) => s.additive && s.map === 's');
    assert.ok(jet.length > 0 && jet.every((s) => s.size1 <= FLAME_STREAM.jetSize * 1.2 + 1e-9 && -s.pos.z <= reach * FLAME_STREAM.jetShare + 1), 'only a thin jet at the nozzle stays additive');
    assert.ok(sprites.some((s) => s.tile === TILE.billow || s.tile === TILE.vapour), 'lit smoke rolls off the end');
    if (wall) assert.ok(made.some((b) => b.start === FLAME_STREAM.splash.start), 'fire spreads on the wall');
  }
});

test('the flame stream thins on the tablet and falls back to sprites without the sheet', () => {
  const t = flameGame(true); t.fx.quality = 'tablet';
  for (let i = 0; i < 10; i++) emitFlame(t.game, V(0, 1.4, 0), V(0, 0, -1), FLAMER);
  assert.equal(t.made.length, 10 * FLAME_STREAM.gobs.tablet);
  assert.ok(FLAME_STREAM.gobs.tablet < FLAME_STREAM.gobs.high && FLAME_STREAM.gobs.low <= FLAME_STREAM.gobs.tablet);
  const odd = flameGame(true); odd.fx.quality = 'nonsense';
  emitFlame(odd.game, V(0, 1.4, 0), V(0, 0, -1), FLAMER);
  assert.equal(odd.made.length, 1, 'an unknown tier gets the least');
  const bare = flameGame(false);
  emitFlame(bare.game, V(0, 1.4, 0), V(0, 0, -1), FLAMER);
  assert.equal(bare.made.length, 0);
  assert.ok(bare.sprites.filter((s) => s.additive).length >= FLAMER.flame.core, 'the old stream');
});

test('a rocket lays its smoke by distance flown: no beads at speed, no flood after a stall', () => {
  const run = (speed, dt, steps, quality) => {
    const puffs = [], fx = { quality, S: { glow: 'g' }, spawn: (o) => { if (!o.additive) puffs.push({ ...o, pos: o.pos.clone() }); }, sourceWind: () => 1, sourceOpen: () => 1 };
    const pr = new Projectiles({ fx }), p = { pos: V(0, 2, 0), vel: V(speed, 0, 0), trail: 0 };
    for (let i = 0; i < steps; i++) { p.pos.x += speed * dt; pr._trail(p, dt); }
    return { puffs, flown: speed * dt * steps };
  };
  for (const q of ['high', 'tablet', 'low']) {
    const gap = ROCKET_TRAIL.gap[q], { puffs, flown } = run(42, 1 / 60, 60, q);
    assert.ok(Math.abs(puffs.length - flown / gap) <= 2, `${q}: ${puffs.length} puffs over ${flown} m`);
    const xs = puffs.map((s) => s.pos.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] < gap * 1.5 + 1e-6, 'evenly spaced');
    assert.ok(puffs.every((s) => s.size0 >= gap && s.hold > 0 && (s.tile === TILE.billow || s.tile === TILE.vapour)), 'each puff spans the gap');
  }
  assert.ok(ROCKET_TRAIL.gap.tablet > ROCKET_TRAIL.gap.high && ROCKET_TRAIL.gap.low > ROCKET_TRAIL.gap.tablet);
  assert.ok(run(42, 2, 1, 'high').puffs.length <= 8, 'a two-second stall is not paid back in puffs');
  assert.equal(run(42, 1 / 60, 30, 'nonsense').puffs.length, run(42, 1 / 60, 30, 'tablet').puffs.length);
});
