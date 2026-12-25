// Houses that collapse: a building whose collision is several boxes laid over one footprint (the village houses
// of src/namwai_house_cover.js: every box of a house carries the same `wallFrames` list) and reaches below the
// ground it stands on. Taken together as one solid block (src/struct_plan.js findBlocks, blockLayout): its base
// is the ground beside it, its box the boxes' bounds, and what stands after a collapse is cut to where a box
// stood, so nothing solid ever appears where somebody could have been standing. What is left of it follows its
// true outline (the wall frames, which may be turned any way): houseLayout. Pure: no THREE / DOM.
import { STRUCT as S } from './config_struct.js';
import { makeRnd, mixSeed, holeShape, inRing } from './struct_math.js';

const overlap = (o, c, m) => o.maxX > c.minX - m && o.minX < c.maxX + m && o.maxZ > c.minZ - m && o.minZ < c.maxZ + m;
const inBox = (q, x, z) => x >= q.minX && x <= q.maxX && z >= q.minZ && z <= q.maxZ;
const gapTo = (q, x, z) => Math.hypot(Math.max(q.minX - x, 0, x - q.maxX), Math.max(q.minZ - z, 0, z - q.maxZ));

// the share of the bounds the boxes cover, and how far the worst corner of the bounds is from any of them
export function coverOf(c, P, step = 0.25) {
  let inside = 0, total = 0;
  for (let x = c.minX + step / 2; x < c.maxX; x += step) for (let z = c.minZ + step / 2; z < c.maxZ; z += step) { total++; if (P.some((q) => inBox(q, x, z))) inside++; }
  const corner = Math.max(...[[c.minX, c.minZ], [c.maxX, c.minZ], [c.minX, c.maxZ], [c.maxX, c.maxZ]].map(([x, z]) => Math.min(...P.map((q) => gapTo(q, x, z)))));
  return { fill: total ? inside / total : 0, corner };
}

// the share of the outline `frames` that the boxes cover
export function outlineCover(frames, P, step = 0.25) {
  const e = extentOf(frames);
  let inside = 0, total = 0;
  for (let x = e.minX + step / 2; x < e.maxX; x += step) for (let z = e.minZ + step / 2; z < e.maxZ; z += step) if (inOutline(frames, x, z)) { total++; if (P.some((q) => inBox(q, x, z))) inside++; }
  return total ? inside / total : 0;
}

// a layout box cut to the boxes that stood (each piece lies inside one of them)
export function clipTo(box, P, min = 0.08) {
  const out = [];
  for (const q of P) {
    const r = { ...box, minX: Math.max(box.minX, q.minX), maxX: Math.min(box.maxX, q.maxX), minZ: Math.max(box.minZ, q.minZ), maxZ: Math.min(box.maxZ, q.maxZ) };
    if (r.maxX - r.minX >= min && r.maxZ - r.minZ >= min) out.push(r);
  }
  return out;
}

