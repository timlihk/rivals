// Ocean Park photo look: the scan registry entry, the families that sample it, and the pennant strings.
import test from 'node:test';
import assert from 'node:assert/strict';

const { REAL_MAPS, realExpect, mapSurfaceKeys, surfaceMean } = await import('../src/real_maps.js');
const { OP_REAL_GROUPS, OP_SURFACES, OP_REAL_FAMILY } = await import('../src/oceanpark_real_config.js');
const { realPackName, parseRealPack } = await import('../src/peak_real_packs.js');
const { buntingSpans, cordPoints } = await import('../src/oceanpark_festive.js');
const { OP_FESTIVE, OP_WOOD } = await import('../src/oceanpark_config.js');
const G = await import('../src/oceanpark_real_glsl.js');

test('scans: Ocean Park is registered with every surface in exactly one pack group', () => {
  assert.equal(REAL_MAPS.oceanpark.dir, 'realoceanpark');
  const grouped = Object.values(OP_REAL_GROUPS).flat();
  assert.deepEqual([...grouped].sort(), Object.keys(OP_SURFACES).sort());
  assert.equal(new Set(grouped).size, grouped.length);
  assert.deepEqual(realExpect('oceanpark'), { surfaces: 4, sky: true, leaves: false });
  for (const key of mapSurfaceKeys('oceanpark')) {
    const m = surfaceMean(key);
    assert.ok(Array.isArray(m) && m.length === 3 && m.every((v) => v > 0 && v < 1), key + ' has a measured mean');
    assert.ok(OP_SURFACES[key].tile > 0.5 && OP_SURFACES[key].rough[0] < OP_SURFACES[key].rough[1], key);
  }
});

test('scans: pack names round-trip and each family samples one registered scan', () => {
  for (const tier of ['full', 'tablet']) for (const group of Object.keys(OP_REAL_GROUPS)) {
    const name = realPackName(tier, group, 'oceanpark');
    assert.equal(name, `real-oceanpark-${tier}-${group}`);
    assert.deepEqual(parseRealPack(name), { map: 'oceanpark', tier, group });
  }
  const used = Object.values(OP_REAL_FAMILY).flat();
  assert.deepEqual([...used].sort(), Object.keys(OP_SURFACES).sort(), 'no scan is downloaded without a family that shows it');
  for (const keys of Object.values(OP_REAL_FAMILY)) assert.equal(keys.length, 1, 'one scan (three samplers) per program');
});

test('scans: every snippet is fenced by its define and its fade', () => {
  for (const [name, key] of [['OP_REAL_GRASS', 'opgrass'], ['OP_REAL_WALL', 'opwall'], ['OP_REAL_BED', 'oppebble'], ['OP_REAL_PAINT', 'oppaint']]) {
    const s = G[name];
    assert.ok(s.includes('#ifdef PK_REAL_' + key) && s.trim().endsWith('#endif'), name);
    assert.ok(s.includes(`pk${key}_on`), name + ' fades in');
  }
});

test('pennants: a lamp is strung to its nearest later neighbour on the same terrace only', () => {
  const lamps = [{ x: 0, y: 15, z: 0 }, { x: 20, y: 15, z: 0 }, { x: 30, y: 15, z: 0 }, { x: 40, y: 18.5, z: 0 }, { x: 3, y: 15, z: 0 }, { x: 400, y: 15, z: 0 }];
  const spans = buntingSpans(lamps);
  const pair = (s) => [lamps.indexOf(s[0]), lamps.indexOf(s[1])];
  assert.deepEqual(spans.map(pair), [[0, 1], [1, 2], [2, 4]]);
  for (const [a, b, len] of spans) {
    assert.ok(len >= OP_FESTIVE.span[0] && len <= OP_FESTIVE.span[1]);
    assert.ok(Math.abs(a.y - b.y) <= OP_FESTIVE.level);
  }
});

test('pennants: the cord hangs from both posts, sags between them and stays above head height', () => {
  const a = { x: 0, y: 15, z: 0 }, b = { x: 30, y: 15, z: 10 }, len = Math.hypot(30, 10), pts = cordPoints(a, b, len);
  assert.deepEqual(pts[0], [0, 15 + OP_FESTIVE.hang, 0]);
  assert.ok(Math.abs(pts[pts.length - 1][0] - 30) < 1e-9 && Math.abs(pts[pts.length - 1][1] - (15 + OP_FESTIVE.hang)) < 1e-9);
  const low = Math.min(...pts.map((p) => p[1]));
  assert.ok(low < 15 + OP_FESTIVE.hang - 0.5, 'it sags');
  assert.ok(low - OP_FESTIVE.flag[1] > 15 + 2.6, 'a pennant never hangs into a player or a bot');
  for (let i = 1; i < pts.length; i++) assert.ok(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]) < OP_FESTIVE.step * 1.3);
});

test('wood: the lean build places fewer crowns and nothing stands inside the play rectangle margin', () => {
  assert.ok(OP_WOOD.leanStep > OP_WOOD.step * 1.3);
  assert.ok(OP_WOOD.clear > 0 && OP_WOOD.near < OP_WOOD.reach && OP_WOOD.size[1] > OP_WOOD.size[0]);
  assert.ok(OP_WOOD.farThin > 0 && OP_WOOD.farThin < 1 && OP_WOOD.nearShare > 0 && OP_WOOD.nearShare <= 1);
});
