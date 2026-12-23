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
