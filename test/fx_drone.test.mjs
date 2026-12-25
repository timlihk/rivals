// The drone's downwash and its wreck (src/fx_drone.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { DroneFx } from '../src/fx_drone.js';
import { DRONE_FX as D } from '../src/fx_look.js';

const floor = { raycast(x, y, z, dx, dy, dz, max, out) { if (!(dy < 0) || y < 0) return false; const t = -y / dy; if (t > max) return false; out.t = t; out.nx = 0; out.ny = 1; out.nz = 0; return true; } };
function fakeFx(quality = 'high') {
  const fx = { quality, puffs: [], bits: 0, group: { add() {} }, particles: { spawn: (o) => fx.puffs.push({ y: o.pos.y, r: o.color.r, add: !!o.additive }) }, addDebris: () => { fx.bits++; } };
  return fx;
}
const rec = (y) => [{ on: true, x: 0, y, z: 0, yaw: 0, pitch: 0, roll: 0, team: 1 }];

test('downwash: dust under a low hover, more the lower it is, none from height or on the low tier', () => {
  const low = fakeFx(), mid = fakeFx(), high = fakeFx(), off = fakeFx('low');
  const a = new DroneFx(low), b = new DroneFx(mid), c = new DroneFx(high), d = new DroneFx(off);
  for (let i = 0; i < 120; i++) { a.update(1 / 60, rec(0.4), floor); b.update(1 / 60, rec(1.6), floor); c.update(1 / 60, rec(D.wash.reach + 1), floor); d.update(1 / 60, rec(0.4), floor); }
  assert.ok(low.puffs.length > 20, `dust under a 0.4 m hover (${low.puffs.length})`);
  assert.ok(mid.puffs.length > 0 && mid.puffs.length < low.puffs.length);
  assert.equal(high.puffs.length, 0);
  assert.equal(off.puffs.length, 0);
  assert.ok(low.puffs.every((p) => Math.abs(p.y - D.wash.lift) < 1e-6), 'made on the ground, not at the drone');
});

test('downwash under the pilot\'s own drone, which its page does not draw; not twice when it is drawn', () => {
  const fx = fakeFx(), d = new DroneFx(fx);
  for (let i = 0; i < 60; i++) d.update(1 / 60, [{ on: false }], floor, { x: 5, y: 0.5, z: 5 });
  const own = fx.puffs.length;
  assert.ok(own > 5);
  const fx2 = fakeFx(), d2 = new DroneFx(fx2);
  for (let i = 0; i < 60; i++) d2.update(1 / 60, [{ on: true, x: 5, y: 0.5, z: 5 }], floor, { x: 5, y: 0.5, z: 5 });
  assert.ok(Math.abs(fx2.puffs.length - own) <= 2);
});

test('a shot-down drone falls with the speed it had, smokes, strikes the ground, lies, then is gone', () => {
  const fx = fakeFx(), d = new DroneFx(fx);
  for (let i = 0; i < 10; i++) d.update(1 / 60, [{ on: true, x: i * 0.1, y: 6, z: 0, team: 1 }], floor); // 6 m/s along x
  const w = d.down({ x: 0.9, y: 6, z: 0 });
  assert.ok(w.on && w.team === 1);
  assert.ok(Math.abs(w.vx - 6 * D.wreck.carry) < 0.2, `carries its speed (${w.vx})`);
  fx.puffs.length = 0;
  let t = 0;
  while (w.lain < 0 && t < 5) { d.update(1 / 60, [], floor); t += 1 / 60; }
  assert.ok(t > 0.9 && t < 1.4, `a 6 m fall takes about 1.1 s (${t})`);
  assert.ok(Math.abs(w.y - D.wreck.rest) < 0.02, 'on the ground');
  assert.ok(w.x > 2, 'it went on along its way');
  assert.ok(fx.puffs.filter((p) => p.r === D.wreck.smoke[0]).length > 10, 'a smoke trail');
  assert.equal(fx.bits, D.wreck.bits);
  for (let i = 0; i < 60 * (D.wreck.lie + 0.5); i++) d.update(1 / 60, [], floor);
  assert.equal(w.on, false);
  assert.equal(d.down({ x: NaN, y: 0, z: 0 }), null);
  for (let i = 0; i < 5; i++) d.down({ x: i * 20, y: 3, z: 0 });
  assert.equal(d.wrecks.length, D.wreck.pool, 'pooled');
  d.clear();
  assert.equal(d.wrecks.some((c) => c.on), false);
});
