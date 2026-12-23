// Detects whether a walked ground point is under visible water and classifies its depth
// without per-frame allocations:
//   'none'  : dry ground
//   'film'  : thin film or standing rain puddle (< 5 cm)
//   'ankle' : shallow water (5 cm .. < 22 cm)
//   'knee'  : deeper wading water (>= 22 cm)
import { heightAt as coverHeightAt } from './weather_cover.js';
import { wetFieldLevel, pn } from './pier_wetmap.js';
import { hkWetPoint } from './hk_wet_field.js';
import { levelAt as townLevelAt, TOWN_WET } from './town_wet.js';
import { NW_FIELD, NW_SITE } from './namwai_site.js';
import { parkPuddle } from './oceanpark_noise.js';
import { puddleAt } from './step_climate.js';

export const WATER_DEPTH = Object.freeze({ filmMax: 0.05, ankleMax: 0.22 });

const _out = { depth: 0, kind: 'none', surfaceY: 0, film: false };
const _hk = { level: 0.5, tyre: 0, grain: 0.5 };

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

export function waterDepthClass(depth) {
  if (!(depth > 0)) return 'none';
  if (depth < WATER_DEPTH.filmMax) return 'film';
  if (depth < WATER_DEPTH.ankleMax) return 'ankle';
  return 'knee';
}

function setResult(out, depth, kind, surfaceY, film) {
  out.depth = depth;
  out.kind = kind;
  out.surfaceY = surfaceY;
  out.film = film;
  return out;
}

// Signed distance to Pier's two mirrored huts (matching src/pier_apron.js)
function pierInHut(x, z) {
  const fx = x < 0 ? x : -x, fz = x < 0 ? z : -z;
  const d1 = Math.max(Math.abs(fx + 24.5) - 1.7, Math.abs(fz + 16.5) - 1.4);
  const d2 = Math.max(Math.abs(fx + 22.0) - 1.3, Math.abs(fz - 17.0) - 1.5);
  return Math.min(d1, d2) < 0.05;
}

function schoolPuddle(x, z, wet) {
  const tex = NW_FIELD.nwField.value;
  if (!tex || !tex.image || !tex.image.data || tex.image.width < 2) return false;
  const { width: w, height: h, data } = tex.image;
  const xf = NW_SITE.nwSiteXf.value;
  const i = Math.max(0, Math.min(w - 1, Math.floor((x - xf.x) * xf.z * w)));
  const j = Math.max(0, Math.min(h - 1, Math.floor((z - xf.y) * xf.w * h)));
  const o = (j * w + i) * 4;
  const r = data[o] / 255, b = data[o + 2] / 255, cov = data[o + 3] / 255;
  if (1 - cov * 0.94 <= 0.5) return false;
  return r + 0.14 * (b - 0.5) + 0.24 * wet > 0.72;
}

function hkStreetPuddle(x, z, wet, rain) {
  hkWetPoint(x, z, _hk);
  const f = _hk.level - 0.51 - 0.032 * rain + 0.045 * _hk.tyre + 0.018 * (_hk.grain - 0.5);
  if (f < 0) return true;
  if (z >= 27.6 && z <= 38.6) {
    const rz = Math.min(Math.abs(Math.abs(z - 31.9) - 0.53), Math.abs(Math.abs(z - 34.3) - 0.53));
    if (rz >= 0.04 && rz <= 0.085) return true;
  }
  return false;
}

export function waterAt(opts, out = _out) {
  if (!opts) return setResult(out, 0, 'none', 0, false);
  const {
    water = null, mapKey = '', x = 0, y = 0, z = 0,
    bedY = y, wet = 0, rain = 0, snow = 0, shelter = 0, grid = null, surf = '', nwWet = 1,
  } = opts;
  const refY = Number.isFinite(bedY) ? bedY : y;

  // 1. Real 3D water geometry & Nam Wai puddle films via Water raycast
  if (water) {
    const hit = water.cast(x, y + 1.2, z, 0, -1, 0, 1.44);
    if (hit && hit.surface) {
      const wy = (y + 1.2) - hit.start;
      if (!hit.film) {
        // Walking above the water on a bridge/deck/rim stays dry
        if (refY <= wy + 0.015 && y - wy <= 0.24) {
          // HK Central Statue Square tents lay ply staging over the pool (hk_surface.js)
          const tentStaging = mapKey === 'hkcentral' && grid && (coverHeightAt(grid, x, z) - wy > 0.8);
          if (!tentStaging) {
            const d = Number.isFinite(hit.depth) ? hit.depth : Math.max(0, wy - refY);
            if (d > 0) return setResult(out, d, waterDepthClass(d), wy, false);
          }
        }
      } else {
        const wetActive = (mapKey === 'namwai' && nwWet > 0.05) || wet > 0.05;
        if (wetActive && snow < 0.25 && shelter < 0.5 && Math.abs(wy - refY) <= 0.24 && Math.abs(wy - y) <= 0.24) {
          const d = Number.isFinite(hit.depth) ? hit.depth : 0.005;
          return setResult(out, d, 'film', wy, true);
        }
      }
    }
  }

  // 2. Map-specific ground-shader standing puddles (outside shelter, not frozen in snow)
  if (snow < 0.25 && shelter < 0.5) {
    if (mapKey === 'pier') {
      if (y <= 0.15 && !pierInHut(x, z)) {
        const sand = pn(x * 23, z * 23);
        const field = wetFieldLevel(x, z) + 0.045 * pn(x * 1.9 + 9, z * 1.9 + 9) + 0.012 * (sand - 0.5) - 0.47 + 0.124 - 0.024 * wet;
        if (field < 0) return setResult(out, 0.008, 'film', refY, true);
      }
      return setResult(out, 0, 'none', refY, false);
    }
    if (mapKey === 'hkcentral') {
      if (wet >= 0.05 && y <= 0.25 && hkStreetPuddle(x, z, wet, rain)) {
        return setResult(out, 0.008, 'film', refY, true);
      }
      return setResult(out, 0, 'none', refY, false);
    }
    if (mapKey === 'town') {
      if (wet > 0.05 && y <= 0.15) {
        const tRain = wet * (1 - shelter);
        const line = TOWN_WET.rainLine * (Math.min(1, tRain * 1.2) + 0.06 * smooth(0.85, 1, tRain));
        if (townLevelAt(x, z) < line) return setResult(out, 0.008, 'film', refY, true);
      }
      return setResult(out, 0, 'none', refY, false);
    }
    if (mapKey === 'school') {
      if ((surf === 'concrete' || surf === 'asphalt' || surf === '') && schoolPuddle(x, z, wet)) {
        return setResult(out, 0.008, 'film', refY, true);
      }
      return setResult(out, 0, 'none', refY, false);
    }
    if (mapKey === 'oceanpark') {
      if (surf !== 'wood' && surf !== 'metal' && parkPuddle(x, z)) {
        return setResult(out, 0.008, 'film', refY, true);
      }
      return setResult(out, 0, 'none', refY, false);
    }
    if (mapKey !== 'namwai' && wet > 0.05 && puddleAt(x, z) >= 0.5) {
      return setResult(out, 0.008, 'film', refY, true);
    }
  }

  return setResult(out, 0, 'none', refY, false);
}
