// The look pass on Hillside School's ceilings, pool, lamp reflections, board frames and steelwork: the numbers
// the shaders and the builders share, and the pieces of shader text that other code relies on.
import test from 'node:test';
import * as THREE from 'three';
import assert from 'node:assert/strict';
import { SC_CEIL, SC_CEIL_SLOTS, SC_CEIL_GLSL, SC_TROFFER_GLSL } from '../src/school_ceiling.js';
import { SC_ROPE, ropeColour, SC_POOL_GLSL, SC_POOL_DECK_GLSL } from '../src/school_pool.js';
import { scRooms, SC_INNER_LAMP, SC_ROOM_LOOK } from '../src/school_indoor.js';
import { FIT, SC_FRAME, fitFrame, wallFit } from '../src/school_fit.js';
import { SC_STEEL, cheekRails, buildSteel } from '../src/school_steel.js';
import { SC_STAIRS, SC_COURT, SC_Y } from '../src/school_config.js';
import { SC_LIGHT_GLSL } from '../src/school_light.js';

const balanced = (s) => (s.match(/\{/g) || []).length === (s.match(/\}/g) || []).length && (s.match(/\(/g) || []).length === (s.match(/\)/g) || []).length;
const bag = () => { const items = [], solid = []; return { items, solid, add: (mat, geo) => items.push([mat, geo]), box: (mat, x, y, z, w, h, d, o = {}) => { if (o.collide !== false) solid.push(mat); const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); items.push([mat, g]); } }; };
const bounds = (geo) => { const p = geo.attributes.position, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.count; i++) [p.getX(i), p.getY(i), p.getZ(i)].forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }); return [lo, hi]; };

test('ceiling: fittings keep clear of the lamp tiles of the 5-tile grid', () => {
  const lampTiles = [[2, 2], [3, 2]];
  for (const slot of [SC_CEIL_SLOTS.sprinkler, SC_CEIL_SLOTS.detector, SC_CEIL_SLOTS.diffuser]) {
    assert.ok(!lampTiles.some(([x, y]) => x === slot[0] && y === slot[1]), 'slot on a lamp ' + slot);
    assert.ok(slot.every((v) => Number.isInteger(v) && v >= 0 && v < 5));
  }
  assert.equal(SC_CEIL.tile * 5, 3.2); // the lamp grid of src/school_light.js
  assert.ok(SC_CEIL.gap < SC_CEIL.tile / 10 && SC_CEIL.drop > 0);
});

