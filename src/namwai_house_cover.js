// Colliders of the Nam Wai houses: the boxes that cover a footprint, the parapets and steps of a roof house.
// Gameplay geometry: pinned by test/colliders_pinned.test.mjs. Nothing drawn is made here.
import { HOUSE } from './namwai_house_tune.js';
import { rectCover, extent, pointInPoly, distToPolyline, distToPolygon } from './namwai_geo.js';
import { P, aabbOfFrame } from './namwai_frames.js';

// ------------------------------------------------------------------ collider cover
// rectCover() counts a raster cell only when its centre lies inside the footprint, so its boxes stop up
// to three quarters of a metre short of the walls and a player could push the camera into a house. Every
// box is grown out to the footprint outline: far enough that no wall is left more than HOUSE.under
// outside the cover (the player's radius less the near plane), never further past the outline than
// HOUSE.over (an invisible wall), and not at all past a lane or a roof stair. Where a side cannot do
// both, because the outline runs at a slant along it, it takes the middle; the few boxes that can be
// spared are cut in two where that error is worst.

// distance along (dx, dz) from (x, z) to the first crossing of the outline
function rayHit(pts, x, z, dx, dz) {
  let best = Infinity;
  for (let i = 0, n = pts.length; i < n; i++) {
    const a = pts[i], c = pts[(i + 1) % n], ex = c[0] - a[0], ez = c[1] - a[1], den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((a[0] - x) * ez - (a[1] - z) * ex) / den, u = ((a[0] - x) * dz - (a[1] - z) * dx) / den;
    if (t > 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
  }
  return best;
}
// signed distance from a point on a box side to the outline: positive when the outline lies outward of
// it (the box stops short of the wall), negative when the box reaches past it. From inside the footprint
// that is the distance along the side's normal to the first crossing of the outline; from outside it is
// the distance to the nearest wall, because a ray from there can run past the corner it stands beside.
function sideGap(pts, x, z, dx, dz) {
  const d = pointInPoly(pts, x, z) ? rayHit(pts, x, z, dx, dz) : -distToPolygon(pts, x, z);
  return Math.max(-HOUSE.reach, Math.min(HOUSE.reach, d));
}
// the four sides of a box [x0, z0, x1, z1]: i the coordinate the side sets, at(t) a point just inside it,
// dir its outward normal, sign the way a growth moves it, along 1 when the side runs along z
const sidesOf = ([x0, z0, x1, z1]) => [
  { i: 0, sign: -1, along: 1, len: z1 - z0, dir: [-1, 0], at: (t) => [x0 + 0.02, z0 + t * (z1 - z0)] },
  { i: 2, sign: 1, along: 1, len: z1 - z0, dir: [1, 0], at: (t) => [x1 - 0.02, z0 + t * (z1 - z0)] },
  { i: 1, sign: -1, along: 0, len: x1 - x0, dir: [0, -1], at: (t) => [x0 + t * (x1 - x0), z0 + 0.02] },
  { i: 3, sign: 1, along: 0, len: x1 - x0, dir: [0, 1], at: (t) => [x0 + t * (x1 - x0), z1 - 0.02] },
];
// samples along a side: every half metre, and the footprint's own corners where they project onto it
function sideSamples(r, s, pts) {
  const n = Math.max(1, Math.round(s.len / 0.5)), out = [];
  for (let k = 0; k <= n; k++) out.push(s.at(k / n));
  for (const p of pts) { const t = s.along ? (p[1] - r[1]) / (r[3] - r[1]) : (p[0] - r[0]) / (r[2] - r[0]); if (t >= 0 && t <= 1) out.push(s.at(t)); }
  return out;
}
// keep-out regions: a lane ({ pts, width }) or a roof stair ({ F, u0, u1, v0, v1 } in the frame of the wall
// it climbs, with the patch of ground in front of its foot); box is the region's axis-aligned extent
// g.box is the region's axis-aligned extent, so most points are turned away before the exact test
const inGuard = (g, x, z) => {
  if (x <= g.box[0] || x >= g.box[2] || z <= g.box[1] || z >= g.box[3]) return false;
  if (g.pts) return distToPolyline(g.pts, x, z) < g.width / 2;
  const u = (x - g.F.ox) * g.F.ux + (z - g.F.oz) * g.F.uz, v = (x - g.F.ox) * g.F.nx + (z - g.F.oz) * g.F.nz;
  return u > g.u0 && u < g.u1 && v > g.v0 && v < g.v1;
};
const guardsNear = (guards, r) => {
  const m = HOUSE.reach, e = [r[0] - m, r[1] - m, r[2] + m, r[3] + m];
  return guards.filter((g) => g.box[2] > e[0] && g.box[0] < e[2] && g.box[3] > e[1] && g.box[1] < e[3]);
};
// A box side against the footprint, sample by sample: gs the distance from the side to the outline
// along its normal (positive when the outline lies outward of it). -> { sm, gs, mx, mn, inner }: mx the
// furthest the outline lies over the samples where it is within HOUSE.near (further away it belongs to
// a neighbouring box), mn the nearest it comes, inner whether any of the side has footprint behind it.
function sideScan(r, s, pts) {
  const sm = sideSamples(r, s, pts), gs = new Array(sm.length);
  let mx = -Infinity, mn = Infinity, inner = false;
  for (let i = 0; i < sm.length; i++) {
    const g = gs[i] = sideGap(pts, sm[i][0], sm[i][1], s.dir[0], s.dir[1]);
    if (g > 0) inner = true;
    if (g < mn) mn = g;
    if (g <= HOUSE.near && g > mx) mx = g;
  }
  return { sm, gs, mx, mn, inner };
}
// How far a box as it stands is from the outline: the worse of its undercut and its overhang.
function boxErr(r, pts) {
  let err = 0;
  for (const s of sidesOf(r)) { const { mx, mn } = sideScan(r, s, pts); err = Math.max(err, mx, -mn); }
  return err;
}
// One side of a box against the footprint: how far it may grow. The grown side reaches off - mn past
// the outline (an invisible wall) and leaves the wall mx - off outside the cover (the camera can then
// be pushed into it).
function sideGrow(r, s, pts, guards, under, over) {
  const { sm, gs, mx, mn, inner } = sideScan(r, s, pts);
  // a side whose every wall is further than HOUSE.near is interior: the neighbouring box covers it, and
  // moving it would only open a gap between the two. So is one with footprint behind it but no wall near
  // it: the overhang at its end is the corner of the side next to it.
  if (mx === -Infinity || (inner && mx <= 0)) return 0;
  const lo = mx - under, hi = mn + over;
  let off = lo <= hi ? Math.min(mx, hi) : (lo + hi) / 2;
  // a side that would come to stand in a lane or a roof stair is drawn in until it does not
  for (; off > mn; off -= HOUSE.step) {
    let hit = false;
    for (let i = 0; i < sm.length && !hit; i++) {
      if (gs[i] - off >= 0) continue;
      const x = sm[i][0] + s.dir[0] * off, z = sm[i][1] + s.dir[1] * off;
      for (const g of guards) if (inGuard(g, x, z)) { hit = true; break; }
    }
    if (!hit) break;
  }
  return Math.max(mn, off);
}
// Grow a box out to the footprint outline. Moving one side changes what its neighbours reach over, so
// the four sides are worked out twice and the better of the two results is kept.
function growBox(r0, pts, guards, under, over) {
  const near = guardsNear(guards, r0);
  let r = r0, best = r0, be = boxErr(r0, pts);
  for (let pass = 0; pass < 2; pass++) {
    const q = [...r];
    for (const s of sidesOf(r)) q[s.i] += s.sign * sideGrow(r, s, pts, near, under, over);
    const e = boxErr(q, pts);
    if (e < be) { be = e; best = q; }
    r = q;
  }
  return best;
}
// Does the box reach past the outline anywhere inside a keep-out region?
function reachesGuard(r, pts, guards) {
  for (const s of sidesOf(r)) for (const [x, z] of sideSamples(r, s, pts)) {
    if (sideGap(pts, x, z, s.dir[0], s.dir[1]) >= 0) continue;
    for (const g of guards) if (inGuard(g, x, z)) return true;
  }
  return false;
}
// Merge boxes that lie against each other (one starts inside the other's band and the other two sides
// differ by less than HOUSE.merge) when their union adds little area, reaches into no keep-out region
// and is no further from the outline than the worse of the two (or than HOUSE.mergeErr).
function mergeCover(rects, pts, guards) {
  const area = (r) => (r[2] - r[0]) * (r[3] - r[1]);
  const rows = rects.map((r) => ({ r, e: boxErr(r, pts), live: true }));
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i].live) continue;
    for (let j = 0; j < rows.length; j++) {
      if (i === j || !rows[j].live) continue;
      const a = rows[i].r, c = rows[j].r;
      const stacked = (c[1] >= a[1] - 1e-6 && c[1] <= a[3] + 1e-6 && Math.abs(a[0] - c[0]) <= HOUSE.merge && Math.abs(a[2] - c[2]) <= HOUSE.merge)
        || (c[0] >= a[0] - 1e-6 && c[0] <= a[2] + 1e-6 && Math.abs(a[1] - c[1]) <= HOUSE.merge && Math.abs(a[3] - c[3]) <= HOUSE.merge);
      if (!stacked) continue;
      const u = [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[2], c[2]), Math.max(a[3], c[3])];
      if (area(u) > (area(a) + area(c)) * 1.15 + 0.3) continue;
      const e = boxErr(u, pts);
      if (e > Math.max(rows[i].e, rows[j].e, HOUSE.mergeErr) + 0.02 || reachesGuard(u, pts, guards)) continue;
      rows[i] = { r: u, e, live: true };
      rows[j].live = false;
    }
  }
  return rows.filter((x) => x.live).map((x) => x.r);
}
// The keep-out regions of one house: the mapped lanes near it and every roof stair. The invented lanes
// end inside the houses they serve, so they keep nothing out.
function guardsOf(c, h) {
  const lane = (cor) => { const w = cor.width / 2; return { pts: cor.pts, width: cor.width, box: [cor.box[0] - w, cor.box[1] - w, cor.box[2] + w, cor.box[3] + w] }; };
  return [...c.lanesNear(h).filter((cor) => !cor.invented).map(lane), ...c.stairGuards];
}
// The boxes that cover one house's footprint, from below the ground to the roof. A small outbuilding
// that is nearly square to the map axes is one box, its bounding box; every other house is the raster
// cover of rectCover grown out to its outline. A house that lies entirely outside the play area gets
// none: nothing can reach it behind the boundary wall.
export function coverOf(c, h, under, over) {
  const guards = guardsOf(c, h), pts = h.pts;
  if (h.area < HOUSE.smallArea) {
    const e = extent(pts);
    let out = 0;
    for (let x = e.x0; x <= e.x1 + 1e-6; x += 0.5) for (let z = e.z0; z <= e.z1 + 1e-6; z += 0.5) out = Math.max(out, distToPolygon(pts, x, z));
    if (out <= HOUSE.boxOver) return [[e.x0, e.z0, e.x1, e.z1]];
  }
  return mergeCover(rectCover(pts, HOUSE.cell, c.bounds).map((r) => growBox(r, pts, guards, under, over)), pts, guards);
}
// The axis-aligned box of a parapet run, moved inwards until it no longer reaches past the wall line: on
// a turned wall the box of a long run would otherwise hang out over the roof stair that climbs beside it.
function parapetBox(F, a, b, cover) {
  let shift = 0, r = aabbOfFrame(F, a, b, -cover, 0);
  for (let i = 0; i < 3; i++) {
    let out = -Infinity;
    for (const [x, z] of [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]) out = Math.max(out, (x - F.ox) * F.nx + (z - F.oz) * F.nz);
    if (out <= 0.01) break;
    shift -= out + 0.02;
    r = aabbOfFrame(F, a, b, -cover + shift, shift);
  }
  return r;
}

