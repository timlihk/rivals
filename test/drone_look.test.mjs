// The spy drone's model: the parts (src/drone_airframe.js, src/drone_gun_model.js,
// src/dronebomb_model.js), the mesh they are baked into (src/drone_bake.js) and the drawn group. The size, the
// muzzle, the skids and the grenade's place are what the game's rules and effects rely on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { airframeParts, rotorCentres, ARM_HUB, PROP_Y, SKID_Y } from '../src/drone_airframe.js';
import { gunParts, muzzleBrake, BORE_Y } from '../src/drone_gun_model.js';
import { bombParts } from '../src/dronebomb_model.js';
import { bakeParts, linear } from '../src/drone_bake.js';
import { box, lathe, loft, ring, tube } from '../src/drone_geo.js';
import { ATLAS, TEAM } from '../src/config_drone_look.js';
import { PAINTERS } from '../src/drone_atlas_art.js';
import { rotorCover } from '../src/drone_textures.js';
import { quad } from '../src/specials_world_models.js';
import { DRONE_GUN, SPECIALS_FX as F } from '../src/config_specials.js';

const bounds = (position) => {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  position.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
  return { lo, hi };
};
const bake = (parts) => bakeParts(parts, TEAM);
const volume = ({ pos: p }) => {
  let v = 0;
  for (let o = 0; o < p.length; o += 9) v += p[o] * (p[o + 4] * p[o + 8] - p[o + 5] * p[o + 7]) - p[o + 1] * (p[o + 3] * p[o + 8] - p[o + 5] * p[o + 6]) + p[o + 2] * (p[o + 3] * p[o + 7] - p[o + 4] * p[o + 6]);
  return v / 6;
};
const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} vs ${b}`);

const air = bake(airframeParts()), bomb = bake(bombParts());

test('the muzzle brake ends on the bore where the gun fires from', () => {
  const { lo, hi } = bounds(bake([muzzleBrake()]).position);
  near(-lo[2], DRONE_GUN.muzzleFwd, 1e-4, 'front of the brake');
  near((lo[1] + hi[1]) / 2, BORE_Y, 1e-3, 'bore height');
  near(-bounds(bake(gunParts()).position).lo[2], DRONE_GUN.muzzleFwd, 1e-4, 'nothing of the gun ahead of it');
});

test('the airframe keeps the span, stands on its skids and stays inside the size the game gives it', () => {
  const { lo, hi } = bounds(air.position), half = F.droneSize / 2;
  assert.ok(Math.max(-lo[0], hi[0], -lo[2], hi[2]) <= half);
  near(lo[1], SKID_Y, 1e-4, 'soles of the skids');
  assert.ok(hi[1] <= 0.106, 'no taller than before: ' + hi[1]);
  const rc = rotorCentres();
  assert.equal(rc.length, 4);
  for (const [x, y, z] of rc) { near(Math.abs(x), ARM_HUB, 1e-9, 'x'); near(Math.abs(z), ARM_HUB, 1e-9, 'z'); assert.equal(y, PROP_Y); }
  near(ARM_HUB + F.droneRotor, half, 1e-9, 'rotor tips on the span');
});

test('the grenade hangs above the soles and touches neither the skids nor the gun', () => {
  const b = bounds(bomb.position);
  assert.ok(b.lo[1] > SKID_Y + 0.004, 'bottom ' + b.lo[1]);
  const gun = bounds(bake(gunParts()).position);
  assert.ok(gun.hi[2] < b.lo[2] + 0.001 || gun.hi[2] - b.lo[2] < 0.002, `gun ends at ${gun.hi[2]}, grenade starts at ${b.lo[2]}`);
  const body = bombParts().find((p) => p.cell === 'nade'), [cx, cy, cz] = body.at;
  for (let i = 0; i < air.position.length; i += 3) {
    const d = Math.hypot(air.position[i] - cx, air.position[i + 1] - cy, air.position[i + 2] - cz);
    assert.ok(d > 0.031, `airframe corner ${d} m from the grenade's centre`);
  }
});

