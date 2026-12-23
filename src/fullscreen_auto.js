// The "auto" full-screen retry (requested 2026-12-13): a touch player can reach a live match without a
// start gesture — a guest whose match the host started, a rejoin / seat recovery, the next round, a return
// from a hidden tab — so the game offers full screen again on the next qualifying gesture inside the match.
// It retries once, and a deliberate exit (leaving full screen while the match is running) stops the retries
// for that match. Pure and DOM-free so the rules are unit tested; src/fullscreen_ui.js owns the state and the
// DOM events, src/fullscreen.js has the browser calls.
import { canFullscreen, isFullscreen, cleanFullscreenMode } from './fullscreen.js';

/** The per-match retry state: `deliberate` the player left full screen mid-match; `retried` the retry ran. */
export const createAutoState = () => ({ deliberate: false, retried: false });

/** A full-screen change while `inMatch`: leaving it is deliberate (stop fighting the player); between matches
 *  (inMatch false) the flags reset, so the next match is a fresh context. */
export function autoStateOnChange(state, active, inMatch) {
  if (!inMatch) return createAutoState();
  if (!active) return { deliberate: true, retried: !!state?.retried };
  return { deliberate: !!state?.deliberate, retried: !!state?.retried };
}

/** Whether the next qualifying gesture in a running match should ask for full screen again (touch + Auto). */
export function shouldAutoRetry(state, { touch, settings, doc, inMatch }) {
  if (!touch) return false;
  if (cleanFullscreenMode(settings && settings.fullscreen) !== 'auto') return false;
  if (!inMatch) return false;
  if (state && (state.deliberate || state.retried)) return false;
  return canFullscreen(doc) && !isFullscreen(doc);
}

/** Record that the automatic retry was made: it must not repeat for this match. */
export const markRetried = (state) => ({ deliberate: !!state?.deliberate, retried: true });
