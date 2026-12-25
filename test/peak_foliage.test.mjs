// The Peak woodland crowns: the tablet and lower tiers keep the light prototype, the desktop tiers add cards
// inside the triangle budget, every leaf corner shades as part of the crown it sits on, and the woodland is
// lit per corner (its fragment shader reads no light).
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

const { PeakWoodland, PEAK_EXTRA_WOODS, ATLAS, WOODLAND_LIGHT, PEAK_LEAF, leafAtlas } = await import('../src/peak_foliage.js');
const { plantWoods } = await import('../src/peak_woods.js');

// triangles of the near prototype on the light tiers, of the near prototype on the desktop tiers, and of the far one
const NEAR_LIGHT = 106, NEAR_RICH = 136, FAR = 36;
const BUDGET = 15000; // added triangles allowed on the high tier
const LIGHT_TIERS = ['low', 'medium', 'tablet'], RICH_TIERS = ['high', 'ultra'];

function flush(level, woodland) {
  globalThis.__game = { qualityLevel: level };
  const group = { meshes: [], add(m) { this.meshes.push(m); } };
  const total = woodland.flush({ group });
  delete globalThis.__game;
  return { total, meshes: group.meshes };
}
// a small stand of trees round the north-west corner: both prototypes, a quarter of them extra
function stand(n = 24) {
  const w = new PeakWoodland();
  for (let i = 0; i < n; i++) w.add(-120 + i * 3, 12, -66 - (i % 3) * 2, 1, i, [0.9, 1, 0.76], i % 4 === 3, i % 3 === 2);
  return w;
}
const tris = (mesh) => mesh.geometry.index.count / 3;
const isFar = (mesh) => tris(mesh) === FAR;

test('peak woodland: tablet and lower keep the light prototype, desktop tiers add cards inside the budget', () => {
  const count = (level) => {
    const { total, meshes } = flush(level, stand());
    assert.equal(total, 24);
    let near = 0, far = 0;
    for (const m of meshes) {
      assert.equal(tris(m), RICH_TIERS.includes(level) ? (isFar(m) ? FAR : NEAR_RICH) : (isFar(m) ? FAR : NEAR_LIGHT));
      if (isFar(m)) far += m.count; else near += m.count;
    }
    assert.ok(near > 0 && far > 0, 'both prototypes are in the stand');
    return { near, far };
  };
  for (const level of LIGHT_TIERS) count(level);
  for (const level of RICH_TIERS) count(level);
  // the whole planted woodland: the desktop tiers' extra cards against the budget
  const planted = new PeakWoodland();
  plantWoods(planted);
  const added = (level) => {
    const { meshes } = flush(level, planted);
    let n = 0;
    for (const m of meshes) if (!isFar(m)) n += (tris(m) - NEAR_LIGHT) * m.count;
    return n;
  };
  assert.equal(added('tablet'), 0, 'the tablet tier adds no triangle');
  assert.ok(added('high') > 0 && added('high') < BUDGET, `high tier adds ${added('high')} triangles`);
  assert.ok(added('ultra') < BUDGET, `ultra tier adds ${added('ultra')} triangles`);
});

test('peak woodland: a tier that leaves the extra trees out only lowers the instance count', () => {
  flush('tablet', stand());
  assert.ok(PEAK_EXTRA_WOODS.length > 0, 'the stand has extra trees');
  for (const [mesh, core, all] of PEAK_EXTRA_WOODS) {
    assert.ok(core > 0 && core < all);
    assert.equal(mesh.count, all);
    assert.equal(mesh.instanceMatrix.count, all);
  }
});

