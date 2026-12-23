// Offline footstep render. The game plays the same stepPart buffers and the same
// colourStep weather (src/audio_events.js). This does not import the page.
import { stepPart } from '../src/audio_synth_steps.js';
import { colourStep } from '../src/step_colour.js';
import { STEP_ACTIONS } from '../src/config_steps.js';
import { rng, mix, sec } from '../src/audio_dsp.js';

export const STEP_SR = 24000;

// One contact pair the way a gait plays it, then weather painted on. A dry
// climate (null, or all zeros) is the bank buffer with no colour copy.
export function renderStep({
  surface = 'concrete', action = 'walk', variant = 0, seed = 11,
  climate = null, stair = false, sr = STEP_SR,
} = {}) {
  const A = STEP_ACTIONS[action] || STEP_ACTIONS.walk;
  if (action === 'land') {
    const x = stepPart(sr, rng(seed), surface, 'land', variant);
    return climate ? colourStep(x, sr, climate, surface, stair) : x;
  }
  const gap = sec(sr, (A.gap[0] + A.gap[1]) / 2);
  const h = stepPart(sr, rng(seed), surface, 'heel', variant);
  const t = stepPart(sr, rng(seed + 80), surface, 'toe', variant);
  const x = new Float32Array(Math.max(h.length, t.length + gap));
  mix(x, h, A.heel);
  mix(x, t, A.toe, gap);
  return climate ? colourStep(x, sr, climate, surface, stair) : x;
}
