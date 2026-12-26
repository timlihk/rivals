// Old Town's spawn walls and furnished rooms, and the panelled cargo box of the modelled lorry.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SPAWN_WALL, pierAllowed, spawnWalls } from '../src/town_spawn_walls.js';
import { ROOM } from '../src/town_room_kit.js';
import { TOWN_RENDER, renderDecl, renderMask, renderCoat } from '../src/town_render.js';
import { REAL_BOX, boxFaces, boxFilm, dressBox } from '../src/vehicle_real_box.js';

test('no pier stands across either depot gate, and the piers elsewhere stay', () => {
  assert.equal(pierAllowed(-55, SPAWN_WALL.gate), false, 'west gate');
  assert.equal(pierAllowed(55, -SPAWN_WALL.gate), false, 'east gate (the map is mirrored through its centre)');
  assert.equal(pierAllowed(-55, SPAWN_WALL.gate + SPAWN_WALL.gateClear + 0.5), true, 'beside the gate');
  assert.equal(pierAllowed(-55, SPAWN_WALL.fountain), true);
  assert.equal(pierAllowed(0, SPAWN_WALL.gate), true, 'a wall elsewhere in town');
});

test('the spawn wall dressing is for the desktop tiers only, and what it hangs on the wall stays shallow', () => {
  const b = { add() { throw new Error('drawn on a tier that keeps the bare wall'); }, box() { throw new Error('drawn'); } };
  assert.equal(spawnWalls(b, {}, 1, false), 0);
  assert.ok(SPAWN_WALL.out <= 0.35, 'nothing stands further out than a wall pier');
  for (const [z] of SPAWN_WALL.climbers) assert.ok(Math.abs(z - SPAWN_WALL.gate) > SPAWN_WALL.gateClear, `a climber hangs in the gate at ${z}`);
});

test('the old render is drawn by the ashlar program from named constants', () => {
  assert.match(renderDecl, /float trKeep\(vec2 p\)/);
  assert.match(renderMask, /trOn/);
  assert.match(renderCoat('1.'), /diffuseColor/);
  assert.ok(TOWN_RENDER.keep > 0 && TOWN_RENDER.keep < 1 && TOWN_RENDER.stone > 0 && TOWN_RENDER.stone < 0.4);
});

test('room pieces need a clear run of wall, and every rug has three colours', () => {
  assert.ok(ROOM.table.span > ROOM.table.w && ROOM.bed.span > ROOM.bed.l);
  assert.ok(ROOM.bed.d < 0.9, 'the bed stays against the wall: it is drawn only');
  for (const r of ROOM.rug) assert.equal(r.length, 3);
});

// a stand-in for the decoded model: a box body 3.6 m long behind the cab
function fakeModel() {
  const g = new THREE.BoxGeometry(3.6, 1.7, 1.9).translate(-0.8, 1.7, 0);
  return { levels: { near: { paint: [{ role: 'paint_box', g }] } } };
}

test('the lorry box is measured from the model and panelled: rails, posts and rear doors; fewer pieces far away', () => {
  const model = fakeModel(), f = boxFaces(model, 1.05);
  assert.ok(Math.abs(f.x0 + 2.6) < 1e-6 && Math.abs(f.x1 - 1) < 1e-6 && Math.abs(f.hw - 0.95) < 1e-6 && Math.abs(f.y0 - 0.85) < 1e-6 && Math.abs(f.y1 - 2.55) < 1e-6);
  assert.equal(boxFaces(model, 1.05), f, 'measured once');
  assert.equal(boxFaces({ levels: { near: { paint: [] } } }, 1.05), null, 'a model without a box gets no panels');
  const near = { trim: [] }, far = { trim: [] };
  dressBox(near, f, true); dressBox(far, f, false);
  assert.ok(near.trim.length > far.trim.length && far.trim.length >= 2 * (4 + REAL_BOX.posts));
  const box = new THREE.Box3();
  for (const g of near.trim) { g.computeBoundingBox(); box.union(g.boundingBox); assert.ok(g.attributes.color && g.attributes.aux, 'trim layout'); }
  assert.ok(box.min.x > f.rear - 0.06 && Math.abs(box.max.z) < f.hw + 0.04 && box.max.y <= f.y1 + 1e-6 && box.min.y >= f.y0 - 1e-6, 'the panels stay on the box: its collider is unchanged');
});

test('the lorry box is dirtier low down and on its rear', () => {
  const f = boxFaces(fakeModel(), 1.05);
  const low = boxFilm(f, [0, f.y0 + 0.05, 0.95], 0), mid = boxFilm(f, [0, f.y0 + 1.2, 0.95], 0), rear = boxFilm(f, [f.x0, f.y0 + 1.2, 0], -1);
  assert.ok(low > mid + 0.2 && rear > mid + 0.2 && mid >= REAL_BOX.film[0]);
});
