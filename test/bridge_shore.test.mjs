// Iron Bridge banks (src/bridge_shore.js, src/bridge_flora.js, src/bridge_boats.js, src/port_wear.js marks).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { SHORE, shoreHeight, farGround, strip, rockArmour } from '../src/bridge_shore.js';
import { FLORA, deckDistance, cardTree } from '../src/bridge_flora.js';
import { BOATS, barge } from '../src/bridge_boats.js';
import { BANK_WOODS, woodSites, bankWoods } from '../src/bridge_banks.js';

test('the stepped bank meets the water, the wall and the far ground', () => {
  const S = SHORE;
  for (const z of [-200, -61.5, 0, 33, 180]) {
    assert.ok(shoreHeight(-1, S.edge, z) < S.waterY, 'the west rocks start under water');
    assert.ok(Math.abs(shoreHeight(-1, S.toe + 1, z) - S.pathY) < 0.05, 'the towpath is level');
    assert.equal(shoreHeight(1, S.edge + 1, z), S.quayY);
    for (const side of [-1, 1]) {
      assert.equal(shoreHeight(side, S.wall, z), S.wallTop);
      assert.ok(Math.abs(shoreHeight(side, S.top, z) - farGround(side * S.top, z)) < 1e-9, 'no step where the far ground takes over');
    }
  }
  assert.ok(S.pathY > S.waterY + 1 && S.quayY > S.waterY + 1 && S.wallTop > S.pathY + 2);
});

test('a strip of bank is a grid in world coordinates facing up on both sides', () => {
  for (const side of [-1, 1]) {
    const g = strip(side, SHORE.wall, SHORE.top, -20, 20, 4, 8), p = g.attributes.position, n = g.attributes.normal;
    assert.equal(p.count, 5 * 9);
    assert.equal(g.index.count, 4 * 8 * 6);
    for (let i = 0; i < p.count; i++) {
      assert.ok(side * p.getX(i) >= SHORE.wall - 1e-6 && side * p.getX(i) <= SHORE.top + 1e-6);
      assert.ok(n.getY(i) > 0.3, 'normal ' + n.getY(i));
    }
  }
});

test('the rock armour lies along the west waterline and is the same every build', () => {
  const zs = [[-40, -37], [12, 15]], a = rockArmour(zs), b = rockArmour(zs), p = a.attributes.position;
  assert.ok(p.count > 0 && p.count % 60 === 0, 'whole 20-face blocks');
  assert.deepEqual(Array.from(p.array), Array.from(b.attributes.position.array));
  for (let i = 0; i < p.count; i++) assert.ok(p.getX(i) < -SHORE.rocks.from + 1.5 && p.getX(i) > -SHORE.rocks.to - 1.5, 'x ' + p.getX(i));
});

test('leaf-card trees are the ones near the deck', () => {
  assert.equal(deckDistance(10, 0), 0);
  assert.equal(deckDistance(-(FLORA.deckX + 30), 40), 50);
  assert.ok(cardTree([60, 20]) && !cardTree([60, FLORA.cards + 5]) && !cardTree([FLORA.deckX + FLORA.cards + 1, 0]));
});

test('the far woods split into a part every tier draws and a part only the lite tiers draw', () => {
  const heightAt = () => 0, clump = () => 0.8, mat = () => new THREE.MeshStandardMaterial();
  const all = [], split = [], tag = (m) => Object.assign(m.clone(), { userData: { ...m.userData, lite: true } });
  const n = bankWoods({ add: (m, g) => all.push([m, g]) }, { sand: mat() }, mat(), heightAt, clump);
  const m = bankWoods({ add: (mm, g) => split.push([mm, g]) }, { sand: mat() }, mat(), heightAt, clump, { lite: cardTree, liteLeaf: tag, liteBark: tag });
  assert.equal(n, m);
  const crowns = (list, lite) => list.filter(([mm, g]) => !!mm.userData.lite === lite && g.attributes.normal && g.index).reduce((s, [, g]) => s + g.attributes.position.count, 0);
  assert.ok(split.some(([mm]) => mm.userData.lite), 'some trees are near the deck');
  assert.equal(crowns(split, false) + crowns(split, true), crowns(all, false), 'no tree lost or doubled');
  const near = [-1, 1].flatMap((s) => woodSites(s, clump)).filter(cardTree).length;
  assert.ok(near > 0 && near < n);
  assert.ok(BANK_WOODS.coarse > 0);
});

test('the barge floats at the waterline, clear of the quay wall, without colliders', () => {
  const got = [], b = { add: (m, g) => got.push(g), box: () => { throw new Error('a boat adds no collider box'); } };
  const mat = new THREE.MeshStandardMaterial(), M = new Proxy({}, { get: (t, k) => (k === 'paint' ? () => mat : k === 'as' ? undefined : mat) });
  barge(b, M, 36, 58, SHORE.waterY);
  assert.ok(got.length > 5);
  const box = new THREE.Box3();
  for (const g of got) { g.computeBoundingBox(); box.union(g.boundingBox); }
  assert.ok(box.min.y < SHORE.waterY && box.max.y > SHORE.waterY + 1, 'hull spans the waterline');
  assert.ok(box.max.x < SHORE.edge + 0.5, 'inside the river: ' + box.max.x);
  assert.ok(BOATS.barge);
});
