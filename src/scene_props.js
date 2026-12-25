// Scene pass: small scanned things left about at human scale (CC0 Poly Haven models, assets/props/sc_*.glb and
// three older ones; the pack-only groups `scenekit`, `scenestreet` and `sceneworks` of src/asset_pack_groups.js;
// licences in CREDITS.md). Shared by Central, the Port, the Bridge and Nam Wai.
// Rules every caller keeps: nothing here has a collider, so nothing stands taller than a knee where a player
// can walk through it unless it is against a wall, a kerb edge or a thing that already has a collider; nothing is
// placed on Low and Medium (`sceneLevel() === 0`); the tablet preset gets the pieces of level 1, without shadows.
// A model is drawn only when its pack is there: the single-file page and a failed pack keep the map as it was.
import { placeProp, hasProp, propMaterials } from './assets_props.js';
import { PROP_GROUPS } from './asset_pack_groups.js';
import { RENDER } from './config_render.js';

export const SCENE_PROP = Object.freeze({
  box: { w: 0.39, h: 0.34, d: 0.52 },        // cardboard_box as modelled (m)
  crate: { h: 0.25 },                          // sc_crate_b, stacking height
  truckBed: 0.19,                              // sc_handtruck: height of its toe plate
  jitter: 0.5,                                 // radians of random turn inside a stack
  villageCell: 32,                             // m, the square Nam Wai's village things merge by (one material, see VILLAGE_KEYS)
});

// Every pass of a frame draws these again (measured on the Port, High: about 125,000 triangles of models took the
// frame from 1.12 to 1.99 million). So none of the scanned scene models is drawn into a planar mirror, and the small
// ones cast no shadow of their own; the ambient shade grounds them.
const NO_SHADOW = new Set(['sc_crate_b', 'sc_jerry', 'sc_rim', 'sc_propane', 'sc_lpg', 'sc_wateringcan', 'sc_ibc', 'sc_toolchest']);
// Nam Wai's village things (src/namwai_village.js): nodes of one file with one material (src/assets_props.js). None
// casts a shadow and all of them merge by a larger square, so the whole village adds a handful of draw calls.
export const VILLAGE_KEYS = Object.freeze(['sc_bike', 'sc_aircon', 'sc_aircon_old', 'sc_cement', 'sc_bucket', 'sc_broom', 'sc_tyre', 'sc_box', 'sc_vcrate',
  'sc_vpcrate', 'sc_vjerry', 'sc_vlpg', 'sc_vchest']);
const VILLAGE_SET = new Set(VILLAGE_KEYS);
const SCENE_KEYS = ['scenekit', 'scenestreet', 'sceneworks'].flatMap((g) => PROP_GROUPS[g]).filter((k) => k.startsWith('sc_')).concat(VILLAGE_KEYS);
// Merged over the whole map (one mesh a material), every one of those triangles was drawn in every pass from
// everywhere: the Port's clutter cost 2 to 4 ms on High. Merged by square of RENDER.scene.cell m instead, a pile is
// its own small mesh: out of view it is culled, far away it is not drawn (src/render_propcull.js), and the sun's
// shadow pass takes only the piles in its box. ?scenecell=0 keeps the whole-map meshes for a measurement.
const CELLS = !/[?&]scenecell=0(&|$)/.test(globalThis.location?.search || '');
function flag(key) {
  if (!key.startsWith('sc_')) return;
  const lite = sceneLevel() < 2; // the tablet: no shadow pass for any of it
  for (const m of propMaterials(key)) {
    m.userData.noMirror = true;
    m.userData.noShadow = lite || NO_SHADOW.has(key) || VILLAGE_SET.has(key);
    m.userData.sceneProp = true;
    if (CELLS) m.userData.cell = VILLAGE_SET.has(key) ? SCENE_PROP.villageCell : RENDER.scene.cell;
  }
}
// Called when a prop file has loaded (src/asset_loading.js), before its late placements are built: a model that
// arrives after the map was built gets the same flags as one placed at build time.
export function flagSceneProps() { for (const key of SCENE_KEYS) flag(key); }

