// Which smooth-play frames the player saw. A row [t, dt, renderMs, phase, ..., veil] holds the
// interval that ended at that frame; veil (index 8) is 1 while the loading overlay was still shown at that frame.
// The overlay is hidden inside a frame's task, so a frame counts as seen only when the overlay was already gone at
// the frame before it. Rows from older traces (no veil field) keep the old rule: the first frame after the deploy
// and the interval after it belong to the deploy.
export const VEIL = 8;

// index of the first seen frame after the deploy (-1 if none)
export function firstSeen(f) {
  if (f.some((x) => x.length > VEIL)) return f.findIndex((x, i) => i && x[3] !== 0 && f[i - 1][VEIL] === 0);
  const first = f.findIndex((x, i) => i && f[i - 1][3] === 0 && x[3] !== 0);
  return first >= 0 ? first + 2 : -1;
}

// the rows' phases with every frame before the first seen one counted as deploy (0)
export function seenPhases(f) {
  const s = firstSeen(f);
  return f.map((x, i) => (s < 0 || i < s ? 0 : x[3]));
}
