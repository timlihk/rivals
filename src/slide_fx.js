// Slide effects shared by the player, the AI and the remote player's avatar: the surface under the feet,
// dust (sparks on steel) at the feet and the scrape sound (src/audio_move.js). No per-frame allocation.
import * as THREE from 'three';
import { slideScrape } from './audio_move.js';
import { TILE } from './fx_atlas.js';
import { waterAt } from './step_water.js';

const _hit = {}, _p = new THREE.Vector3(), _v = new THREE.Vector3();
const _wOut = { depth: 0, kind: 'none', surfaceY: 0, film: false };
const _wOpts = { water: null, mapKey: '', x: 0, y: 0, z: 0, bedY: 0, wet: 0, rain: 0, snow: 0, shelter: 0, grid: null, surf: '', nwWet: 1 };
const DUST = { sand: new THREE.Color(0.66, 0.58, 0.46), wood: new THREE.Color(0.5, 0.4, 0.3), hard: new THREE.Color(0.6, 0.58, 0.55) };
const SPARK = new THREE.Color(4, 2.4, 0.9);
const WATER_COL = new THREE.Color(0.8, 0.86, 0.92);
const _drop = { pos: _p, vel: _v, life: 0.3, size0: 0.022, size1: 0.008, color: WATER_COL, alpha: 0.72, additive: false, gravity: 9.81, drag: 0.4, tile: TILE.drop, stretch: 0.014, floor: 0 };

// collider surface right under (x, y, z) feet, or water tag when sliding across water
export function surfaceAt(physics, x, y, z, game = null) {
  let tag = '', bedY = y;
  if (physics && physics.raycast(x, y + 0.1, z, 0, -1, 0, 0.7, _hit) && _hit.solid) {
    tag = _hit.solid.surface || '';
    bedY = y + 0.1 - _hit.t;
  }
  const A = game && game.audio;
  if (A && A.world) {
    const W = A.world;
    _wOpts.water = W.water; _wOpts.mapKey = W.mapKey || '';
    _wOpts.x = x; _wOpts.y = y; _wOpts.z = z; _wOpts.bedY = bedY;
    _wOpts.wet = A.wet || 0; _wOpts.rain = W.rain || 0; _wOpts.snow = A.snow || 0;
    _wOpts.shelter = W.sourceIndoor ? W.sourceIndoor(x, y, z) : (W.indoor || 0);
    _wOpts.grid = W.grid; _wOpts.surf = tag; _wOpts.nwWet = W.nwWet ?? 1;
    const w = waterAt(_wOpts, _wOut);
    if (w.kind === 'knee') return 'waterDeep';
    if (w.kind === 'ankle') return 'water';
    if (w.kind === 'film') return 'waterFilm';
  }
  return tag;
}

// one puff at the feet, kicked forward and up; k = 0..1 slide strength
export function slideDust(fx, x, y, z, dx, dz, k, surface) {
  if (!fx || k <= 0.02) return;
  _p.set(x + dx * 0.35 + (Math.random() - 0.5) * 0.3, y + 0.06, z + dz * 0.35 + (Math.random() - 0.5) * 0.3);
  if (surface === 'water' || surface === 'waterDeep' || surface === 'waterFilm') {
    const n = surface === 'waterFilm' ? 2 : surface === 'waterDeep' ? 5 : 3;
    _drop.floor = y;
    for (let i = 0; i < n; i++) {
      _v.set(dx * (1.4 + Math.random() * 1.8) * k + (Math.random() - 0.5) * 1.4, 0.9 + Math.random() * 1.6 * k, dz * (1.4 + Math.random() * 1.8) * k + (Math.random() - 0.5) * 1.4);
      _drop.life = 0.25 + Math.random() * 0.2;
      fx.spawn(_drop);
    }
    return;
  }
  if (surface === 'metal') {
    for (let i = 0; i < 2; i++) {
      _v.set(dx * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2.5, 0.6 + Math.random() * 1.6, dz * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2.5);
      fx.spawn({ pos: _p, vel: _v, life: 0.15 + Math.random() * 0.2, size0: 0.045, size1: 0.01, color: SPARK, additive: true, gravity: 12, map: fx.S.glow });
    }
    return;
  }
  const col = DUST[surface] || DUST.hard;
  _v.set(dx * (1.2 + Math.random()) * k + (Math.random() - 0.5) * 0.6, 0.25 + Math.random() * 0.45, dz * (1.2 + Math.random()) * k + (Math.random() - 0.5) * 0.6);
  fx.spawn({ pos: _p, vel: _v, life: 0.5 + Math.random() * 0.35, size0: 0.14, size1: 0.55 + 0.35 * k, color: col, alpha: (surface === 'sand' ? 0.55 : 0.36) * k, drag: 2.4, map: fx.S.smoke, rotVel: (Math.random() - 0.5) * 2 });
}

// scrape sound for a slide expected to last dur s; returns a handle with stop() (or null)
export function slideSound(audio, surface, dur, dist, pan) {
  return audio ? slideScrape(audio, surface, Math.max(0.25, dur), dist, pan) : null;
}

// keep a sliding body on the ground down stepped ramps and stairs instead of flying off each step: the
// highest floor under the whole footprint within maxDown below the feet pulls the body down onto it
// (binary search with boxFree, ~1 mm). Returns true when it snapped.
export function snapDown(physics, b, maxDown) {
  if (b.onGround || b.vy > 0.5) return false;
  if (physics.boxFree(b.x, b.y - maxDown, b.z, b.r, maxDown)) return false;  // nothing that close below
  let lo = b.y - maxDown, hi = b.y;                                          // free column from hi up to the feet
  for (let i = 0; i < 9; i++) {
    const m = (lo + hi) * 0.5;
    if (physics.boxFree(b.x, m, b.z, b.r, b.y - m)) hi = m; else lo = m;
  }
  if (!physics.boxFree(b.x, hi, b.z, b.r, b.h)) return false;
  b.y = hi; b.vy = 0; b.onGround = true;
  return true;
}
