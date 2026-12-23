// The soldier's IK solves both arms, wrists and all fingers after locomotion.
// Avoid evaluating quaternion tracks whose results are overwritten before draw.
// Keep the clavicles: their animation moves the shoulders used by the IK solver.
import { AnimationClip } from 'three';
import { BONES } from './soldier_config.js';

const clipsBySource = new WeakMap();
const replaced = new Set();
for (const side of [BONES.l, BONES.r]) {
  for (const name of [side.upper, side.fore, side.hand, ...side.thumb, ...side.fingers.flat()])
    replaced.add(name + '.quaternion');
}

export function botGaitClips(clips) {
  let filtered = clipsBySource.get(clips);
  if (!filtered) {
    filtered = clips.map(c => new AnimationClip(c.name, c.duration,
      c.tracks.filter(track => !replaced.has(track.name)), c.blendMode));
    clipsBySource.set(clips, filtered);
  }
  return filtered;
}
