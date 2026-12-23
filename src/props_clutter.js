// Streamed vegetation uses the shared wind shader and follows the graphics tier.
import * as THREE from 'three';
import { placeProp, propMaterials } from './assets_props.js';
import { makeSway } from './weather_wind.js';
import { WIND } from './config_world.js';

// weeds and shrubs sway in the wind (src/weather_wind.js): each copy gets aWind = height in the copy, 0..1
function swaying(b, k, fn) {
  const add = b.add;
  b.add = (mat, geo) => {
    geo.computeBoundingBox();
    const y0 = geo.boundingBox.min.y, h = Math.max(1e-3, geo.boundingBox.max.y - y0), pos = geo.attributes.position, w = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) w[i] = (pos.getY(i) - y0) / h;
    geo.setAttribute('aWind', new THREE.BufferAttribute(w, 1));
    return add.call(b, makeSway(mat, k), geo);
  };
  try { fn(); } finally { b.add = add; }
}

const WEEDS = ['weed_a', 'weed_b', 'weed_c', 'weed_d', 'weed_e'];
const CLUTTER_KEYS = [...WEEDS, 'shrub', 'trashbag', 'rock'];
let shown = true;
export function setClutterQuality(name) {
  const on = name !== 'low';
  if (on === shown) return;
  shown = on;
  refreshClutterMaterials();
}
export function refreshClutterMaterials() {
  for (const k of CLUTTER_KEYS) for (const m of propMaterials(k)) {
    m.visible = shown;
    m.userData.noShadow = true;
  }
}
// A prop arriving in a live round gets the same wind attributes as a baked placement.
export function placeStreamedProp(b, key, ...args) {
  const wind = WEEDS.includes(key) ? WIND.sway.weed : key === 'shrub' ? WIND.sway.shrub : null;
  if (!wind) return placeProp(b, key, ...args);
  let added;
  swaying(b, wind, () => { added = placeProp(b, key, ...args); });
  return added;
}