// The walkway from the top of a roof stair through its parapet gap onto the roof, as an axis-aligned box. The
// deep parapet box of the neighbouring edge (parapetCover reaches 0.9 m in, more on a turned house) stood over
// most of the gap: the stair ended at a 1 m wall with a 0.34 m slot in it (bughunt3). The walkway runs on
// past both parapet boxes' depth, so a body can turn onto the roof behind them. The thin drawn parapet
// of that edge, at the corner end of the gap, keeps its collider.
const STAIR_WAY = 1.5; // m: the walkway reaches this far past the parapet's cover, onto the open roof
function stairOpening(stair) {
  const [a, b] = stair.dir > 0 ? [stair.gap[0][1], stair.gap[1][0] - HOUSE.parapetT - 0.02] : [stair.gap[0][1] + HOUSE.parapetT + 0.02, stair.gap[1][0]];
  return b - a > 0.05 ? aabbOfFrame(stair.F, a, b, -HOUSE.parapetCover - STAIR_WAY, 0) : null;
}

// The nav link from the last steep tread across the landing and the parapet gap onto the roof, [x, y, z] twice:
// the 0.5 m grid has no cell centre on the narrow landing (src/nav_steps.js addBridges)
function stairBridge(stair, u, y, roofTop) {
  const g = stair.dir > 0 ? stair.gap[0][1] : stair.gap[1][0], um = (g + stair.uTop) / 2;
  return [...P(stair.F, u, HOUSE.stair.width / 2, y), ...P(stair.F, um, -HOUSE.parapetCover - STAIR_WAY / 2, roofTop)];
}

