import test from 'node:test';
import assert from 'node:assert/strict';
import { stepBullet, flightTime, dropAfter, falloff, penetrate, boxExit, solidAt, rayAabb, speedAt } from '../src/ballistics_math.js';
import { BALLISTICS, WEAPONS } from '../src/config.js';

const G = BALLISTICS.gravity;

// fly a bullet horizontally until it has covered x metres; returns { t, drop, v }
function fly(v0, drag, x, h = 1 / 240) {
  const b = { x: 0, y: 0, z: 0, vx: v0, vy: 0, vz: 0 };
  let t = 0;
  for (let i = 0; i < 100000; i++) {
    const px = b.x, py = b.y, pt = t;
    stepBullet(b, h, G, drag);
    t += h;
    if (b.x >= x) {
      const f = (x - px) / (b.x - px);
      return { t: pt + f * h, drop: -(py + f * (b.y - py)), v: Math.hypot(b.vx, b.vy) };
    }
  }
  throw new Error('never arrived');
}

test('drop without drag matches g t^2 / 2 exactly', () => {
  const r = fly(400, 0, 50);
  const t = 50 / 400;
  assert.ok(Math.abs(r.t - t) < 1e-9);
  assert.ok(Math.abs(r.drop - 0.5 * G * t * t) < 1e-6, `drop ${r.drop}`);
});

test('rifle with drag: time of flight and drop at 50 m match the closed form', () => {
  const d = WEAPONS.ar;
  const r = fly(d.muzzleVel, d.drag, 50);
  const t = flightTime(50, d.muzzleVel, d.drag);
  assert.ok(Math.abs(r.t - t) / t < 0.005, `t ${r.t} vs ${t}`);
  assert.ok(Math.abs(r.drop - dropAfter(t, G)) / dropAfter(t, G) < 0.03, `drop ${r.drop}`);
  assert.ok(Math.abs(r.v - speedAt(50, d.muzzleVel, d.drag)) / r.v < 0.005);
  // about 58 ms and 1.6 cm at 50 m: small but real
  assert.ok(r.t > 0.055 && r.t < 0.062);
  assert.ok(r.drop > 0.014 && r.drop < 0.02);
});

test('revolver and buckshot drop is visible at range', () => {
  const rv = fly(WEAPONS.revolver.muzzleVel, WEAPONS.revolver.drag, 50);
  assert.ok(rv.drop > 0.07 && rv.drop < 0.1, `revolver drop ${rv.drop}`);
  const sg = fly(WEAPONS.shotgun.muzzleVel, WEAPONS.shotgun.drag, 30);
  assert.ok(sg.drop > 0.03, `buckshot drop ${sg.drop}`);
  assert.ok(sg.v < WEAPONS.shotgun.muzzleVel * 0.9, 'buckshot slows down');
});

const pen = (w, surface, th) => penetrate(surface, th, WEAPONS[w].pen, WEAPONS[w].pen, BALLISTICS, {});

test('penetration: rifle rounds pass thin wood and sheet metal, nothing passes concrete or stone', () => {
  const crate = pen('ar', 'wood', 1.0);
  assert.equal(crate.pass, true);
  assert.ok(crate.frac > 0.5 && crate.frac < 0.8, `crate frac ${crate.frac}`);
  assert.equal(pen('ar', 'metal', 0.4).pass, true, 'locker');
  for (const w of ['ar', 'sniper', 'revolver', 'shotgun']) {
    assert.equal(pen(w, 'concrete', 0.25).pass, false, w + ' concrete');
    assert.equal(pen(w, 'stone', 0.3).pass, false, w + ' stone');
    assert.equal(pen(w, undefined, 0.3).pass, false, w + ' unknown = concrete');
    assert.equal(pen(w, 'sand', 0.3).pass, false, w + ' unlisted = concrete');
  }
});

test('penetration: containers stop rifles across, nothing passes one lengthwise', () => {
  assert.equal(pen('ar', 'metal', 2.44).pass, false);
  assert.equal(pen('sniper', 'metal', 2.44).pass, true);
  for (const w of ['ar', 'sniper', 'revolver', 'shotgun']) assert.equal(pen(w, 'metal', 6.06).pass, false, w);
});

test('penetration: pistol and buckshot penetrate much less', () => {
  assert.equal(pen('revolver', 'wood', 1.0).pass, false);
  assert.equal(pen('revolver', 'wood', 0.3).pass, true);
  assert.equal(pen('shotgun', 'wood', 1.0).pass, false);
  assert.equal(pen('shotgun', 'wood', 0.14).pass, true);
  assert.equal(pen('shotgun', 'metal', 0.4).pass, false);
});

test('falloff by distance travelled', () => {
  const d = WEAPONS.revolver;
  assert.equal(falloff(d, 10), 1);
  assert.equal(falloff(d, d.falloffEnd + 50), d.falloffMin);
  const mid = falloff(d, (d.falloffStart + d.falloffEnd) / 2);
  assert.ok(Math.abs(mid - (1 + d.falloffMin) / 2) < 1e-9);
  assert.equal(falloff(WEAPONS.knife, 1), 1);
});

test('boxExit, solidAt and rayAabb', () => {
  const c = { minX: 0, maxX: 2, minY: 0, maxY: 1, minZ: -1, maxZ: 1 };
  const e = boxExit(c, 0, 0.5, 0, 1, 0, 0, {});
  assert.equal(e.t, 2); assert.equal(e.nx, 1);
  const e2 = boxExit(c, 1, 0.5, 0, 0, 0, -1, {});
  assert.equal(e2.t, 1); assert.equal(e2.nz, -1);
  assert.equal(solidAt([c], 1, 0.5, 0), c);
  assert.equal(solidAt([{ ...c, bulletPass: true }], 1, 0.5, 0), null);
  assert.equal(rayAabb(-5, 0.5, 0, 1, 0, 0, 0, 0, -1, 2, 1, 1), 5);
  assert.equal(rayAabb(-5, 3, 0, 1, 0, 0, 0, 0, -1, 2, 1, 1), -1);
});