test('both teams share the mesh and differ only where the identification paint is', () => {
  const [blue, red] = air.colors;
  assert.equal(blue.length, red.length);
  let marked = 0;
  for (let i = 0; i < blue.length; i += 3) {
    if (blue[i] === red[i] && blue[i + 1] === red[i + 1] && blue[i + 2] === red[i + 2]) continue;
    marked++;
    assert.ok(blue[i + 2] > blue[i] && red[i] > red[i + 2], 'blue is blue and red is red');
  }
  const count = airframeParts().filter((p) => p.team).length;
  assert.ok(count >= 10 && marked > 100, `${count} marked parts, ${marked} corners`);
  assert.deepEqual(linear(0xffffff).map((v) => Math.round(v * 1e6) / 1e6), [1, 1, 1]);
});

test('the mesh is sound: finite, unit normals, texture inside each cell, a triangle budget', () => {
  for (const m of [air, bomb]) {
    for (const list of [m.position, m.normal, m.uv, ...m.colors]) assert.ok(list.every(Number.isFinite));
    for (let i = 0; i < m.normal.length; i += 3) near(Math.hypot(m.normal[i], m.normal[i + 1], m.normal[i + 2]), 1, 1e-4, 'normal');
    assert.ok(m.uv.every((v) => v >= 0 && v <= 1) && m.colors.every((c) => c.every((v) => v >= 0 && v <= 1)));
    assert.ok(m.position.length / 3 < 65536);
  }
  assert.ok(air.triangles + bomb.triangles <= 12500, `${air.triangles} + ${bomb.triangles} triangles`);
});

test('the builders face outward', () => {
  const sq = [[.01, -.01], [.01, .01]];
  for (const g of [box([.1, .2, .3]), box([.1, .2, .3, .01]), lathe([[0, 0], [.1, 0], [.1, .2], [0, .2]], 12), loft([ring(0, sq, .001), ring(.1, sq, .001)]), tube([[0, 0, 0], [0, .1, .1], [0, .1, .3]], .02, 8)]) assert.ok(volume(g) > 0);
  near(volume(box([.1, .2, .3])), .006, 1e-9, 'box volume');
});

test('the atlas cells lie inside the texture, apart from each other, each with a painter', () => {
  const cells = Object.entries(ATLAS.cells);
  cells.forEach(([name, { rect: [x, y, w, h] }], i) => {
    assert.ok(x >= 0 && y >= 0 && x + w <= ATLAS.N && y + h <= ATLAS.N, name);
    assert.equal(typeof PAINTERS[name], 'function', name);
    for (const [other, { rect: [X, Y, W, H] }] of cells.slice(i + 1)) assert.ok(x + w <= X || X + W <= x || y + h <= Y || Y + H <= y, name + ' over ' + other);
  });
  for (const p of [...airframeParts(), ...bombParts()]) assert.ok(ATLAS.cells[p.cell], p.cell);
});

test('the rotor disc is thinner at the tip than at the hub and empty outside', () => {
  assert.equal(rotorCover(1.01, 0), 0);
  assert.equal(rotorCover(0.05, 0), 0);
  assert.ok(rotorCover(0.2, Math.PI / 2) > rotorCover(0.9, Math.PI / 2) && rotorCover(0.9, Math.PI / 2) > 0);
  assert.ok(rotorCover(0.5, 0) > rotorCover(0.5, Math.PI / 2), 'the smear of a blade');
});

test('a drawn drone is four draws, casts a shadow, follows the record team and drops its grenade', () => {
  const g = quad(0), drawn = [];
  g.traverse((o) => { if (o.geometry) drawn.push(o); });
  assert.equal(drawn.length, 4);
  const [body, , lamps, frag] = g.children;
  assert.ok(body.castShadow);
  assert.equal(frag.material, body.material, 'the grenade needs no material of its own');
  const blue = body.geometry, lamp = lamps.material;
  g.userData.pose({ team: 1, bomb: false }, 0);
  assert.notEqual(body.geometry, blue); assert.notEqual(lamps.material, lamp);
  assert.equal(body.geometry.index, blue.index, 'the teams share the buffers');
  assert.equal(frag.visible, false);
});