test('peak woodland: every leaf corner shades as part of its crown', () => {
  const { meshes } = flush('tablet', stand());
  const g = meshes.find((m) => !isFar(m)).geometry;
  const p = g.attributes.position.array, n = g.attributes.normal.array, uv = g.attributes.uv.array,
    c = g.attributes.color.array, card = g.attributes.aCard.array;
  const leaf = [], bark = [];
  for (let i = 0; i < card.length / 4; i++) (card[i * 4 + 3] > 0.5 ? leaf : bark).push(i);
  assert.equal(leaf.length, 5 * 7 * 4, 'five lobes of seven cards');
  assert.ok(bark.length >= 4 * 6, 'the trunk is there');
  const centre = [0, 1, 2].map((k) => leaf.reduce((s, i) => s + p[i * 3 + k], 0) / leaf.length);
  let lo = Infinity, hi = -Infinity, sprigs = 0;
  for (const i of leaf) {
    const d = [0, 1, 2].map((k) => p[i * 3 + k] - centre[k]);
    const len = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
    assert.ok(Math.abs(len - 1) < 1e-4, 'unit normal');
    assert.ok(n[i * 3] * d[0] + n[i * 3 + 1] * d[1] + n[i * 3 + 2] * d[2] > 0, 'normal points out of the crown');
    const plane = Math.hypot(card[i * 4], card[i * 4 + 1], card[i * 4 + 2]);
    assert.ok(Math.abs(plane - 1) < 1e-4, 'unit card plane');
    const shade = c[i * 3];
    assert.ok(shade > 0.1 && shade <= 1.15, `shade ${shade}`);
    assert.equal(c[i * 3 + 1], shade);
    lo = Math.min(lo, shade); hi = Math.max(hi, shade);
    const [u0, v0, u1, v1] = ATLAS.edge;
    if (uv[i * 2] >= u0 && uv[i * 2] <= u1 && uv[i * 2 + 1] >= v0 && uv[i * 2 + 1] <= v1) sprigs++;
  }
  assert.ok(hi - lo > 0.4, `the crown has a dark and a light side (${lo.toFixed(2)}..${hi.toFixed(2)})`);
  assert.ok(sprigs >= 8, 'the outside of the crown carries sprig cards');
  for (const i of bark) {
    assert.equal(uv[i * 2], ATLAS.solid[0]);
    assert.equal(uv[i * 2 + 1], ATLAS.solid[1]);
    assert.ok(Math.abs(Math.hypot(n[i * 3], n[i * 3 + 2]) - 1) < 0.02, 'trunk normal points sideways');
  }
});

test('peak woodland: lit per corner, cut out at the leaf edge, one material for every chunk', () => {
  const { meshes } = flush('tablet', stand());
  const mat = meshes[0].material;
  for (const m of meshes) {
    assert.equal(m.material, mat);
    assert.equal(m.castShadow, false);
    assert.equal(m.receiveShadow, true);
    assert.equal(m.frustumCulled, true);
  }
  assert.equal(mat.lights, true);
  assert.equal(mat.fog, true);
  assert.equal(mat.alphaToCoverage, true);
  assert.ok(mat.vertexShader.includes('directionalLights[0]'), 'the sun is read in the vertex shader');
  assert.ok(!mat.fragmentShader.includes('lights_fragment_begin'), 'no per-pixel light loop');
  assert.ok(mat.fragmentShader.includes('PK_EDGE_CUT') && WOODLAND_LIGHT.edge > 0 && WOODLAND_LIGHT.edge < 1);
  assert.ok(Number(mat.defines.PK_WRAP) > 0 && Number(mat.defines.PK_THROUGH) > 0, 'light wraps round and comes through the leaf');
});

test('peak woodland: the leaf atlas has a canvas-free fallback and the close-up leaf keeps little specular', () => {
  const t = leafAtlas();
  assert.equal(t.image.width, ATLAS.size);
  assert.equal(t.image.height, ATLAS.size);
  assert.equal(t.image.data.length, ATLAS.size * ATLAS.size * 4);
  assert.ok(t.image.data[1] > t.image.data[0] && t.image.data[1] > t.image.data[2], 'leaf green');
  assert.ok(PEAK_LEAF.spec > 0 && PEAK_LEAF.spec < 0.25);
  assert.ok(PEAK_LEAF.shade > 1 && PEAK_LEAF.shade < 4);
});

test('peak woods: every tree tint is a leaf green near full strength', () => {
  const tints = [];
  // (the understorey saplings of round 7, scale under 0.75, are tinted for the shade they stand in: test/peak_hill.test.mjs)
  plantWoods({ add: (x, y, z, s, r, t) => { if (s >= 0.75) tints.push(t); } });
  assert.ok(tints.length > 1500);
  for (const [r, g, b] of tints) {
    // a warm tree may lean a little to yellow, never past 4 % over its green
    assert.ok(r <= g * 1.04 && g > b, `tint ${r},${g},${b}`);
    assert.ok(g >= 0.7 && g <= 1.15, `tint ${r},${g},${b}`);
  }
});