// o: { fixed(solid), inside(bounds, x, z, m), classOf(solid), floorNear(nav, x, y, z, tol), taken: Set of ids }
export function findHouses(solids, physics, nav, bounds, room, o) {
  const B = S.block, HS = B.house, groups = new Map(), out = [];
  if (!HS || room <= 0 || !physics || typeof physics.groundY !== 'function') return out;
  solids.forEach((c, id) => { if (!framesOk(c.wallFrames)) return; let g = groups.get(c.wallFrames); if (!g) groups.set(c.wallFrames, g = { id, P: [] }); g.P.push(c); });
  for (const g of groups.values()) {
    const P = g.P;
    if (out.length >= Math.min(room, HS.max) || o.taken.has(g.id) || !P.every(o.fixed)) continue;
    const lo = (k) => Math.min(...P.map((q) => q[k])), hi = (k) => Math.max(...P.map((q) => q[k]));
    const c = { minX: lo('minX'), maxX: hi('maxX'), minY: lo('minY'), maxY: hi('maxY'), minZ: lo('minZ'), maxZ: hi('maxZ'), surface: P[0].surface, bulletPass: false };
    if (P.some((q) => q.maxY < c.maxY - 0.3)) continue; // one roof height (no wing, no tower)
    const dx = c.maxX - c.minX, dz = c.maxZ - c.minZ, cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
    if (Math.min(dx, dz) < HS.side[0] || Math.max(dx, dz) > HS.side[1]) continue;
    if (!o.inside(bounds, c.minX, c.minZ, 0) || !o.inside(bounds, c.maxX, c.maxZ, 0)) continue;
    // its boxes cover its outline (the outline may stand at any angle in their bounds)
    if (outlineCover(P[0].wallFrames, P) < HS.fill) continue;
    // the ground beside it: the lowest of its four sides and corners (a neighbour's roof is no ground)
    const pts = [[c.minX - 0.6, cz], [c.maxX + 0.6, cz], [cx, c.minZ - 0.6], [cx, c.maxZ + 0.6], [c.minX - 0.4, c.minZ - 0.4], [c.maxX + 0.4, c.minZ - 0.4], [c.minX - 0.4, c.maxZ + 0.4], [c.maxX + 0.4, c.maxZ + 0.4]];
    const ground = pts.map(([x, z]) => physics.groundY(x, c.minY + HS.probe, z)).filter((y) => Number.isFinite(y) && y > c.minY - 0.5 && y < c.minY + HS.probe);
    if (ground.length < 4) continue;
    const base = Math.round(Math.min(...ground) * 100) / 100, H = c.maxY - base;
    if (Math.max(...ground) - base > HS.slope || H < B.height[0] || H > HS.height) continue;
    const sunk = base - c.minY + 0.5; // (its drawn walls go as far down as its boxes: the cut must be allowed to touch them)
    c.minY = base;
    const cls = o.classOf(P[0]);
    if (!cls || !B.classes.includes(cls)) continue;
    if (P[0].impactFinish) c.impactFinish = P[0].impactFinish;
    if (P[0].wallFinish) c.wallFinish = P[0].wallFinish;
    // nothing else stands in it, on it or against it (the ground it is set into does not count)
    const reach = (m, y0, y1) => solids.some((q) => !P.includes(q) && q.maxY > y0 && q.minY < y1 && overlap(q, c, m));
    if (reach(0.06, base + HS.slope, c.maxY + 0.08)) continue;
    let free = 0;
    for (const [x, z] of pts.slice(0, 4)) if (nav ? o.floorNear(nav, x, base, z, HS.slope) !== null : physics.boxFree(x, base + HS.slope + 0.1, z, 0.3, 1.6)) free++;
    if (free < B.sides) continue;
    // nobody walks on its roof
    if (nav && P.some((q) => o.floorNear(nav, (q.minX + q.maxX) / 2, q.maxY, (q.minZ + q.maxZ) / 2, 0.4) !== null)) continue;
    let margin = HS.margin[0];
    for (const m of HS.margin) { if (reach(m, base + HS.slope, c.maxY + m)) break; margin = m; }
    // a roof that overhangs: at the top the cut reaches further out, as far as nothing else stands there
    let roof = margin;
    for (const m of HS.roof) { if (m > roof && !reach(m, c.maxY - B.eaves, c.maxY + 1)) roof = m; else if (m > roof) break; }
    // its true outline; how far out of each wall the cut may reach (cornices, pipes, hoods) before something else stands there
    const frames = P[0].wallFrames, ext = extentOf(frames), near = solids.filter((q) => !P.includes(q) && q.maxY > base + HS.slope && q.minY < c.maxY + 1 && overlap(q, ext, HS.outMax + 0.3));
    // (found in steps of outStep, then of outFine within the step that is taken)
    const outs = frames.map((F) => {
      let m = 0;
      while (m + HS.outStep <= HS.outMax + 1e-9 && !stripHits(F, m, m + HS.outStep, near)) m += HS.outStep;
      if (m + HS.outStep <= HS.outMax + 1e-9) while (!stripHits(F, m, m + HS.outFine, near)) m += HS.outFine;
      return Math.max(HS.outMin, Math.round((m - HS.outGap) * 100) / 100);
    });
    // what else stands within reach of its fittings (src/struct_house.js looseOf): other houses' outlines, other boxes
    const LO = HS.loose, others = { frames: [], boxes: [] };
    for (const q of solids) {
      if (P.includes(q) || q.maxY <= base + HS.slope || q.minY >= c.maxY + 1 || !overlap(q, ext, LO.reach + 0.3)) continue;
      if (framesOk(q.wallFrames)) { if (!others.frames.includes(q.wallFrames)) others.frames.push(q.wallFrames); } else others.boxes.push(q);
    }
    out.push({ id: g.id, c, cls, H, margin, roof, wide: true, members: P, house: true, over: HS.over, sunk, frames, ext, outs, others });
  }
  return out;
}

