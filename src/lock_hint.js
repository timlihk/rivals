// The browser refused pointer lock (Chrome does after a long asynchronous load: no user gesture is left). A
// desktop player in a match then cannot aim or fire and saw nothing: show the click-to-capture hint, the one
// the respawn picker already uses (mode_tdm_life.js _tdmPickRelock). main.js _onLock hides it once locked.
export function showLockHint(g, doc = globalThis.document) {
  const inp = g.input;
  if (!inp || inp.touch || inp.locked || g.noLock || g.paused || !g._inMatch?.()) return false;
  const hint = doc?.getElementById?.('resumehint');
  if (!hint) return false;
  hint.classList.remove('hidden');
  return true;
}

// Esc with the mouse NOT captured. With it captured the browser takes Esc, frees the mouse and the game pauses
// (main.js _onLock). Without it (the hint above is up, a match the host started, ?nolock) the browser has
// nothing to do, the page gets the key and nothing paused: the one key every player tries did nothing. So the
// page pauses on it. Not while the respawn screen is up with the mouse it freed (src/respawn_keys.js handles Esc there),
// not on touch, not for a key another handler already took (the help overlay, a key being rebound).
export function escPauses(g, e) {
  if (!e || e.code !== 'Escape' || e.repeat || e.defaultPrevented) return false;
  const inp = g && g.input;
  if (!inp || inp.touch || inp.locked) return false;
  if (inp.quietUnlock && g.hudTeam?.respawnView?.visible) return false; // the respawn screen's own Esc
  return !g.paused && !g.deploying && !!g._inMatch?.();
}
