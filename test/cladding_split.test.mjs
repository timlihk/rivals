// Central's cladding is split at the top of the shop band: walls that can hold a shop front keep the full program
// below it, everything else is drawn with the program compiled without shop fronts (src/hk_cladding.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { splitShopBand, SHOP_TOP } from '../src/hk_cladding_split.js';
import { USE, HK_PRINCES } from '../src/hk_config.js';

function wallGeo(y0, y1, hk) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, y0, 0, 4, y0, 0, 4, y1, 0, 0, y1, 0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(12).fill(.5), 3));
  g.setAttribute('hk', new THREE.Float32BufferAttribute([].concat(hk, hk, hk, hk), 4));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(8).fill(0), 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
}
const area = (g) => { if (!g) return 0; const p = g.attributes.position.array; let a = 0;
  for (let i = 0; i < p.length; i += 9) { const u = new THREE.Vector3(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]), v = new THREE.Vector3(p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]); a += u.cross(v).length() / 2; } return a; };
const ys = (g) => { const p = g.attributes.position.array, o = []; for (let i = 1; i < p.length; i += 3) o.push(p[i]); return o; };

test('a ground-floor shop wall splits at the band top: below it keeps the full program, above it the plain one', () => {
  const { band, rest } = splitShopBand(wallGeo(0, 20, [1 + 8 * USE.shop, 3, 3.2, 0]));
  assert.ok(Math.max(...ys(band)) <= SHOP_TOP + 1e-6);
  assert.ok(Math.min(...ys(rest)) >= SHOP_TOP - 1e-6);
  assert.ok(Math.abs(area(band) - 4 * SHOP_TOP) < 1e-4);
  assert.ok(Math.abs(area(rest) - 4 * (20 - SHOP_TOP)) < 1e-4);
  assert.deepEqual([...band.attributes.hk.array.slice(0, 4)], [1 + 8 * USE.shop, 3, 3.2, 0].map(Math.fround));
});

test('walls that can never be a shop front (raised base, style 3+, civic use) go whole to the plain program', () => {
  for (const hk of [[1 + 8 * USE.shop, 3, 3.2, 6], [3 + 8 * USE.shop, 3, 3.2, 0], [1 + 8 * USE.civic, 3, 3.2, 0]]) {
    const { band, rest } = splitShopBand(wallGeo(0, 20, hk));
    assert.equal(area(band), 0);
    assert.ok(Math.abs(area(rest) - 80) < 1e-4);
  }
});

test('an arcade wall keeps the full program up to the walkway slab plus a shop storey', () => {
  const top = HK_PRINCES.slab[1] + SHOP_TOP;
  const { band, rest } = splitShopBand(wallGeo(0, 30, [1 + 8 * USE.arcade, 3, 3.2, 0]));
  assert.ok(Math.abs(Math.max(...ys(band)) - top) < 1e-5);
  assert.ok(Math.abs(area(band) + area(rest) - 120) < 1e-4);
});

test('the cut points on a shared diagonal are the same from both triangles (no cracks)', () => {
  const { band } = splitShopBand(wallGeo(0, 20, [1 + 8 * USE.shop, 3, 3.2, 0]));
  const p = band.attributes.position.array, cut = new Set();
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 1] - SHOP_TOP) < 1e-6) cut.add(p[i].toFixed(7) + ',' + p[i + 2].toFixed(7));
  assert.equal(cut.size, 3); // both wall ends and one point on the diagonal
});
