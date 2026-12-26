// Open park shelters of Headland Park (OSM building=roof footprints: the queue shelter on the swing plaza and
// the two beside the north rides). Each was one thick slab on a ring of legs, and its collision was the whole
// volume under the slab: an open-looking shelter nobody could walk into. Now it is built as a shelter: portal
// frames (two posts and a rafter) every OP_SHELTER.bay metres across the footprint, a spine purlin from frame
// to frame, a thin roof deck with a pale ribbed lining, a painted fascia round the edge with a gutter on its
// longest run, base plates and knee braces (desktop trim). Only the posts and the deck collide.
import { beamGeo, rodGeo } from './geo.js';
import { obb } from './hk_roof.js';
import { OP_SHELTER as S } from './oceanpark_config.js';

// Where the line u = const crosses the polygon, as sorted [v0, v1] spans inside it (frame of obb(pts)).
export function crossSpans(pts, B, u) {
  const vs = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const pu = p[0] * B.ux + p[1] * B.uz, qu = q[0] * B.ux + q[1] * B.uz;
    if ((pu <= u) === (qu <= u)) continue;
    const t = (u - pu) / (qu - pu), x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
    vs.push(x * B.vx + z * B.vz);
  }
  vs.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < vs.length; i += 2) if (vs[i + 1] - vs[i] >= S.minSpan) out.push([vs[i], vs[i + 1]]);
  return out;
}

// The portal frames of a footprint: [{ u, v0, v1 }] with the posts' places { x, z } at each end (one post at
// the middle of a span too short for two).
export function shelterFrames(pts) {
  const B = obb(pts), cu = B.cx * B.ux + B.cz * B.uz, n = Math.max(1, Math.round((2 * B.hu - 2 * S.end) / S.bay));
  const at = (u, v) => ({ x: u * B.ux + v * B.vx, z: u * B.uz + v * B.vz });
  const frames = [];
  for (let k = 0; k <= n; k++) {
    const u = cu - B.hu + S.end + ((2 * B.hu - 2 * S.end) * k) / n;
    for (const [v0, v1] of crossSpans(pts, B, u)) {
      const two = v1 - v0 >= S.twoPosts;
      frames.push({ u, a: at(u, v0), b: at(u, v1), mid: at(u, (v0 + v1) / 2), posts: two ? [at(u, v0 + S.inset), at(u, v1 - S.inset)] : [at(u, (v0 + v1) / 2)] });
    }
  }
  return { B, frames };
}

// o: the builder that draws and collides the structure; D: the desktop trim writer (or null); `ground(x, z)`.
// yTop: top of the roof deck. paint: the fascia's paint. Returns the y of the deck's underside.
export function buildShelter(o, D, P, paint, pts, yTop, ground, collide) {
  const { B, frames } = shelterFrames(pts), yDeck = yTop - S.deck, yRaft = yDeck - S.rafter[1], ry = Math.atan2(-B.vz, B.vx);
  for (const f of frames) {
    const len = Math.hypot(f.b.x - f.a.x, f.b.z - f.a.z);
    o.box(P.galv, f.mid.x, yDeck - S.rafter[1] / 2, f.mid.z, len - 0.1, S.rafter[1], S.rafter[0], { collide: false, ry });
    for (const p of f.posts) {
      const gy = ground(p.x, p.z), y0 = gy - 0.4;
      o.box(P.galv, p.x, (y0 + yRaft) / 2, p.z, S.post, yRaft - y0, S.post, { surface: 'metal', collide });
      if (!D) continue;
      D.box(P.galv, p.x, gy + S.plate[1] / 2, p.z, S.plate[0], S.plate[1], S.plate[0], ry);
      const s = Math.sign((f.mid.x - p.x) * B.vx + (f.mid.z - p.z) * B.vz);
      if (s) D.add(P.galv, rodGeo(p.x, yRaft - S.brace, p.z, p.x + B.vx * s * S.brace, yRaft, p.z + B.vz * s * S.brace, 0.03, 5));
    }
  }
  // the spine: a purlin from each frame to the next one along the footprint
  const byU = [...frames].sort((a, b) => a.u - b.u);
  for (let i = 0; i + 1 < byU.length; i++) {
    const a = byU[i], b = byU[i + 1];
    if (b.u - a.u < 0.5 || Math.hypot(b.mid.x - a.mid.x, b.mid.z - a.mid.z) > S.bay * 1.8) continue;
    o.add(P.galv, beamGeo(a.mid.x, yRaft - S.purlin[1] / 2, a.mid.z, b.mid.x, yRaft - S.purlin[1] / 2, b.mid.z, S.purlin[0], S.purlin[1]));
  }
  // fascia round the edge, a gutter under it on the longest run
  let longest = null;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 0.05) continue;
    const dx = (q[0] - p[0]) / L, dz = (q[1] - p[1]) / L, nx = dz, nz = -dx, er = Math.atan2(-dz, dx);
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    o.box(paint, mx + nx * S.fascia[1] / 2, yTop + 0.03 - S.fascia[0] / 2, mz + nz * S.fascia[1] / 2, L + S.fascia[1], S.fascia[0], S.fascia[1], { collide: false, ry: er });
    if (!longest || L > longest.L) longest = { L, mx, mz, nx, nz, er };
  }
  if (longest && D) {
    const g = longest, out = S.fascia[1] + S.gutter / 2;
    D.box(P.galv, g.mx + g.nx * out, yTop - S.fascia[0] + 0.02, g.mz + g.nz * out, g.L, S.gutter, S.gutter, g.er);
  }
  return yDeck;
}
