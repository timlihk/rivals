// Capture the Flag respawn waves: every death, a player's or a bot's, comes back at the next
// wave boundary of the match clock that is at least the team's respawn time away. The clock is the rules' own
// (ctf_rules st.us): the host steps it and every guest gets it in the snapshots, so all pages see the same waves.
//   waveLeft(elapsed, period)               s to the next boundary (the HUD's "next wave")
//   waveDelay(elapsed, period, minDelay)    s from now to the wave a death at `elapsed` respawns on
//   waveHold(at, elapsed, period, minDelay, pickMax)
//                                           a respawn hold (respawn_hold.js) whose normal and longest waits
//                                           both end on a wave; `at` is the page's own time of the death
import { holdWaveAt } from './hold_wave.js';
import { createRespawnHold } from './respawn_hold.js';

const fin = (v) => (Number.isFinite(v) ? v : 0);

export function waveLeft(elapsed, period) {
  const e = fin(elapsed);
  if (!(period > 0)) return 0;
  return holdWaveAt(e, period, 0) - e || period;
}

export const waveDelay = (elapsed, period, minDelay) => holdWaveAt(fin(elapsed), period, minDelay) - fin(elapsed);

export function waveHold(at, elapsed, period, minDelay, pickMax) {
  const first = waveDelay(elapsed, period, minDelay);
  const last = waveDelay(elapsed, period, Math.max(first, fin(pickMax)));
  return { ...createRespawnHold(at, first, last), maxAt: fin(at) + last };
}