test('ceiling, fitting and pool shader text is well formed', () => {
  for (const s of [SC_CEIL_GLSL, SC_TROFFER_GLSL, SC_POOL_GLSL, SC_POOL_DECK_GLSL, SC_LIGHT_GLSL]) {
    assert.ok(balanced(s));
    assert.ok(!/\d\.\d*\.\d|\.\.\d|NaN|undefined/.test(s));
  }
  assert.match(SC_LIGHT_GLSL, /float scCau\(vec2 p\)/);
  assert.match(SC_POOL_GLSL, /scCau\(/);
  assert.match(SC_POOL_GLSL, /scLampKAt\(/);
});

test('pool ropes: end floats one colour, the rest alternate', () => {
  for (let i = 0; i < SC_ROPE.ends; i++) { assert.equal(ropeColour(i, 1), 0); assert.equal(ropeColour(SC_ROPE.n - 1 - i, 1), 0); }
  const mid = Array.from({ length: SC_ROPE.n - 2 * SC_ROPE.ends }, (_, i) => ropeColour(i + SC_ROPE.ends, 1));
  assert.ok(new Set(mid).size === 2 && mid.every((c) => c !== 0));
  assert.notEqual(ropeColour(SC_ROPE.ends, 1), ropeColour(SC_ROPE.ends, 2)); // neighbouring ropes are out of step
});

test('rooms without a window carry more lamp light, the others are unchanged', () => {
  const rooms = scRooms(), inner = rooms.filter((r) => r.look.inner);
  assert.equal(inner.length, 2);
  for (const r of rooms) {
    const base = SC_ROOM_LOOK[r.key].lamp[3];
    assert.ok(Math.abs(r.look.lamp[3] - base * (r.look.inner ? SC_INNER_LAMP : 1)) < 1e-9, r.name + '/' + r.key);
    if (r.look.inner) assert.ok(['class', 'lab'].includes(r.name) && r.aps.length === 1);
  }
});

test('board frames: four bars round the panel and a tray under a marker board, all within reach of the wall', () => {
  for (const [kind, n] of [[FIT.board, 1 + 5 * 5], [FIT.pin, 1 + 4 * 5], [FIT.locker, 1]]) {
    const b = bag(); wallFit(b, 'm', kind, 3, 1, -7, 2.4, 1.2, [0, 1], 0);
    assert.equal(b.items.length, n);
    for (const [, geo] of b.items) { const [lo, hi] = bounds(geo); assert.ok(lo[2] >= -7 - 1e-6 && hi[2] <= -7 + SC_FRAME.tray + 0.02 && lo[0] >= 3 - 1.21 && hi[0] <= 3 + 1.21); }
  }
  const b = bag(); fitFrame(b, 'm', [0, 0, 0], [1, 0, 0], [0, 0, 1], 2, 1, false); assert.equal(b.items.length, 20);
});

test('steelwork: rails stay inside their stair, court pieces inside the court cover, nothing solid added', () => {
  const st = SC_STAIRS.filter((s) => s[5]); assert.ok(st.length >= 1);
  let nRail = 0;
  for (const s of st) {
    const b = bag(); cheekRails(b, { rail: 'r', metalDark: 'd' }, s);
    assert.equal(b.solid.length, 0); nRail += b.items.length;
    for (const [, geo] of b.items) { const [lo, hi] = bounds(geo); assert.ok(lo[0] >= s[0] - s[4] / 2 - 0.01 && hi[0] <= s[0] + s[4] / 2 + 0.01); assert.ok(Math.min(Math.abs(lo[0] - (s[0] - s[4] / 2)), Math.abs(hi[0] - (s[0] + s[4] / 2))) <= SC_STEEL.off + 0.03); }
  }
  const b = bag(), P = new Proxy({}, { get: (_, k) => k }); buildSteel(b, P);
  assert.equal(b.solid.length, 0);
  const C = SC_COURT;
  assert.ok(b.items.length > nRail + 60);
  for (const [, geo] of b.items.slice(nRail)) { const [lo, hi] = bounds(geo); assert.ok(lo[1] >= SC_Y.court - 0.001 && Math.abs(lo[0]) <= C.wallX + 0.05 && Math.abs(hi[0]) <= C.wallX + 0.05 && hi[1] <= C.roofY + 0.01 && lo[2] >= C.wallZ[0] - 0.5 && hi[2] <= C.wallZ[1] + 0.5); }
});

test('second pass: sign trays, canopy lining, gym pads and fan conduit are drawn only and stay where they belong', async () => {
  const { entranceSoffit, gymPads, fanConduit } = await import('../src/school_steel.js');
  const P = new Proxy({}, { get: (_, k) => k });
  let b = bag(); entranceSoffit(b, P, -4.2, 4.2, 15.25, -29.4, -27);
  assert.equal(b.solid.length, 0); assert.ok(b.items.length > 20);
  for (const [, geo] of b.items) { const [lo, hi] = bounds(geo); assert.ok(lo[1] >= 15.25 - SC_STEEL.lining - 0.031 && hi[1] <= 15.25 + 1e-6 && lo[0] >= -4.2 - 1e-6 && hi[0] <= 4.2 + 1e-6 && lo[2] >= -29.4 - 1e-6 && hi[2] <= -27 + 1e-6); }
  b = bag(); gymPads(b, P, -45.6);
  assert.equal(b.solid.length, 0);
  for (const [, geo] of b.items) { const [lo, hi] = bounds(geo); assert.ok(lo[0] >= -45.6 - 0.03 && hi[0] <= -45.6 + 1.9 && lo[2] >= SC_STEEL.padZ[0] - 1e-4 && hi[2] <= SC_STEEL.padZ[1] + 1e-4);
    if (hi[0] > -45.6 + 0.06) assert.ok(lo[1] >= 2.85, 'only the backboards stand off the wall, overhead'); else assert.ok(hi[1] <= 4.6); }
  assert.ok(SC_STEEL.padZ[0] > 28.6 + 0.5, 'pads clear of the west door (z 24.6 to 28.6)');
  b = bag(); const room = [-45.6, -38.25, 8, 11.4, -15.7, -9.4]; fanConduit(b, P, room, [-44.8, -41.6], -12.8);
  assert.equal(b.solid.length, 0);
  for (const [, geo] of b.items) { const [lo, hi] = bounds(geo); assert.ok(lo[0] >= room[0] - 1e-6 && hi[0] <= room[1] && lo[1] >= room[2] + 1.3 && hi[1] <= room[3] + 1e-6 && lo[2] >= room[4] && hi[2] <= room[5]); }
});

test('fourth pass: atrium finishes, soft rooflight, room plates, directory and lower-tier court fills', async () => {
  const { SC_ATRIUM_LOOK, SC_ATRIUM_LANES, SC_ATRIUM_WALL_GLSL, SC_ATRIUM_FLOOR_GLSL } = await import('../src/school_atrium.js');
  const { SC_ATRIUM, SC_COURT_MARKS } = await import('../src/school_config.js');
  const { SC_ROOF_SOFT } = await import('../src/school_day.js');
  const { SC_PLATES, SC_DIRECTORY, SC_SIGNS } = await import('../src/school_signs.js');
  const { SC_COURT_FILL_EXPR } = await import('../src/school_court.js');
  for (const s of [SC_ATRIUM_WALL_GLSL, SC_ATRIUM_FLOOR_GLSL, SC_COURT_FILL_EXPR]) { assert.ok(balanced(s)); assert.ok(!/undefined|NaN/.test(s)); }
  // a whole number of tiles in the dado, the capping course being the top one
  assert.ok(Math.abs(SC_ATRIUM_LOOK.dado / SC_ATRIUM_LOOK.tile - Math.round(SC_ATRIUM_LOOK.dado / SC_ATRIUM_LOOK.tile)) < 1e-9);
  // every wear lane lies inside the hall, and none runs through the lift core
  const [x0, x1, , , z0, z1] = SC_ATRIUM.hall, [c0, c1, cz0, cz1] = SC_ATRIUM.core;
  for (const [ax, az, bx, bz] of SC_ATRIUM_LANES) for (let t = 0; t <= 1; t += 0.05) {
    const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    assert.ok(x >= 0 && x <= x1 + 1e-6 && z >= z0 - 1e-6 && z <= z1 + 1e-6, `lane point ${x},${z} outside the hall`);
    assert.ok(!(x < c1 + 0.3 && z > cz0 - 0.3 && z < cz1 + 0.3), `lane point ${x},${z} in the lift core`);
  }
  assert.ok(x0 < 0 && c0 < 0);
  assert.ok(SC_ROOF_SOFT > 0.004 && SC_ROOF_SOFT < 0.1);
  // plates and directory rows have both languages, and their keys do not collide with the sign list
  const keys = new Set(SC_SIGNS.map((s) => s[0]));
  for (const [key, no, zh, en] of SC_PLATES) { assert.ok(!keys.has(key) && /^\d{3}$/.test(no) && zh && en); keys.add(key); }
  assert.equal(SC_DIRECTORY.length, 4); assert.deepEqual(SC_DIRECTORY.map((r) => r[0]), ['4', '3', '2', '1']);
  // the lower tiers' fill uses the same court numbers the high tier's markings do
  assert.ok(SC_COURT_FILL_EXPR.includes(String(SC_COURT_MARKS.centre)) || SC_COURT_FILL_EXPR.includes(SC_COURT_MARKS.centre.toFixed(1)));
  // hall fittings hang, room fittings stay in the tiles; backboards stand off the gym wall above head height
  const { SC_LAMP_DROP } = await import('../src/school_rooms.js'); assert.ok(SC_LAMP_DROP > 0.2 && SC_LAMP_DROP < 1);
  const { SC_PLATE } = await import('../src/school_dress.js');
  assert.ok(SC_PLATE.x[0] > 31.7 - 33.5 + 31.7 + 0.9 || SC_PLATE.x[0] < 31.7 - 0.9, 'north plates clear of the open leaf');
  assert.ok(SC_PLATE.y > 1.9 && SC_PLATE.y + SC_PLATE.h / 2 < 2.8);
  assert.ok(SC_STEEL.rim === 3.05 && SC_STEEL.boardZ.every((z) => z - 0.9 >= SC_STEEL.padZ[0] && z + 0.9 <= SC_STEEL.padZ[1]));
});

test('fourth pass: the bus loop crossing lies on the road, clear of the parked bus and the bay islands', async () => {
  const { SC_LOOP_PAINT } = await import('../src/school_outdoor.js');
  const { SC_LOOP } = await import('../src/school_config.js');
  const [bx, , bl] = SC_LOOP.bus, K = SC_LOOP_PAINT;
  assert.ok(K.zebra[1] < bx - bl / 2 - K.bay - 0.5, 'crossing west of the bus bay');
  assert.ok(K.zebra[0] > SC_LOOP.island[0] && K.zebra[1] < SC_LOOP.bayIsland[0]);
  assert.ok(K.bar * 2 < SC_LOOP.road / 3);
});
