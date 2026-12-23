// A tablet turned to portrait during a match shows the full-screen "rotate" notice (src/index.html #rotate). In a
// solo match the game pauses behind it, so the player comes back to the pause card rather than a fight they could
// not see. Online play cannot pause and keeps running. Called on every resize (src/main.js).
export function portraitPause(g, w, h) {
  if (g.touchMode && !g.mp && !g.paused && h > w && g._inMatch()) g.pause();
}
