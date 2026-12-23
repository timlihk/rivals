// Old Town's second look pass: the settled-dirt field, the analytic lamp table and the sky plate variant.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { settleField } from '../src/town_settle.js';
import { LAMPS, lampDecl, pavingHistory, limewashHistory } from '../src/town_history.js';

const BOUNDS = { minX: -4, maxX: 4, minZ: -2, maxZ: 2 };
const box = (minX, minZ, maxX, maxZ, minY = 0, maxY = 2) => ({ minX, minY, minZ, maxX, maxY, maxZ });
const at = (f, x, z) => f.bytes[Math.floor((z - BOUNDS.minZ) / 0.2) * f.w + Math.floor((x - BOUNDS.minX) / 0.2)];

test('settled dirt is full at a wall, fades with distance and is gone 1.4 m away', () => {
  const f = settleField([box(-1, -2, -0.6, 2)], BOUNDS);
  assert.equal(f.w, 40); assert.equal(f.h, 20);
  assert.equal(at(f, -0.8, 0), 255);
  const near = at(f, -0.3, 0), mid = at(f, 0.3, 0), far = at(f, 2.5, 0);
  assert.ok(near > mid && mid > far, `${near} > ${mid} > ${far}`);
  assert.equal(far, 0);
});

test('settled dirt ignores the ground slab, kerb-high boxes, things overhead and thin posts', () => {
  const none = settleField([box(-4, -2, 4, 2, -8, 0), box(-1, -1, 1, 1, 0, 0.12), box(-1, -1, 1, 1, 2.4, 3), box(0, 0, 0.1, 0.1)], BOUNDS);
  assert.equal(Math.max(...none.bytes), 0);
});

test('settled dirt clips boxes that reach past the bounds', () => {
  const f = settleField([box(-9, -9, -3.5, 9)], BOUNDS);
  assert.equal(at(f, -3.9, 0), 255);
  assert.equal(at(f, 3.9, 0), 0);
});

test('the lamp table matches where the map stands its lanterns and shop lamps', () => {
  const src = fs.readFileSync(new URL('../src/map_town.js', import.meta.url), 'utf8');
  assert.match(src, /for \(const x of \[-52, -36, -20\]\) \{\s*streetLantern\(b, M, x \* m, 5\.5 \* m, 7\);\s*streetLantern\(b, M, \(x \+ 8\) \* m, -5\.5 \* m, 7\);/);
  const { pitch, rows, minX, maxX } = LAMPS.lantern;
  const stood = [];
  for (const m of [1, -1]) for (const x of [-52, -36, -20]) stood.push([x * m, 5.5 * m], [(x + 8) * m, -5.5 * m]);
  for (const [x, z] of stood) {
    const row = rows.find((r) => r[0] === z);
    assert.ok(row, 'row at z ' + z);
    assert.equal(Math.round((x - row[1]) / pitch) * pitch + row[1], x);
    assert.ok(Math.abs(x) >= minX && Math.abs(x) <= maxX);
  }
  for (const [x, z, half] of LAMPS.shop.fronts) assert.ok(Math.abs(x) < 64 && Math.abs(z) < 44 && half > 1.5 && half < 2.5);
  assert.ok(LAMPS.alley.z > 44, 'alley lamps hang outside the play boundary');
});

test('history GLSL avoids reserved words and declares what the paving program reads', () => {
  for (const text of [lampDecl, pavingHistory, limewashHistory]) assert.doesNotMatch(text, /\b(patch|sample|input|output|filter|common|active)\b\s*=/);
  assert.match(pavingHistory, /townSettle/);
  assert.match(pavingHistory, /float tGloss=/);
});

test('only Old Town compiles the haze sky plate; its cars carry no plates; sign texts are invented', () => {
  const sky = fs.readFileSync(new URL('../src/pier_sky.js', import.meta.url), 'utf8');
  assert.match(sky, /fragmentShader: light\.haze \? hazeFS : plateFS/);
  assert.equal((sky.match(/haze:1/g) || []).length, 1);
  const map = fs.readFileSync(new URL('../src/map_town.js', import.meta.url), 'utf8');
  assert.match(map, /noPlate: true/);
  const signs = fs.readFileSync(new URL('../src/town_graphics.js', import.meta.url), 'utf8');
  assert.doesNotMatch(signs, /TINTORI|BELLINI|SANT|SAN LUCA/);
});

test('sky plate variant anchors hold no indentation or line breaks (the build squeezes shader text)', () => {
  const sky = fs.readFileSync(new URL('../src/pier_sky.js', import.meta.url), 'utf8');
  const block = sky.slice(sky.indexOf('const hazeFS = ['), sky.indexOf('].reduce('));
  const anchors = [...block.matchAll(/^\s*\['([^']+)',/gm)].map((m) => m[1]);
  assert.equal(anchors.length, 4);
  for (const a of anchors) assert.doesNotMatch(a, /^\s|\s$|\s\s|\n/);
});
