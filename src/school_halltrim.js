// Trim of the halls' outside walls on the lower deck (src/school_config.js SC_HALL_TRIM), for the high and
// ultra tiers: a plinth course broken at the doors, pilasters at the structural bays, a string course under
// and over the clerestory band, louvre vents high between the pilasters. Drawn only: nothing here collides,
// and every piece is a few centimetres proud of a wall that already stops the player. The tiers below keep
// the bare wall (src/school_tier.js).
import { boxAt } from './school_geo.js';
import { bandOf } from './school_windows.js';
import { SC_HALL, SC_HALL_TRIM } from './school_config.js';

export function buildHallTrim(b, P) {
  const H = SC_HALL, T = SC_HALL_TRIM, [x0, x1, z0, z1] = H.rect, y = H.y0, d = H.doors;
  const [band, head] = bandOf([0, 0, H.y0, H.inner]);   // sill and head of the clerestory, above the deck
  // one piece on a wall: axis 'x' runs along x at z = face, axis 'z' along z at x = face; n = the side it is
  // seen from, e = how far it stands proud; a..c along the wall, y0..y1 above the deck.
  const piece = (mat, axis, face, n, a, c, y0, y1, e) => {
    const f0 = Math.min(face, face + n * e), f1 = Math.max(face, face + n * e);
    if (axis === 'x') boxAt(b, mat, a, y + y0, f0, c, y + y1, f1); else boxAt(b, mat, f0, y + y0, a, f1, y + y1, c);
  };
  // a course from lo to hi, left out between the gaps (the doors).
  const course = (mat, axis, face, n, lo, hi, gaps, y0, y1, e) => {
    let a = lo;
    for (const [g0, g1] of gaps) { piece(mat, axis, face, n, a, g0, y0, y1, e); a = g1; }
    piece(mat, axis, face, n, a, hi, y0, y1, e);
  };
  const [pw, pe] = T.pilaster, [ch, ce] = T.course, [vw, vh, vy] = T.vent, [kh, ke] = T.cap, [kw, khh, kpe] = T.block;
  // flip mirrors the centres along the wall (the east twin's north wall runs the other way round).
  const wall = (axis, face, n, lo, hi, gaps, { piers, vents }, flip = 1) => {
    course(P.hi.hallPlinth, axis, face, n, lo, hi, gaps, 0, T.plinth, 0.04);
    course(P.hi.kerb, axis, face, n, lo, hi, gaps, T.plinth, T.plinth + kh, ke);            // the plinth's cap
    // a block wider than its pilaster, kept inside the wall's length so it never pokes out at a corner
    const block = (u, y0) => piece(P.hi.hallWall, axis, face, n, Math.max(lo, u - kw / 2), Math.min(hi, u + kw / 2), y0, y0 + khh, kpe);
    for (const c of piers) {
      const u = flip * c;
      piece(P.hi.hallWall, axis, face, n, u - pw / 2, u + pw / 2, T.plinth, band - ch, pe);
      block(u, T.plinth);                                                                  // base
      block(u, band - ch - khh);                                                           // capital under the lower course
    }
    for (const v of [band - ch, head]) piece(P.hi.kerb, axis, face, n, lo, hi, v, v + ch, ce);
    for (const c of vents) {
      const u = flip * c;
      piece(P.hi.metalDark, axis, face, n, u - vw / 2 - 0.05, u + vw / 2 + 0.05, vy - 0.05, vy + vh + 0.05, 0.02);
      piece(P.hi.louvre, axis, face, n, u - vw / 2, u + vw / 2, vy, vy + vh, 0.035);
    }
  };
  for (const s of [-1, 1]) {
    const W = T.walls, sorted = (p, q) => [Math.min(p, q), Math.max(p, q)];
    // the west hall stands at x0..x1 and the east twin at -x1..-x0: the inner wall is at -s * x1 and faces the
    // middle of the deck, the outer wall at -s * x0 faces the side of the map.
    wall('z', -s * x1, -s, z0, z1, [d.inside], W.inner);
    wall('z', -s * x0, s, z0, z1, [d.outer], W.outer);
    wall('x', z0, -1, Math.min(s * x0, s * x1), Math.max(s * x0, s * x1), [sorted(s * d.north[0], s * d.north[1])], W.north, s);
  }
}
