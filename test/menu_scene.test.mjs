// The menu scene's pure parts (src/menu_scene_light.js): the backdrop still's cover crop and the soldier's light rig.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MENU_SCENE, coverCrop, menuLight } from '../src/menu_scene_light.js';
import { MENU_STILLS } from '../src/menu_stills.js';

// the map ids, read from the source so this test needs no renderer
const MAP_ORDER = JSON.parse(fs.readFileSync(new URL('../src/maps.js', import.meta.url), 'utf8').match(/export const MAP_ORDER = (\[[^\]]+\])/)[1].replace(/'/g, '"'));

const near = (a, b, e = 1e-9) => Math.abs(a - b) < e;

test('cover crop fills the view without stretching the still', () => {
  assert.deepEqual(coverCrop(16 / 9), { repeat: [1, 1], offset: [0, 0] });
  const narrow = coverCrop(4 / 3);                       // an iPad: the sides are cut, the height is kept
  assert.ok(near(narrow.repeat[0], 0.75) && narrow.repeat[1] === 1);
  assert.ok(near(narrow.offset[0], 0.125) && narrow.offset[1] === 0);
  const wide = coverCrop(21 / 9);                        // an ultrawide: top and bottom are cut
  assert.ok(wide.repeat[0] === 1 && near(wide.repeat[1], 16 / 21));
  assert.ok(near(wide.offset[1], (1 - 16 / 21) / 2));
  for (const bad of [0, -1, NaN, undefined]) assert.deepEqual(coverCrop(bad), { repeat: [1, 1], offset: [0, 0] });
});

test('the light rig is a unit direction above the horizon with hues scaled to their brightest channel', () => {
  const l = menuLight('x', { x: { sun: [-0.6, 0.05, -0.75], key: [1, 0.7, 0.4], sky: [0.2, 0.3, 0.4], ground: [0, 0, 0], lit: true } });
  assert.ok(near(Math.hypot(...l.dir), 1, 1e-6));
  assert.ok(l.dir[1] >= MENU_SCENE.minSunY / Math.hypot(0.6, MENU_SCENE.minSunY, 0.75) - 1e-6, 'a low sun is lifted');
  assert.deepEqual(l.key, [1, 0.7, 0.4]);
  assert.ok(near(Math.max(...l.sky), 1));
  assert.deepEqual(l.ground, MENU_SCENE.fallback.ground, 'a still without a recorded bounce takes the studio one');
  assert.equal(l.keyK, MENU_SCENE.keyLit);
  assert.equal(l.shadow, MENU_SCENE.shadowLit);
});

test('a still whose foreground is in shade gets a weak key, more sky and no cast shadow', () => {
  const l = menuLight('x', { x: { sun: [0, 1, 0], key: [1, 1, 1], sky: [1, 1, 1], ground: [1, 1, 1], lit: false } });
  assert.equal(l.lit, false);
  assert.equal(l.keyK, MENU_SCENE.keyShade);
  assert.equal(l.hemiK, MENU_SCENE.hemiShade);
  assert.equal(l.shadow, 0);
  assert.equal(l.blob, MENU_SCENE.blob, 'the contact shade stays');
});

test('a map without a still light falls back to the studio rig', () => {
  const l = menuLight('nowhere', {});
  assert.equal(l.lit, true);
  assert.ok(near(Math.hypot(...l.dir), 1, 1e-6));
});

test('every map has a menu still on disk and every recorded light is well formed', () => {
  for (const map of MAP_ORDER) assert.ok(fs.existsSync(new URL(`../assets/menu/map_${map}.webp`, import.meta.url)), `assets/menu/map_${map}.webp`);
  for (const [map, l] of Object.entries(MENU_STILLS)) {
    assert.ok(MAP_ORDER.includes(map), map);
    assert.equal(l.sun.length, 3, map);
    assert.ok(near(Math.hypot(...l.sun), 1, 0.01), map + ' sun is a unit vector');
    assert.equal(typeof l.lit, 'boolean', map);
  }
});
