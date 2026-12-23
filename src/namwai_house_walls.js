// Nam Wai houses: where the windows go, and walls built round their openings so each window sits in a
// real reveal. Decoration only; the colliders come from the footprints and are not touched here.
import { nwHash as hashOf } from './namwai_geo.js';

// Map of wall frame -> [{ u, y, st, wid, ground, hasHood }]: the same bays, blanks and ids as before.
export function planWindows({ frames, front, open, storeys, floors, roofTop, look, seed, groundOf }) {
  const wins = new Map();
  for (const F of frames) {
    const isFront = F === front, isOpen = open.includes(F), gEdge = groundOf(F), list = [];
    wins.set(F, list);
    // a house on the hillside at the edge of the village shows whole storeys of wall below its floor on the downhill
    // side (they stood as a blank tower): those get windows too, as storeys -1, -2 ...
    const sh = look.storeyH || 3.1, below = isOpen ? 0 : Math.min(4, Math.max(0, Math.floor((floors[0] - gEdge) / sh)));
    for (let k = -below; k < storeys; k++) {
      if (k === 0 && isOpen) continue;
      const y0 = k < 0 ? floors[0] + k * sh : k === 0 ? Math.max(floors[0], gEdge) : floors[k], y1 = k < 0 ? y0 + sh : k + 1 < storeys ? floors[k + 1] : roofTop;
      if (y1 - y0 < 1.7) continue;
      const st = look.window, room = F.len - 1.0;
      if (room < st.w) continue;
      const n = Math.max(1, Math.min(4, Math.floor(room / (st.w + 0.9)))), pitchW = room / n;
      let blank = n > 1 && hashOf(seed, F.i * 7 + k * 3) < 0.3;  // at most one blank bay per storey
      const hasHood = hashOf(seed, F.i * 11 + 5) < 0.65;
      for (let i = 0; i < n; i++) {
        if (k === 0 && isFront) continue;              // the gate takes the door side's ground storey
        if (blank && hashOf(seed, F.i * 7 + k * 3 + 1 + i) < 0.5) { blank = false; continue; }
        const wid = Math.floor(hashOf(seed, F.i * 97 + k * 29 + i * 13) * 900) + 1;
        list.push({ u: 0.5 + pitchW * (i + 0.5), y: y0 + st.sill, st, wid: Math.abs(wid), ground: k === 0, hasHood });
      }
    }
  }
  return wins;
}

// Wall of an edge from y0 to y1 with rectangular openings [u0, u1, ya, yb] left out of it.
export function wallRound(fbox, g, F, y0, y1, holes) {
  if (!holes.length) { fbox(g, F, 0, F.len, 0, 0, y0, y1, 'o'); return; }
  const us = [...new Set([0, F.len, ...holes.flatMap((h) => [h[0], h[1]])])].sort((a, b) => a - b);
  for (let i = 1; i < us.length; i++) {
    const ua = us[i - 1], ub = us[i];
    let y = y0;
    for (const h of holes.filter((q) => q[0] <= ua + 1e-6 && q[1] >= ub - 1e-6).sort((a, b) => a[2] - b[2])) {
      if (h[2] > y) fbox(g, F, ua, ub, 0, 0, y, h[2], 'o');
      y = Math.max(y, h[3]);
    }
    if (y1 > y) fbox(g, F, ua, ub, 0, 0, y, y1, 'o');
  }
}
// The same between ya and yb only: openings are cut down to that range, those outside it are left out.
export function wallRange(fbox, g, F, ya, yb, holes) {
  wallRound(fbox, g, F, ya, yb, holes.filter((h) => h[3] > ya && h[2] < yb).map((h) => [h[0], h[1], Math.max(h[2], ya), Math.min(h[3], yb)]));
}
