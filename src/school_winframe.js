// Window construction of the Hillside School rooms, seen from inside (src/school_dress.js daylight): the glazing
// stands SC_WIN.back metres back in the wall, so every band has a plastered reveal (sill, head, two jambs), an
// aluminium frame round it, a mullion at every pane and, in the rooms, a transom under the top lights; a sill
// board runs under it. Drawn only: the wall behind is as solid as it was (colliders, sightlines and the sun test
// are unchanged), the pane's picture is still drawn by the finish program (src/school_fit.js).
import { quadGeo, orient, boxAt } from './school_geo.js';
import { FIT, wallFit } from './school_fit.js';
import { SC_PANE } from './school_windows.js';

// back: how far the glass stands behind the room face; frame: [face width, depth] of the frame members;
// mullion: [width, depth]; transom: below the head (rooms only); board: [thickness, nose into the room].
export const SC_WIN = { back: 0.18, frame: [0.05, 0.06], mullion: [0.045, 0.07], transom: 0.55, board: [0.035, 0.05] };

// One band w of src/school_windows.js scWindows; plaster: the room's wall finish.
export function windowBand(b, P, w, plaster) {
  const { p, q, y0, y1, hall } = w, [nx, nz] = w.n, zs = w.axis === 'z', o = zs ? nz : nx, D = SC_WIN.back;
  const g = w.at + o * D;                                     // the glass plane (o points out of the room)
  const pt = (u, y, t) => (zs ? [u, y, t] : [t, y, u]);       // a point: u along the wall, t across it
  const quad = (mat, c, n) => b.add(mat, quadGeo(orient(c, n), n));
  const along = (s) => (zs ? [s, 0, 0] : [0, 0, s]);
  // the picture, on the glass plane
  wallFit(b, P.fit, FIT.pane, zs ? (p + q) / 2 : w.at, y0, zs ? w.at : (p + q) / 2, q - p, y1 - y0, zs ? [0, -nz] : [-nx, 0], hall ? 1 : 0, -D + 0.004);
  // the reveal: sill, head, jambs
  quad(plaster, [pt(p, y0, w.at), pt(q, y0, w.at), pt(q, y0, g), pt(p, y0, g)], [0, 1, 0]);
  quad(plaster, [pt(p, y1, w.at), pt(q, y1, w.at), pt(q, y1, g), pt(p, y1, g)], [0, -1, 0]);
  quad(plaster, [pt(p, y0, w.at), pt(p, y1, w.at), pt(p, y1, g), pt(p, y0, g)], along(1));
  quad(plaster, [pt(q, y0, w.at), pt(q, y1, w.at), pt(q, y1, g), pt(q, y0, g)], along(-1));
  // a member: a0..a1 along the wall, h0..h1 up it, standing d into the room from the glass
  const bar = (mat, a0, a1, h0, h1, d) => {
    const t0 = Math.min(g, g - o * d), t1 = Math.max(g, g - o * d);
    if (zs) boxAt(b, mat, a0, h0, t0, a1, h1, t1); else boxAt(b, mat, t0, h0, a0, t1, h1, a1);
  };
  const [fw, fd] = SC_WIN.frame, [mw, md] = SC_WIN.mullion, [bt, bn] = SC_WIN.board;
  bar(P.rail, p, q, y0, y0 + fw, fd); bar(P.rail, p, q, y1 - fw, y1, fd);
  bar(P.rail, p, p + fw, y0 + fw, y1 - fw, fd); bar(P.rail, q - fw, q, y0 + fw, y1 - fw, fd);
  for (let k = Math.ceil((p + 0.2) / SC_PANE); k * SC_PANE < q - 0.2; k++) bar(P.rail, k * SC_PANE - mw / 2, k * SC_PANE + mw / 2, y0 + fw, y1 - fw, md);
  if (!hall) bar(P.rail, p + fw, q - fw, y1 - SC_WIN.transom - 0.02, y1 - SC_WIN.transom + 0.02, fd);
  // the sill board: over the reveal and a nose into the room
  const s0 = Math.min(g, w.at - o * bn), s1 = Math.max(g, w.at - o * bn);
  if (zs) boxAt(b, P.kerb, p - 0.03, y0 - bt, s0, q + 0.03, y0 + 0.004, s1); else boxAt(b, P.kerb, s0, y0 - bt, p - 0.03, s1, y0 + 0.004, q + 0.03);
}