// ---------------------------------------------------------------- the true outline
// wall frames (src/namwai_frames.js): { ox, oz, ux, uz, nx, nz, len } per edge, u along it, n out of the house
export const framesOk = (fr) => Array.isArray(fr) && fr.length >= 3 && fr.every((F) => F && [F.ox, F.oz, F.ux, F.uz, F.nx, F.nz].every(Number.isFinite) && F.len > 0);
export function extentOf(frames) {
  const xs = frames.flatMap((F) => [F.ox, F.ox + F.ux * F.len]), zs = frames.flatMap((F) => [F.oz, F.oz + F.uz * F.len]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}
export function inOutline(frames, x, z) {
  let inside = false;
  for (const F of frames) {
    const ax = F.ox, az = F.oz, bx = F.ox + F.ux * F.len, bz = F.oz + F.uz * F.len;
    if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
  }
  return inside;
}
// the wall nearest (x, z): { k (its frame), u (m along it), d (m from it) }
export function nearWall(frames, x, z) {
  let k = 0, bu = 0, bd = Infinity;
  for (let i = 0; i < frames.length; i++) {
    const F = frames[i], u = Math.max(0, Math.min(F.len, (x - F.ox) * F.ux + (z - F.oz) * F.uz)), d = Math.hypot(x - F.ox - F.ux * u, z - F.oz - F.uz * u);
    if (d < bd) { bd = d; bu = u; k = i; }
  }
  return { k, u: bu, d: bd };
}
// does the strip from m0 to m1 metres out of wall F (and as far past its ends) reach into one of the boxes?
function stripHits(F, m0, m1, boxes) {
  if (!boxes.length) return false;
  for (let u = -m1; u <= F.len + m1 + 1e-9; u += 0.15) for (const v of m1 - m0 > 0.05 ? [m0 + 0.03, (m0 + m1) / 2, m1] : [m1]) {
    const x = F.ox + F.ux * u + F.nx * v, z = F.oz + F.uz * u + F.nz * v;
    if (boxes.some((q) => inBox(q, x, z))) return true;
  }
  // (its ends reach out sideways too)
  for (const u of [-m1, F.len + m1]) for (let v = 0; v <= m1; v += 0.1) { const x = F.ox + F.ux * u + F.nx * v, z = F.oz + F.uz * u + F.nz * v; if (boxes.some((q) => inBox(q, x, z))) return true; }
  return false;
}

// ---------------------------------------------------------------- what stands after a stage
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const r05 = (v) => Math.round(v * 20) / 20;

// What stands of house b at `stage` (as src/struct_plan.js blockLayout, which hands houses on to this):
//   walls   per frame { F, out, cols: [{ u0, u1, h }], sky: [[u, v]...] }: the stubs along the wall (what collides)
//           and the broken line its drawn wall is cut along (v above the base), within HS.sky.drop of the stubs
//   cols    every stub in order round the house: { h, face (a point: its middle) }
//   fill, core (m from the outline beyond which the heap stands core.rise higher), top, boxes
// Stage 1: the side b.opens[1] (a stub's number, the host's choice: where it was hit) is down to a low wall,
// rising to nearly whole walls on the far side. Stage 2: low stubs with gaps on every side. Boxes are cells of
// each of the house's own boxes that lie in the outline: never outside what stood, never past the drawn wall.
export function houseLayout(b, stage, epoch = 0) {
  const B = S.block, HS = B.house, k = stage - 1, H = b.H, frames = b.frames, c = b.c;
  const open = stage === 1 && b.opens && Number.isInteger(b.opens[1]) ? b.opens[1] : -1, key = stage + ':' + epoch + ':' + open;
  if (b._lay && b._lay.key === key) return b._lay;
  const rnd = makeRnd(mixSeed(b.id, stage, epoch) * 7919 + 13), walls = [], cols = [];
  let per = 0;
  for (let f = 0; f < frames.length; f++) {
    const F = frames[f], n = Math.max(1, Math.round(F.len / B.column)), wc = [];
    for (let i = 0; i < n; i++) { const col = { u0: F.len * i / n, u1: F.len * (i + 1) / n, h: 0, s: per + F.len * (i + 0.5) / n, f }; wc.push(col); cols.push(col); }
    walls.push({ F, out: b.outs[f], cols: wc, sky: [] });
    per += F.len;
  }
  const at = open >= 0 && cols[open] ? cols[open].s : null, BR = HS.breach;
  for (const w of walls) {
    const n = w.cols.length, gap = stage === 2 ? Math.floor(rnd() * n) : -1;
    w.cols.forEach((col, i) => {
      const r1 = rnd(), r2 = rnd();
      if (stage === 1) {
        const d = at === null ? per : Math.min(Math.abs(col.s - at), per - Math.abs(col.s - at)), t = smooth(BR.near * per, BR.far * per, d);
        const low = BR.low[0] + (BR.low[1] - BR.low[0]) * r1, high = (B.stub[0][0] + (B.stub[0][1] - B.stub[0][0]) * r2) * H;
        col.h = r05(Math.min(B.stubMax[0], Math.min(high, low) + (high - Math.min(high, low)) * t));
      } else {
        col.h = r05(Math.min(B.stubMax[1], (B.stub[1][0] + (B.stub[1][1] - B.stub[1][0]) * r1) * H));
        if (r2 < B.gapShare || i === gap || (n > 1 && i === (gap + 1) % n)) col.h = 0;
      }
    });
  }
  // stage 1: no stub stands more than `fin` above its lower neighbour (no fin, no spike): the walls step up from the breach
  if (stage === 1) for (let pass = 0, moved = true; moved && pass < cols.length; pass++) {
    const hs = cols.map((q) => q.h), n = cols.length;
    moved = false;
    cols.forEach((q, i) => { const lim = Math.min(hs[(i + n - 1) % n], hs[(i + 1) % n]) + HS.fin; if (q.h > lim + 1e-9) { q.h = r05(lim); moved = true; } });
  }
  const stand = cols.filter((q) => q.h > 0), lowest = stand.length ? Math.min(...stand.map((q) => q.h)) : 0;
  const fill = stage === 1 ? Math.max(0.3, Math.min(HS.fillMax, lowest - B.fill[0])) : B.fill[1];
  const top = Math.max(fill, ...cols.map((q) => q.h));
  // the broken line of each drawn wall. Masonry breaks along its courses and down its joints, so over each stub
  // the line runs nearly level (a little tilted, here and there a brick or two missing), ends where it will
  // (not at the stub's ends) and comes down to the next stub's height in steps; corners are shared
  const srnd = makeRnd(mixSeed(b.id, stage, epoch, 77) * 31 + 5), SK = HS.sky;
  for (const w of walls) {
    const runs = w.cols.map((col) => {
      const v = col.h > 0 ? Math.max(0.05, col.h + SK.drop[0] + (SK.drop[1] - SK.drop[0]) * srnd()) : -0.05, room = Math.max(0, (col.u1 - col.u0 - 2 * SK.ramp - 0.1) / 2);
      return { a: col.u0 + SK.ramp + srnd() * Math.min(SK.wander, room), e: col.u1 - SK.ramp - srnd() * Math.min(SK.wander, room), v, tilt: v > 0.3 ? (srnd() - 0.5) * SK.tilt : 0 };
    });
    runs.forEach((r, i) => {
      w.sky.push([r.a, r.v - r.tilt]);
      if (r.v > 0.45 && r.e - r.a > 0.34 && srnd() < SK.notch) {
        const wn = 0.1 + srnd() * 0.13, m = r.a + wn / 2 + 0.03 + (r.e - r.a - wn - 0.06) * srnd(), dn = SK.course * (1 + Math.floor(srnd() * 2));
        w.sky.push([m - wn / 2 - 0.012, r.v], [m - wn / 2, r.v - dn], [m + wn / 2, r.v - dn + (srnd() - 0.5) * 0.02], [m + wn / 2 + 0.012, r.v]);
      }
      w.sky.push([r.e, r.v + r.tilt]);
      const nx = runs[i + 1];
      if (!nx) return;
      const v0 = r.v + r.tilt, v1 = nx.v - nx.tilt, g = nx.a - r.e, n = Math.min(3, Math.floor(Math.abs(v1 - v0) / SK.stair));
      for (let k = 1; k < n; k++) { const v = v0 + (v1 - v0) * (k + (srnd() - 0.5) * 0.4) / n, u = r.e + g * k / n, half = g / n * 0.32; w.sky.push([u - half, v], [u + half, v + (srnd() - 0.5) * 0.02]); }
    });
  }
  walls.forEach((w, f) => {
    const nx = walls[(f + 1) % walls.length], v = Math.min(w.sky[w.sky.length - 1][1], nx.sky[0][1]);
    w.sky.push([w.F.len, v]); nx.sky.unshift([0, v]);
  });
  for (const q of cols) { const F = frames[q.f], u = (q.u0 + q.u1) / 2, x = F.ox + F.ux * u, z = F.oz + F.uz * u; q.face = { minX: x, maxX: x, minZ: z, maxZ: z }; }
  const core = stage === 2 ? { from: HS.core, rise: B.mound.rise } : null;
  // colliders: cells of each box
  const tag = { surface: c.surface, bulletPass: false, structOf: c }, boxes = [], g = HS.cell;
  if (c.impactFinish) tag.impactFinish = c.impactFinish;
  b.members.forEach((m, mi) => {
    const nxc = Math.max(1, Math.ceil((m.maxX - m.minX) / g - 1e-6)), nzc = Math.max(1, Math.ceil((m.maxZ - m.minZ) / g - 1e-6)), dx = (m.maxX - m.minX) / nxc, dz = (m.maxZ - m.minZ) / nzc;
    const openRuns = new Map();
    for (let j = 0; j < nzc; j++) {
      const z = m.minZ + (j + 0.5) * dz, runs = [];
      let start = -1, hh = 0;
      for (let i = 0; i <= nxc; i++) {
        let h = 0;
        if (i < nxc) {
          const x = m.minX + (i + 0.5) * dx;
          if (inOutline(frames, x, z)) {
            const w = nearWall(frames, x, z);
            if (w.d <= HS.shell) { const wc = walls[w.k].cols; h = Math.max(wc[Math.min(wc.length - 1, Math.floor(w.u / frames[w.k].len * wc.length))].h, fill); }
            // (the heap's cells are left to the first of the boxes that holds them; a wall's are never left out)
            else if (!b.members.some((q, qi) => qi < mi && inBox(q, x, z))) h = fill + (core && w.d >= core.from ? core.rise : 0);
          }
        }
        if (h !== hh) { if (hh > 0) runs.push([start, i, hh]); start = i; hh = h; }
      }
      const next = new Map();
      for (const [a, e, h] of runs) {
        const id = a + ',' + e + ',' + h, r = openRuns.get(id);
        if (r) { r.maxZ = m.minZ + (j + 1) * dz; next.set(id, r); }
        else { const nb = { ...tag, minX: m.minX + a * dx, maxX: m.minX + e * dx, minZ: m.minZ + j * dz, maxZ: m.minZ + (j + 1) * dz, minY: c.minY, maxY: c.minY + h }; boxes.push(nb); next.set(id, nb); }
      }
      openRuns.clear(); for (const [id, r] of next) openRuns.set(id, r);
    }
  });
  return (b._lay = { key, house: true, walls, cols, fill, top, core, inner: b.ext, boxes });
}

// the height (m above the base) the drawn wall of frame w stands to at u
export function skyAt(w, u) {
  const s = w.sky;
  for (let i = 1; i < s.length; i++) if (u <= s[i][0] || i === s.length - 1) { const a = s[i - 1], e = s[i], t = e[0] > a[0] ? Math.max(0, Math.min(1, (u - a[0]) / (e[0] - a[0]))) : 0; return a[1] + (e[1] - a[1]) * t; }
  return 0;
}
// is the world point in a part of the house that is gone at this layout?
export function houseGone(b, lay, x, y, z) {
  const e = b.ext, m = S.block.house.outMax;
  if (x < e.minX - m || x > e.maxX + m || z < e.minZ - m || z > e.maxZ + m || y > b.c.maxY + b.over) return false;
  const w = nearWall(b.frames, x, z), inside = inOutline(b.frames, x, z);
  if (w.d > (inside ? S.block.house.inward : lay.walls[w.k].out)) return inside && y > b.c.minY + lay.fill + 0.05;
  return y > b.c.minY + skyAt(lay.walls[w.k], w.u) - 0.02;
}

// The convex regions cut out of the drawn world (src/struct_cut.js prisms: planes n.p <= d): above each stretch
// of a wall's broken line, from HS.inward inside the wall to its `out` outside and as far past its ends; the
// inside of each of its boxes above the heap.
export function housePrisms(b, lay) {
  const HS = S.block.house, c = b.c, y0 = c.minY, top = c.maxY + b.over, out = [];
  for (const w of lay.walls) {
    const F = w.F, uo = F.ux * F.ox + F.uz * F.oz, no = F.nx * F.ox + F.nz * F.oz, s = w.sky;
    for (let i = 1; i < s.length; i++) {
      const a = [i === 1 ? -w.out : s[i - 1][0], s[i - 1][1]], e = [i === s.length - 1 ? F.len + w.out : s[i][0], s[i][1]];
      if (e[0] - a[0] < 1e-4) continue;
      const du = s[i][0] - s[i - 1][0], dv = s[i][1] - s[i - 1][1], l = Math.hypot(du, dv) || 1, lu = dv / l, ly = -du / l; // below the line: outside
      const p0 = [F.ox + F.ux * s[i - 1][0], y0 + s[i - 1][1], F.oz + F.uz * s[i - 1][0]];
      const planes = [[-F.ux, 0, -F.uz, -(a[0] + uo)], [F.ux, 0, F.uz, e[0] + uo], [F.nx, 0, F.nz, w.out + no], [-F.nx, 0, -F.nz, HS.inward - no], [0, 1, 0, top],
        [F.ux * lu, ly, F.uz * lu, F.ux * lu * p0[0] + ly * p0[1] + F.uz * lu * p0[2]]];
      const xs = [], zs = [];
      for (const u of [a[0], e[0]]) for (const v of [-HS.inward, w.out]) { xs.push(F.ox + F.ux * u + F.nx * v); zs.push(F.oz + F.uz * u + F.nz * v); }
      out.push({ planes, fresh: true, box: { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), minY: y0 + Math.min(a[1], e[1]), maxY: top } });
    }
  }
  const boxPl = (q) => [[1, 0, 0, q.maxX], [-1, 0, 0, -q.minX], [0, 1, 0, q.maxY], [0, -1, 0, -q.minY], [0, 0, 1, q.maxZ], [0, 0, -1, -q.minZ]];
  for (const m of b.members) {
    const q = { minX: m.minX + HS.inset, maxX: m.maxX - HS.inset, minZ: m.minZ + HS.inset, maxZ: m.maxZ - HS.inset, minY: y0 + lay.fill, maxY: top };
    if (q.maxX - q.minX > 0.1 && q.maxZ - q.minZ > 0.1) out.push({ planes: boxPl(q), box: q, fresh: true });
  }
  // everything above its tallest stub, over the whole outline
  const e = b.ext, all = { minX: e.minX, maxX: e.maxX, minZ: e.minZ, maxZ: e.maxZ, minY: y0 + lay.top + 0.1, maxY: top };
  out.unshift({ planes: boxPl(all), box: all, fresh: true }); // (first: most of what goes lies wholly in it and is never split)
  return out;
}