// box r = [x0, z0, x1, z1] minus the box hole: the pieces left (r itself when they do not overlap)
export function cutBox(r, hole) {
  if (!hole || hole[0] >= r[2] || hole[2] <= r[0] || hole[1] >= r[3] || hole[3] <= r[1]) return [r];
  const x0 = Math.max(r[0], hole[0]), x1 = Math.min(r[2], hole[2]);
  return [
    [r[0], r[1], x0, r[3]], [x1, r[1], r[2], r[3]],
    [x0, r[1], x1, Math.max(r[1], hole[1])], [x0, Math.min(r[3], hole[3]), x1, r[3]],
  ].filter((q) => q[2] - q[0] > 0.05 && q[3] - q[1] > 0.05);
}

function parapetGroups(frames, stairF, pts) {
  const groups = [];
  for (const F of frames) {
    const last = groups[groups.length - 1], prev = last && last[last.length - 1];
    if (prev && prev !== stairF && F !== stairF && F.len < HOUSE.parapetMerge && prev.len < HOUSE.parapetMerge) {
      const a = aabbOfFrame(prev, 0, prev.len, -HOUSE.parapetCover, 0), b = aabbOfFrame(F, 0, F.len, -HOUSE.parapetCover, 0);
      const r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
      let roof = false;
      for (let x = r[0]; x <= r[2] && !roof; x += 0.5) for (let z = r[1]; z <= r[3] && !roof; z += 0.5) if (distToPolygon(pts, x, z) > 0.3) roof = true;
      if (!roof) { last.push(F); continue; }
    }
    groups.push([F]);
  }
  return groups;
}

