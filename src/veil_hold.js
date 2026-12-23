// The loading veil stays up after a match deploy until the game draws smoothly: the first frames of
// a fresh arena can still pay one-off costs (a program the warm-up missed, a first-use GPU pipeline, a texture
// upload), and the player should see the countdown only once frames come steadily. The veil goes when `need`
// drawn frames in a row came under `maxMs` apart, or `capMs` after it was due to go, whichever is first.
import { VEIL_HOLD } from './config_prep.js';

export function createVeilHold(cfg = VEIL_HOLD, start = 0) {
  let run = 0, done = false;
  return {
    get done() { return done; },
    // one drawn frame: ms since the previous one, and the time now; returns true once the veil may go
    frame(intervalMs, nowMs) {
      if (done) return true;
      run = intervalMs > 0 && intervalMs < cfg.maxMs ? run + 1 : 0;
      if (run >= cfg.need || nowMs - start >= cfg.capMs) done = true;
      return done;
    },
    // the cap alone (no frames drawn: a hidden tab, a lost context)
    due(nowMs) { if (!done && nowMs - start >= cfg.capMs) done = true; return done; },
  };
}
