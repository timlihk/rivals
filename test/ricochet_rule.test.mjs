// Ricochet rule: angle and material, the same seed twice, speed lost, and no NaN.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ricochet, ricoChance, ricoKeep, visualSeed } from '../src/ricochet_rule.js';
import { hookAudio } from '../src/audio_hooks.js';

const rad = (d) => d * Math.PI / 180;
function shot(deg, surface, extra = {}) {
  const nx = 0, ny = 0, nz = 1;
  return {
    x: 1, y: 2, z: 3, dx: Math.cos(rad(deg)), dy: 0, dz: -Math.sin(rad(deg)),
    nx, ny, nz, surface, energy: 1, speed: 880, kind: 'ar', calibre: '5.56', owner: 4, seed: 1,
    ...extra,
  };
}
function fieldsFinite(o) {
  for (const k of ['probability', 'dx', 'dy', 'dz', 'speed', 'energy', 'keep', 'graze', 'approach', 'seed']) {
    assert.equal(Number.isFinite(o[k]), true, k);
  }
}

test('steel and concrete glance, and the soft materials do not', () => {
  assert.ok(ricoChance('metal', 10) > 0.7, 'steel at 10° is the usual case');
  assert.ok(ricoChance('steel', 15) > 0.5, 'steel at 15° still mostly glances');
  assert.ok(ricoChance('metal', 30) < 0.15, 'steel above 30° is rare');
  assert.equal(ricoChance('metal', 80), 0);
  assert.equal(ricoChance('metal', 0), 0.97);
  assert.equal(ricoChance('metal', 10), 0.84);
  assert.equal(ricoChance('concrete', 10), 0.58);
  assert.ok(ricoChance('concrete', 30) < 0.15);
  assert.equal(ricoChance('concrete', 50), 0);
  assert.equal(ricoChance('stone', 10), ricoChance('concrete', 10));
  assert.ok(ricoChance('water', 2) > 0.4);
  assert.equal(ricoChance('water', 20), 0);
  for (const s of ['wood', 'timber', 'plaster', 'plasterboard', 'drywall', 'dirt', 'sand', 'soil', 'grass', 'mud', 'gravel', 'glass', 'flesh', 'rubber', 'sheet metal']) {
    assert.equal(ricoChance(s, 0), 0, s);
    assert.equal(ricoChance(s, 5, 1), 0, s);
  }
});

test('energy, calibre and a round that is not a bullet', () => {
  assert.equal(ricoChance('metal', 0, 0.05), 0, 'a spent round sticks');
  assert.ok(Math.abs(ricoChance('metal', 0, 0.31) - 0.97 * 0.5) < 1e-9);
  assert.ok(ricoChance('metal', 10, 1, '12-gauge pellet', 'shotgun') < ricoChance('metal', 10));
  assert.ok(ricoChance('metal', 10, 1, '.338', 'sniper') > ricoChance('metal', 10));
  assert.ok(ricoChance('metal', 10, 1, '.338', 'sniper') <= 0.98);
  assert.ok(ricoChance('metal', 40, 1, '.50 BMG', 'm82') < ricoChance('metal', 40));
  const beam = ricochet(shot(10, 'metal', { kind: 'beam', calibre: 'beam' }), {});
  assert.equal(beam.ok, true);
  assert.equal(beam.bounce, false);
  assert.equal(beam.whine, false);
  assert.equal(beam.probability, 0);
});

test('the same seed is the same bounce, and a 10 cm nudge is not', () => {
  const a = {}, b = {};
  const ra = ricochet(shot(12, 'metal', { seed: 99 }), a);
  const rb = ricochet(shot(12, 'metal', { seed: 99 }), b);
  assert.equal(ra, a);
  assert.deepEqual(ra, rb);
  const shared = ricochet(shot(12, 'metal', { seed: 99 }));
  assert.equal(ricochet(shot(12, 'metal', { seed: 3 })), shared, 'the default out object is reused');
  assert.equal(visualSeed(4, 1.02, 2, 3, 1, 0, 0), visualSeed(4, 1.04, 2, 3, 1, 0, 0));
  assert.notEqual(visualSeed(4, 1.02, 2, 3, 1, 0, 0), visualSeed(4, 1.08, 2, 3, 1, 0, 0));
  const q1 = ricochet(shot(12, 'steel', { seed: 0, x: 1.02 }), {});
  const q2 = ricochet(shot(12, 'steel', { seed: 0, x: 1.04 }), {});
  assert.equal(q1.bounce, q2.bounce);
  assert.equal(q1.dx, q2.dx);
  assert.equal(q1.dy, q2.dy);
  assert.equal(q1.dz, q2.dz);
});