// ------------------------------------------------------------------ colliders of one house
export function addColliders(c, h, p) {
  const { b } = c, { frames, yBot, roofTop, ceil, isGarage, ground, stair, open, floors } = p, ph = p.look.parapet;
  const add = (r, y0, y1, facade = false) => {
    const solid = b.collider(r[0], y0, r[1], r[2], y1, r[3], { surface: 'concrete' });
    if (facade && solid) { solid.wallFrames = frames; solid.wallFinish = p.look.wall.finish; }
    c.colliders++; c.perHouse++;
    return solid;
  };
  const cover = coverOf(c, h, HOUSE.under, HOUSE.over);

  if (isGarage) {
    for (const r of cover) add(r, ceil, roofTop, true);
    // the floor is laid wherever the ground is below the door threshold, and never stops short of a wall
    if (ground[0] < floors[0] - 0.01) for (const r of coverOf(c, h, 0, 0)) add(r, yBot, floors[0]);
    for (const F of frames) if (!open.includes(F)) add(aabbOfFrame(F, -HOUSE.garage.column, F.len + HOUSE.garage.column, -HOUSE.wallT, 0), yBot, ceil);
  } else for (const r of cover) add(r, yBot, roofTop, true);

  if (!stair) return;
  // the parapet: one box per edge, reaching far enough in to cover the cover's undercut, so that no gap
  // opens between the roof and its parapet; no box stands in the stair's way onto the roof
  const hole = stairOpening(stair), wall = (r) => { for (const q of cutBox(r, hole)) add(q, roofTop, roofTop + ph); };
  for (const grp of parapetGroups(frames, stair.F, h.pts)) {
    if (grp.length === 1) { const F = grp[0]; for (const [a, bb] of stair.F === F ? stair.gap : [[0, F.len]]) if (bb - a > 0.05) wall(stair.F === F ? parapetBox(F, a, bb, HOUSE.parapetCover) : aabbOfFrame(F, a, bb, -HOUSE.parapetCover, 0)); continue; }
    let r = [Infinity, Infinity, -Infinity, -Infinity];
    for (const F of grp) { const q = aabbOfFrame(F, 0, F.len, -HOUSE.parapetCover, 0); r = [Math.min(r[0], q[0]), Math.min(r[1], q[1]), Math.max(r[2], q[2]), Math.max(r[3], q[3])]; }
    wall(r);
  }
  // the steps: one box per tread from below the ground up to the tread, the top one reaching onto the roof
  const S = HOUSE.stair, F = stair.F;
  for (let i = 0; i < stair.n; i++) {
    const ua = stair.uTop - stair.dir * (stair.n - i) * S.tread, ub = stair.uTop - stair.dir * (stair.n - i - 1) * S.tread;
    const top = i === stair.n - 1 ? roofTop : stair.footY + (i + 1) * S.rise;
    const tread = add(aabbOfFrame(F, Math.min(ua, ub), Math.max(ua, ub), i === stair.n - 1 ? -S.land : 0, S.width), yBot, top);
    if (tread && i < stair.n - 1) tread.navStep = true; // too steep for the plain nav test (src/nav_steps.js)
    if (tread && i === stair.n - 2) tread.navBridge = stairBridge(stair, (ua + ub) / 2, top, roofTop);
  }
}
