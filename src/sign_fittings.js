// What fixes a road sign to its post and its post to the ground, shared by every map's sign posts: a round
// base flange with four bolt heads, a domed cap on the post, and behind the plate two channel rails each held
// to the post by a band clamp. Everything goes into the post's own material: no new batch, no collider.
import { boxGeo, cylGeo, place } from './geo.js';

// (x, z) the post, y0 its foot, top its head, r its radius; plate: { y, h, w, ry } the sign plate's centre height,
// size and heading (its face looks along +z when ry = 0), or null for a post that carries its plate another way.
export function signFittings(b, mat, x, y0, z, top, r = 0.045, plate = null) {
  b.add(mat, place(cylGeo(r * 2.3, r * 2.4, 0.014, 12), x, y0 + 0.007, z));                       // flange
  for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2; b.add(mat, place(cylGeo(0.011, 0.011, 0.012, 6), x + Math.cos(a) * r * 1.75, y0 + 0.02, z + Math.sin(a) * r * 1.75)); }
  b.add(mat, place(cylGeo(r * 1.25, r * 1.3, 0.05, 10), x, y0 + 0.039, z));                       // sleeve at the foot
  b.add(mat, place(cylGeo(r * 0.45, r * 1.08, 0.022, 10), x, top + 0.011, z));                    // cap
  if (!plate) return;
  const { y, h, w, ry = 0 } = plate, back = -(r + 0.012);
  for (const s of [-1, 1]) {
    const yy = y + s * h * 0.28, cs = Math.cos(ry), sn = Math.sin(ry);
    b.add(mat, place(boxGeo(Math.min(w * 0.8, 0.9), 0.04, 0.022, 0.003), x + sn * back * 0.55, yy, z + cs * back * 0.55, ry)); // channel rail on the plate's back
    b.add(mat, place(cylGeo(r + 0.007, r + 0.007, 0.034, 10), x, yy, z));                         // band clamp round the post
    b.add(mat, place(boxGeo(0.03, 0.034, 0.03, 0.003), x + sn * back, yy, z + cs * back, ry));    // its bolt lug
  }
}