test('a glance keeps less than the speed it arrived with, and the cone stays narrow', () => {
  assert.ok(ricoKeep('metal', 0) < 1 && ricoKeep('metal', 0) > ricoKeep('metal', 30));
  let seen = null;
  for (let s = 1; s < 40 && !seen; s++) {
    const o = ricochet(shot(0, 'metal', { seed: s, speed: 800, energy: 1, dx: 1, dy: 0, dz: 0, nx: 0, ny: 1, nz: 0 }), {});
    if (o.bounce) seen = o;
  }
  assert.ok(seen, 'a flat steel hit does glance for some seed');
  assert.ok(Math.abs(seen.speed - 640) < 1e-6);
  assert.ok(Math.abs(seen.energy - 0.64) < 1e-6);
  assert.ok(seen.speed < 800 && seen.energy < 1);
  const deg = 20;
  const nx = 0, ny = 0, nz = 1;
  const dx = Math.cos(rad(deg)), dz = -Math.sin(rad(deg));
  const dot = dz * nz;
  let mx = dx, my = 0, mz = dz - 2 * dot * nz;
  const ml = Math.hypot(mx, my, mz);
  mx /= ml; my /= ml; mz /= ml;
  const half = 0.03 + 0.0008 * deg;
  for (let s = 1; s <= 40; s++) {
    const o = ricochet(shot(deg, 'metal', { seed: s }), {});
    const align = Math.min(1, Math.max(-1, o.dx * mx + o.dy * my + o.dz * mz));
    const off = Math.acos(align);
    assert.ok(off <= half + 1e-6, `seed ${s} left the cone by ${off}`);
    assert.ok(Math.abs(Math.hypot(o.dx, o.dy, o.dz) - 1) < 1e-6);
  }
});

test('ten degrees of steel bounces, eighty does not, and nothing is NaN', () => {
  let low = 0, high = 0;
  for (let s = 1; s <= 200; s++) {
    const a = ricochet(shot(10, 'metal', { seed: s }), {});
    const b = ricochet(shot(80, 'metal', { seed: s }), {});
    fieldsFinite(a); fieldsFinite(b);
    if (a.bounce) low++;
    if (b.bounce) high++;
    assert.equal(b.bounce, false);
    assert.equal(a.whine, a.bounce);
  }
  assert.ok(low > 140, `10° bounced ${low}/200`);
  assert.equal(high, 0);
  const bad = ricochet({ dx: NaN, dy: 0, dz: 1, nx: 0, ny: 1, nz: 0, surface: 'metal', energy: NaN, speed: Infinity }, {});
  assert.equal(bad.ok, false);
  assert.equal(bad.bounce, false);
  fieldsFinite(bad);
  assert.equal(ricochet(null, {}).bounce, false);
  const water = ricochet(shot(3, 'water', { seed: 2, nx: 0, ny: 1, nz: 0, dx: Math.cos(rad(3)), dy: -Math.sin(rad(3)), dz: 0 }), {});
  if (water.bounce) assert.equal(water.whine, false, 'a water skip is not the metal whine');
  const out = ricochet(shot(5, 'metal', { dx: 1, dy: 0, dz: 0, nx: 1, ny: 0, nz: 0 }), {});
  assert.equal(out.hit, false, 'a round leaving the face is an exit, not a bounce');
  assert.equal(out.bounce, false);
});

test('the whine follows the rule, and the 10% share remains only as a fallback', () => {
  const listen = (rnd) => {
    const calls = [];
    const sys = {
      rnd: () => rnd, stepEvent: {}, impact: () => calls.push('impact'), ricochet: () => calls.push('rico'),
      tink() {}, footstepAt() {}, bodyFall() {},
    };
    const fxL = {};
    const game = { time: 0, fx: { on: (t, fn) => { fxL[t] = fn; return () => {}; } }, roster: { localId: 1, list: [] } };
    hookAudio(sys, game);
    return { fxL, calls };
  };
  const yes = listen(0.99);
  yes.fxL.impact({ x: 1, y: 2, z: 3, material: 'metal', big: true, ricochet: true });
  assert.ok(yes.calls.includes('rico'), 'a real glance whines, including a sniper round');
  const no = listen(0);
  no.fxL.impact({ x: 1, y: 2, z: 3, material: 'metal', big: false, ricochet: false });
  assert.equal(no.calls.includes('rico'), false);
  const old = listen(0.99);
  old.fxL.impact({ x: 1, y: 2, z: 3, material: 'metal', big: false });
  assert.equal(old.calls.includes('rico'), false, 'undefined still means the 10% roll');
  const fall = listen(0);
  fall.fxL.impact({ x: 4, y: 5, z: 6, material: 'concrete', big: false, ricochet: null });
  assert.ok(fall.calls.includes('rico'));
  assert.equal(fall.calls[0], 'impact');
});