// ---------------------------------------------------------------- what hung on it
// Fittings are drawn in the map's merged surfaces, not as things of their own: a clothes pole, an awning, an
// air-conditioner, a pipe is a set of triangles joined at their corners. The cutter (src/struct_cut.js cut,
// `loose`) hands over every such set that lies wholly in `box`; pick (a generator) returns those that go with the house at
// this layout: not standing on the ground, held by this house (a corner within `touch` m of its outline, and
// nearer to it than to anything else that stands), most of that hold in the part that is gone; and whatever
// hangs on one of those (a cloth on a pole). -> { box, pick(sets) }
export function looseOf(b, lay, physics) {
  const HS = S.block.house, LO = HS.loose, e = b.ext, y0 = b.c.minY, fr = b.frames, O = b.others || { frames: [], boxes: [] };
  const box = { minX: e.minX - LO.reach, maxX: e.maxX + LO.reach, minZ: e.minZ - LO.reach, maxZ: e.maxZ + LO.reach, minY: y0 - LO.foot, maxY: b.c.maxY + b.over };
  const other = (x, y, z) => {
    let d = Infinity;
    for (const f of O.frames) d = Math.min(d, inOutline(f, x, z) ? 0 : nearWall(f, x, z).d);
    for (const q of O.boxes) if (y > q.minY - 0.3 && y < q.maxY + 0.3) d = Math.min(d, gapTo(q, x, z));
    return d;
  };
  const meet = (a, c, m) => a.hi[0] > c.lo[0] - m && a.lo[0] < c.hi[0] + m && a.hi[1] > c.lo[1] - m && a.lo[1] < c.hi[1] + m && a.hi[2] > c.lo[2] - m && a.lo[2] < c.hi[2] + m;
  // (a generator: it yields every few milliseconds of work, as the cut it is part of)
  const pick = function* (sets) {
    const cand = [], gone = [], m = LO.touch + 0.1, now = () => (typeof performance !== 'undefined' ? performance.now() : 0);
    let t0 = now();
    for (const c of sets) {
      if (now() - t0 > LO.slice) { yield; t0 = now(); }
      const cx = (c.lo[0] + c.hi[0]) / 2, cz = (c.lo[2] + c.hi[2]) / 2;
      const over = inOutline(fr, cx, cz), gy = over ? y0 + lay.fill : physics && physics.groundY ? physics.groundY(cx, c.lo[1] + 0.3, cz) : y0;
      // what stands on the ground (or on a roof next door) stays, unless it is tall, fixed to this house's wall and
      // close by it: a door frame, a downpipe, a canopy on posts, a window cage down to the ground
      const stands = Number.isFinite(gy) && c.lo[1] - gy < LO.ground;
      if (stands && ((over && nearWall(fr, cx, cz).d > LO.wall) || c.hi[1] - c.lo[1] < LO.stand || Math.max(c.hi[0] - c.lo[0], c.hi[2] - c.lo[2]) > LO.size)) continue;
      // (what lies over the house, wholly above its tallest stub, was carried by it: its roof, whose corners overhang)
      if (!stands && over && c.lo[1] > y0 + lay.top - 0.05) { c.goes = true; gone.push(c); continue; }
      // (only a piece of modest size goes because it hangs on another; the house's own may be any size: its roof)
      if (!stands && Math.max(c.hi[0] - c.lo[0], c.hi[2] - c.lo[2]) <= LO.size && c.hi[1] - c.lo[1] <= LO.tall) cand.push(c);
      if (c.hi[0] < e.minX - m || c.lo[0] > e.maxX + m || c.hi[2] < e.minZ - m || c.lo[2] > e.maxZ + m) continue;
      let dMine = Infinity, dFar = 0, dOther = Infinity, held = 0, up = 0, sky = 0;
      c.each((x, y, z) => {
        const w = nearWall(fr, x, z), ins = inOutline(fr, x, z), d = ins ? 0 : w.d;
        if (d < dMine) { dMine = d; sky = skyAt(lay.walls[w.k], w.u); }
        if (d > dFar) dFar = d;
        if (d > LO.touch + 0.08) return;
        held++;
        if (ins && w.d > HS.inward ? y > y0 + lay.fill + 0.05 : y > y0 + skyAt(lay.walls[w.k], w.u) - 0.02) up++;
      });
      if (dMine > LO.touch || (stands ? dFar > LO.near || c.hi[1] < y0 + sky + LO.clear : up * 2 < held)) continue;
      if (dMine > 0.02 && (O.frames.length || O.boxes.length)) { c.each((x, y, z) => { const d = other(x, y, z); if (d < dOther) dOther = d; }); if (dOther < dMine - 0.05) continue; }
      c.goes = true; gone.push(c);
    }
    for (let pass = 0, grew = true; grew && pass < 4; pass++) {
      grew = false;
      for (const c of cand) if (!c.goes && gone.some((q) => meet(q, c, LO.join))) { c.goes = true; gone.push(c); grew = true; }
    }
    return gone;
  };
  return { box, pick };
}

