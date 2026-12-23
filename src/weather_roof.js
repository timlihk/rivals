// What the rain is falling on above the player: a metal roof (container, shed, tin awning) rings instead of
// hissing. A few times a second (WX_CHANGE.roofHz) it reads the rain-cover height above the eye and asks the
// physics for the surface on top of it (one short downward ray from just above that roof). Returns 0..1, how
// much of the rain heard is on metal; eased so walking under an awning does not click the sound on.
import { heightAt } from './weather_cover.js';
import { groundAt } from './audio_util.js';
import { WX_CHANGE } from './config_weather_change.js';

const ABOVE = 0.3; // m over the roof top the probe ray starts

export class RoofProbe {
  constructor() { this.wait = 0; this.target = 0; this.v = 0; }

  update(dt, grid, physics, eye, shelter) {
    const step = dt > 0 && dt < 1 ? dt : 0;
    this.wait -= step;
    if (this.wait <= 0) {
      this.wait = 1 / WX_CHANGE.roofHz;
      this.target = shelter > 0.2 ? roofMetal(grid, physics, eye) : 0;
    }
    this.v += (this.target - this.v) * Math.min(1, step * 4);
    return this.v * shelter;
  }
}

export function roofMetal(grid, physics, eye) {
  if (!grid || !physics || !eye) return 0;
  const h = heightAt(grid, eye.x, eye.z);
  if (!(h > eye.y)) return 0;
  return groundAt(physics, eye.x, h + ABOVE - 0.1, eye.z).material === 'metal' ? 1 : 0;
}
