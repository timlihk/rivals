// Deck cargo on the moored ships, desktop tiers only: lashing bridges standing in the gaps between the bays (posts,
// two platform levels and their rails across the beam) and the seams between tiers on the row facing the quay, so
// each bay reads as boxes stacked on boxes rather than one block.
import { CONT } from './props_container.js';
import { shipTiers } from './props_port.js';

const BAY = { first: 22, step: 12.6, endGap: 12, deck: 5.7, rowStep: 2.6, rows: 3 };

export function shipCargoDetail(b, M, x, zc, len, s) {
  const o = { collide: false }, grey = M.paint(0.5, 0.52, 0.5), seam = M.paint(0.05, 0.05, 0.05);
  const beam = 2 * BAY.rows * BAY.rowStep + CONT.W, quayRow = -BAY.rows * s;
  let k = 0;
  for (let bx = x - len / 2 + BAY.first; bx < x + len / 2 - BAY.endGap; bx += BAY.step, k++) {
    const zr = zc + quayRow * BAY.rowStep, face = zr - s * (CONT.W / 2 + 0.012);
    for (let t = 1; t < shipTiers(k, quayRow); t++) b.box(seam, bx, BAY.deck + t * CONT.H - 0.01, face, CONT.L40, 0.05, 0.02, o);
    const gx = bx + BAY.step / 2;
    if (gx >= x + len / 2 - BAY.endGap) continue;
    for (const lvl of [1, 2]) {
      const y = BAY.deck + lvl * CONT.H;
      b.box(grey, gx, y, zc, 0.36, 0.06, beam, o);
      b.box(M.rail, gx, y + 1.0, zc, 0.04, 0.04, beam, o);
    }
    for (let r = -BAY.rows; r <= BAY.rows; r += 2) {
      const top = BAY.deck + 2 * CONT.H + 1.05;
      b.box(M.steel, gx, (BAY.deck + top) / 2, zc + r * BAY.rowStep, 0.14, top - BAY.deck, 0.14, o);
    }
  }
}