const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// 0: nothing (Low, Medium); 1: the tablet preset, every piece whose row does not ask for level 2, none casting a
// shadow; 2: everything (High, Ultra). Medium was level 1 at first; it is 0 because every pass of the frame draws
// the models again (see NO_SHADOW above): on the Port, High, they add about 80 draw calls.
export function sceneLevel(q = globalThis.__game?.qualityLevel) {
  return q === 'high' || q === 'ultra' ? 2 : q === 'tablet' ? 1 : 0;
}
export const sceneHas = (key) => hasProp(key);

// One model with its base centre at (x, y, z). o: { s, ry, fit, pre } of placeProp; o.level: least sceneLevel.
export function sceneProp(b, key, x, y, z, o = {}) {
  if (sceneLevel() < (o.level || 1) || !hasProp(key)) return false;
  flag(key);
  return placeProp(b, key, x, y, z, o) === true;
}

// A local frame at (x, z) turned by ry: at(dx, dz) -> world [x, z]. dx runs along the frame's own x axis.
export function frameAt(x, z, ry) {
  const c = Math.cos(ry), s = Math.sin(ry);
  return (dx, dz) => [x + dx * c + dz * s, z - dx * s + dz * c];
}

// A pile of n cardboard boxes at (x, z): rows of `wide` side by side, stacked, each a little out of square.
export function boxStack(b, x, y, z, ry, n, seed = 1, wide = 2) {
  const B = SCENE_PROP.box, at = frameAt(x, z, ry);
  for (let i = 0; i < n; i++) {
    const col = i % wide, row = Math.floor(i / wide), k = 0.86 + 0.3 * hash(seed, i);
    const [px, pz] = at((col - (wide - 1) / 2) * (B.d + 0.04), (hash(seed, i + 9) - 0.5) * 0.08);
    sceneProp(b, 'cardboard_box', px, y + row * B.h * 0.98, pz, { s: row ? k * 0.94 : 1, ry: ry + (hash(seed, i + 3) - 0.5) * SCENE_PROP.jitter + (hash(seed, i + 5) < 0.3 ? Math.PI / 2 : 0) });
  }
}

// Plastic delivery crates stacked n high at (x, z).
export function crateStack(b, x, y, z, ry, n, seed = 1) {
  for (let i = 0; i < n; i++) sceneProp(b, 'sc_crate_b', x, y + i * SCENE_PROP.crate.h * 0.92, z, { ry: ry + (hash(seed, i) - 0.5) * 0.24 });
}

// A hand truck standing at (x, z), its back towards ry, with `load` boxes on its plate.
export function handTruck(b, x, y, z, ry, load = 2, seed = 1) {
  if (!sceneProp(b, 'sc_handtruck', x, y, z, { ry })) return;
  const B = SCENE_PROP.box, at = frameAt(x, z, ry), [px, pz] = at(0, 0.12);
  for (let i = 0; i < load; i++) sceneProp(b, 'cardboard_box', px, y + SCENE_PROP.truckBed + i * B.h, pz, { ry: ry + (hash(seed, i) - 0.5) * 0.2, s: 0.95 });
}

// Rubbish bags put out together: n of them around (x, z).
export function bagPile(b, x, y, z, n, seed = 1) {
  for (let i = 0; i < n; i++) {
    const a = hash(seed, i) * 6.283, r = i ? 0.28 + 0.18 * hash(seed, i + 4) : 0;
    sceneProp(b, 'trashbag', x + Math.cos(a) * r, y, z + Math.sin(a) * r, { s: 0.8 + 0.35 * hash(seed, i + 7), ry: a * 2 });
  }
}

// A list of [key, x, z, ry, s, y, level] rows, for a map's own table of single things.
export function sceneList(b, rows, yOf = () => 0) {
  for (const [key, x, z, ry = 0, s = 1, y = null, level = 1] of rows) sceneProp(b, key, x, y ?? yOf(x, z), z, { ry, s, level });
}
