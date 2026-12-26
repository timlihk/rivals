// Which step surfaces a map can put under a foot or a falling body, read from its colliders.
//
// The sound bank renders a map's footsteps ahead of time for a short fixed list (the ground, concrete,
// metal, wood, water: src/audio.js). Every other surface (the gravel, grass, asphalt and flagstones of a
// village, the tiles of a school) was synthesised in the frame of its first step, 3 to 6 ms a buffer, and
// a body fall on anything but the ground likewise. The surfaces found here are rendered after the fixed
// list, one buffer a frame behind the veil and in the countdown (SoundBank.planLater).
import { materialOf } from './impact_material.js';
import { stepSurface } from './audio_synth_steps.js';

const GRID = 24; // samples per side over a collider whose surface depends on the place (o.footAt: streets, yards)

// solids: the colliders (Physics.solids); map: the map's audio entry ({ ground, stepTags }, MAP_AUDIO)
// -> surface names, the one under the most colliders first
export function mapStepSurfaces(solids, map = {}) {
  const count = new Map();
  const add = (surf, n = 1) => count.set(surf, (count.get(surf) || 0) + n);
  const tags = map.stepTags || null;
  for (const s of solids || []) {
    if (!s) continue;
    const tag = s.surface || '', material = tag ? materialOf(tag, s) : '';
    const t = tag || map.ground, named = (tags && tags[t]) || t;
    add(stepSurface(material, named, s.foot || ''));
    if (typeof s.footAt !== 'function') continue;
    // a street or a yard: asphalt here, setts there. Sample it (weighted up: these are the ground itself)
    const dx = (s.maxX - s.minX) / GRID, dz = (s.maxZ - s.minZ) / GRID;
    if (!(dx > 0 && dz > 0)) continue;
    for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) {
      const foot = s.footAt(s.minX + (i + 0.5) * dx, s.minZ + (j + 0.5) * dz) || '';
      if (foot) add(stepSurface(material, named, foot), 1);
    }
  }
  return [...count.keys()].sort((a, b) => count.get(b) - count.get(a));
}
