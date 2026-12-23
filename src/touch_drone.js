// The spy drone on touch: where the camera looks at launch (src/specials_play_drone.js asks while the drone is
// parked). Touch launches level, so a new player is not left staring at the sky or the floor and having to drag first;
// the keyboard and mouse launch keeps the pilot's pitch exactly.
import { CONTEXT } from './config_context.js';

/** Launch pitch (rad) for the pilot's pitch: unchanged on a keyboard, held within CONTEXT.touchLaunchPitch on touch. */
export function launchPitch(pitch, touch) {
  if (!touch) return pitch;
  const lim = CONTEXT.touchLaunchPitch, p = Number.isFinite(pitch) ? pitch : 0;
  return p > lim ? lim : p < -lim ? -lim : p;
}
