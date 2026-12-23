// Harbour Pier photo look: the scan registry entry, the families that sample it and the snippets' fences.
import test from 'node:test';
import assert from 'node:assert/strict';

const { REAL_MAPS, realExpect, mapSurfaceKeys, surfaceMean } = await import('../src/real_maps.js');
const { PIER_REAL_GROUPS, PIER_SURFACES, PIER_REAL_FAMILY, PIER_BOX } = await import('../src/pier_real_config.js');
const { realPackName, parseRealPack, realGroupFiles } = await import('../src/peak_real_packs.js');
const G = await import('../src/pier_real_glsl.js');

test('scans: the pier is registered with every surface in exactly one pack group', () => {
  assert.equal(REAL_MAPS.pier.dir, 'realpier');
  const grouped = Object.values(PIER_REAL_GROUPS).flat();
  assert.deepEqual([...grouped].sort(), Object.keys(PIER_SURFACES).sort());
  assert.equal(new Set(grouped).size, grouped.length);
  assert.deepEqual(realExpect('pier'), { surfaces: 6, sky: true, leaves: false });
  for (const key of mapSurfaceKeys('pier')) {
    const m = surfaceMean(key);
    assert.ok(Array.isArray(m) && m.length === 3 && m.every((v) => v > 0 && v < 1), key + ' has a measured mean');
    assert.ok(PIER_SURFACES[key].tile > 0.5 && PIER_SURFACES[key].rough[0] < PIER_SURFACES[key].rough[1], key);
  }
});

test('scans: pack names round-trip, the sky pack keeps its files and every scan has a family', () => {
  for (const tier of ['full', 'tablet']) for (const group of ['sky', ...Object.keys(PIER_REAL_GROUPS)]) {
    const name = realPackName(tier, group, 'pier');
    assert.equal(name, `real-pier-${tier}-${group}`);
    assert.deepEqual(parseRealPack(name), { map: 'pier', tier, group });
  }
  assert.deepEqual(realGroupFiles('full', 'sky', ['sky.ktx2', 'prdeck_col.ktx2'], 'pier'), ['realpier/full/sky.ktx2']);
  assert.deepEqual(realGroupFiles('tablet', 'steel', ['prbox_col.ktx2', 'prdeck_col.ktx2', 'prrust_orh.ktx2'], 'pier'),
    ['realpier/tablet/prbox_col.ktx2', 'realpier/tablet/prrust_orh.ktx2']);
  const used = new Set(Object.values(PIER_REAL_FAMILY).flat());
  assert.deepEqual([...used].sort(), Object.keys(PIER_SURFACES).sort(), 'no scan is downloaded without a family that shows it');
  for (const keys of Object.values(PIER_REAL_FAMILY)) assert.ok(keys.length <= 2, 'at most two scans (six samplers) per program');
});

test('scans: every snippet is fenced by its define and its fade', () => {
  for (const [name, key] of [['PR_DECK', 'prdeck'], ['PR_DECK_POST', 'prdeck'], ['PR_WOOD', 'prwood'], ['PR_WALL', 'prwall'],
    ['PR_WALL_POST', 'prwall'], ['PR_CORR', 'prbox'], ['PR_STACK_PRE', 'prbox'], ['PR_CORR_RUST', 'prrust']]) {
    const s = G[name];
    assert.ok(s.includes('#ifdef PK_REAL_' + key) && s.trim().endsWith('#endif'), name);
  }
  for (const [name, key] of [['PR_DECK', 'prdeck'], ['PR_WOOD', 'prwood'], ['PR_WALL', 'prwall'], ['PR_CORR', 'prbox'], ['PR_STACK_PRE', 'prbox'], ['PR_FUNCS', 'prrust']])
    assert.ok(G[name].includes(`pk${key}_on`), name + ' fades in');
  assert.ok(G.PR_PAINT.includes('#ifdef PK_REAL_prhull') && G.PR_PAINT.includes('#ifdef PK_REAL_prrust'));
  assert.ok(G.PR_STACK_POST.includes('#ifdef PK_REAL_prbox') && G.PR_STACK_POST.includes('#ifdef PK_REAL_prrust'));
});

test('scans: the container scan is laid flute on flute', () => {
  assert.equal(PIER_BOX.flutes, 7);
  assert.ok(G.PR_CORR.includes('pierUV.x/' + PIER_BOX.flutes * PIER_BOX.deckPitch), 'seven scan flutes over seven of the sheet\'s');
  assert.ok(Math.abs(PIER_SURFACES.prbox.tile / PIER_BOX.flutes - 0.277) < 0.002, 'the scan\'s own pitch');
});