// ---------------------------------------------------------------- holes knocked through its wall
// A blast that does not bring the house down knocks a hole through the wall it struck: the drawn wall is cut in
// a ragged outline and a dark room shows behind it. The house stays solid (nothing here collides), so the hole
// needs no record of its own: every client derives it from the wound's (src/struct_fire.js).
// -> { k (the frame), rect [u0, u1, v0, v1] m in that frame, ring, parts, seed } or null
export function breachOf(b, wd) {
  const HB = S.block.house.hole;
  if (!b.frames || !wd || wd.src !== 1 || wd.level < HB.level) return null;
  const c = b.c, x = wd.face < 2 ? (wd.face ? c.maxX : c.minX) : c.minX + wd.u, z = wd.face < 2 ? c.minZ + wd.u : (wd.face === 3 ? c.maxZ : c.minZ);
  const w = nearWall(b.frames, x, z), F = b.frames[w.k], [hw, hh] = HB.size, r2 = (v) => Math.round(v * 100) / 100;
  if (F.len < hw + 2 * HB.edge || b.H < hh + HB.edge + HB.sill) return null;
  const u = Math.max(hw / 2 + HB.edge, Math.min(F.len - hw / 2 - HB.edge, w.u)), v = Math.max(hh / 2 + HB.sill, Math.min(b.H - hh / 2 - HB.edge, wd.v));
  const rect = [u - hw / 2, u + hw / 2, v - hh / 2, v + hh / 2].map(r2), sh = holeShape(rect, F.len, b.H, wd.seed & 0x7fff, HB.jag, false, b.cls === 'wood' ? S.teeth.wood : HB.teeth);
  return { k: w.k, rect, ring: sh.ring, parts: sh.parts, seed: wd.seed & 0x7fff };
}
// the convex regions that cut it out of the drawn wall (as housePrisms; the first carries the whole hole's box)
export function breachPrisms(b, br, fresh = true) {
  const HB = S.block.house.hole, F = b.frames[br.k], y0 = b.c.minY, uo = F.ux * F.ox + F.uz * F.oz, no = F.nx * F.ox + F.nz * F.oz;
  const boxOf = (o) => {
    const xs = [], ys = o.map((p) => y0 + p[1]), zs = [];
    for (const p of o) for (const d of [-HB.depth, S.slab]) { xs.push(F.ox + F.ux * p[0] + F.nx * d); zs.push(F.oz + F.uz * p[0] + F.nz * d); }
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
  };
  return br.parts.map((o, k) => {
    const planes = [[F.nx, 0, F.nz, S.slab + no], [-F.nx, 0, -F.nz, HB.depth - no]];
    for (let i = 0; i < o.length; i++) {
      const a = o[i], e = o[(i + 1) % o.length], eu = e[0] - a[0], ev = e[1] - a[1], l = Math.hypot(eu, ev);
      if (l < 1e-6) continue;
      const nu = ev / l, nv = -eu / l;
      planes.push([F.ux * nu, nv, F.uz * nu, nu * (a[0] + uo) + nv * (a[1] + y0)]);
    }
    return { planes, box: boxOf(k ? o : br.ring), fresh, sub: k > 0 };
  });
}
// is the world point in one of the house's holes?
export function inBreach(b, x, y, z) {
  for (const br of b.breaches || []) {
    const F = b.frames[br.k], d = (x - F.ox) * F.nx + (z - F.oz) * F.nz;
    if (d > -S.block.house.hole.depth - 0.2 && d < S.slab + 0.15 && inRing(br.ring, (x - F.ox) * F.ux + (z - F.oz) * F.uz, y - b.c.minY)) return true;
  }
  return false;
}
