// The quality preset that decides the size of the non-photo textures (config_render.js TEX_SCALE).
// asset_loading.js applies the preset whenever a map's assets are prepared (boot, map change, and the
// deferred tier after an automatic step-down); owners of resizable textures (the soldier atlas) listen.
// Before the first apply, the level is read from the running game, so modules that build textures at
// import time (soldier_asset.js) already get the boot preset.
import { texScale } from './config_render.js';

let level = null;
const listeners = new Set();

export function textureLevel() {
  return level || globalThis.__game?.qualityLevel || 'high';
}

// Scale of a texture kind under the current preset.
export function texScaleNow(kind) {
  return texScale(kind, textureLevel());
}

// [w, h] scaled, whole texels, at least 1.
export function scaledSize(w, h, scale) {
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}

export function onTextureLevel(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function applyTextureLevel(next) {
  if (!next || next === level) return false;
  level = next;
  for (const fn of listeners) {
    try { fn(level); } catch (e) { console.error('Texture resize failed:', e); }
  }
  return true;
}
