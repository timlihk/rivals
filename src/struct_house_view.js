// What a collapsed house looks like beyond the cut (src/struct_house.js houseLayout, housePrisms): along each
// wall's broken line its section (as thick as the wall, lower towards the inside), the inside face of what
// stands, the coat knocked off the outside below the break and loose masonry on top; inside, rubble up to the
// heap's height with pieces of the roof slab lying and leaning in it, bricks and plates on and round it.
// houseSoup(b, lay, seed, colourOf) -> { G (a triangle soup, src/struct_geo.js), out(x, y, z) (where each of its
// points reads its light: src/struct_mat.js aOut) }. Drawn only: nothing here collides.
import { STRUCT as S } from './config_struct.js';
import { makeRnd } from './struct_math.js';
import { soup, rock, plate, lumpOf, rod, lining, KIND, madeOf } from './struct_geo.js';
import { inOutline, nearWall, skyAt } from './struct_house.js';

const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const at = (F, u, v, y) => [F.ox + F.ux * u + F.nx * v, y, F.oz + F.uz * u + F.nz * v];
function quad(G, p, q, r, s, col, kind) {
  const k = G.kind.length;
  for (const v of [p, q, r, s]) { G.pos.push(v[0], v[1], v[2]); G.col.push(col[0], col[1], col[2]); G.kind.push(kind); }
  G.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
}

// the broken walls
function walls(G, b, lay, rnd, colour, core) {
  const V = S.block.house.view, T = S.block.house.wallT, y0 = b.c.minY, floor = y0 + lay.fill - 0.15;
  for (const w of lay.walls) {
    const F = w.F, s = w.sky, drop = s.map(() => 0.02 + rnd() * 0.12), band = s.map((p) => V.band[0] + (V.band[1] - V.band[0]) * (0.5 + 0.5 * Math.sin(p[0] * V.wave + F.ox)) * (0.5 + rnd() * 0.5));
    for (let i = 1; i < s.length; i++) {
      const [ua, va] = s[i - 1], [ue, ve] = s[i];
      if (Math.max(va, ve) <= lay.fill + 0.03 || ue - ua < 1e-4) continue;
      const ya = y0 + Math.max(va, 0), ye = y0 + Math.max(ve, 0);
      // its section, and the inside face under it
      quad(G, at(F, ua, 0, ya), at(F, ue, 0, ye), at(F, ue, -T, ye - drop[i]), at(F, ua, -T, ya - drop[i - 1]), colour(0.8 + rnd() * 0.3), core);
      quad(G, at(F, ua, -T, ya - drop[i - 1]), at(F, ue, -T, ye - drop[i]), at(F, ue, -T, Math.min(floor, ye - drop[i])), at(F, ua, -T, Math.min(floor, ya - drop[i - 1])), colour(0.62 + rnd() * 0.14, 'coat'), KIND.coat);
      // the coat off the outside, in a band of uneven width
      if (Math.min(va, ve) > 0.3) quad(G, at(F, ua, V.proud, ya), at(F, ue, V.proud, ye), at(F, ue, V.proud, Math.max(y0, ye - band[i])), at(F, ua, V.proud, Math.max(y0, ya - band[i - 1])), colour(0.85 + rnd() * 0.25, 'brick'), core);
      // loose masonry lying on the break
      if (rnd() < V.crown) {
        const size = 0.06 + rnd() * 0.1, t = rnd(), u = ua + (ue - ua) * t;
        rock(G, at(F, u, -T * (0.2 + rnd() * 0.6), ya + (ye - ya) * t + size * 0.2), [size * 1.4, size * (0.5 + rnd() * 0.4), size], rnd, colour(0.75 + rnd() * 0.4), core === KIND.concrete ? core : KIND.lump);
      }
    }
  }
}

// the rubble inside: a surface over a grid, kept inside the walls that stand, running out past those that are down
function heap(G, b, lay, rnd, colour) {
  const HS = S.block.house, HP = S.heap, e = b.ext, y0 = b.c.minY, cell = S.rubbleCell, noise = S.rubbleNoise, skirt = lay.core ? HS.view.skirt : 0;
  const x0 = e.minX - skirt, z0 = e.minZ - skirt, nx = Math.max(2, Math.round((e.maxX - e.minX + 2 * skirt) / cell)), nz = Math.max(2, Math.round((e.maxZ - e.minZ + 2 * skirt) / cell));
  const dx = (e.maxX - e.minX + 2 * skirt) / nx, dz = (e.maxZ - e.minZ + 2 * skirt) / nz, base = G.kind.length, edge = new Uint8Array((nx + 1) * (nz + 1)), keep = HS.wallT * 0.6;
  const heights = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    let x = x0 + dx * i + (rnd() - 0.5) * 0.5 * dx, z = z0 + dz * j + (rnd() - 0.5) * 0.5 * dz;
    const w = nearWall(b.frames, x, z), inside = inOutline(b.frames, x, z), d = inside ? w.d : -w.d, F = b.frames[w.k], k = j * (nx + 1) + i;
    const stands = skyAt(lay.walls[w.k], w.u) > lay.fill + 0.05;
    let y = lay.fill + (rnd() - 0.5) * 2 * noise + (lay.core ? lay.core.rise * smooth(lay.core.from - 0.45, lay.core.from + 0.15, d) : 0);
    if (d < keep && (stands || !skirt)) { // against a standing wall: it ends in the wall's thickness
      edge[k] = 1; x = F.ox + F.ux * w.u - F.nx * keep; z = F.oz + F.uz * w.u - F.nz * keep;
    } else if (d < keep) { const up = smooth(-skirt * 0.8, HP.edge, d + (rnd() - 0.5) * 0.3); y = up > 0.02 ? y * up : -0.07; if (up <= 0.02) edge[k] = 2; }
    heights[k] = Math.max(-0.07, y);
    const col = colour(0.5 + 0.3 * Math.min(1, Math.max(0, y) / 0.25) + rnd() * 0.12, 'dust');
    G.pos.push(x, y0 + heights[k], z); G.col.push(col[0], col[1], col[2]); G.kind.push(KIND.rubble);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, d = a + 1, f = a + nx + 2, g = a + nx + 1;
    if (edge[a] && edge[d] && edge[f] && edge[g]) continue; // nothing lies there
    if ((i + j) & 1) G.idx.push(base + a, base + g, base + d, base + d, base + g, base + f); else G.idx.push(base + a, base + g, base + f, base + a, base + f, base + d);
  }
  const top = (x, z) => { const i = Math.round((x - x0) / dx), j = Math.round((z - z0) / dz); return i < 0 || j < 0 || i > nx || j > nz ? 0 : Math.max(0, heights[j * (nx + 1) + i]); };
  return top;
}

export function houseSoup(b, lay, seed, colourOf) {
  const G = soup(), rnd = makeRnd(seed * 31 + 5), HS = S.block.house, V = HS.view, c = b.c, y0 = c.minY, e = b.ext, [core, coat] = madeOf(b.cls);
  const colour = (dark, of) => colourOf(rnd, dark, of), low = !!lay.core;
  walls(G, b, lay, rnd, colour, core);
  const top = heap(G, b, lay, rnd, colour);
  // a point inside the outline at least `room` m from every wall (null when none is found)
  const spot = (room) => {
    for (let i = 0; i < 24; i++) { const x = e.minX + (e.maxX - e.minX) * rnd(), z = e.minZ + (e.maxZ - e.minZ) * rnd(); if (inOutline(b.frames, x, z)) { const w = nearWall(b.frames, x, z); if (w.d >= room) return [x, z, w]; } }
    return null;
  };
  // pieces of the roof slab: large, leaning where walls still stand, lying nearly flat on a heap
  const slabs = V.slabs[low ? 1 : 0], grey = (k) => S.look.concrete[0].map((v) => v * k);
  for (let i = 0; i < slabs; i++) {
    const p = spot(V.slabRoom);
    if (!p) continue;
    const [x, z, w] = p, len = Math.min(V.slab[1], Math.max(V.slab[0], w.d * 0.85)) * (0.75 + rnd() * 0.25), wid = len * (0.55 + rnd() * 0.35);
    const tilt = (rnd() < 0.5 ? -1 : 1) * (low ? 0.08 + rnd() * 0.2 : V.lean[0] + (V.lean[1] - V.lean[0]) * rnd());
    plate(G, [x, y0 + top(x, z) + Math.abs(Math.sin(tilt)) * wid * 0.6 + 0.04, z], [len, V.slabT, wid], rnd, grey(0.8 + rnd() * 0.25), KIND.concrete, rnd() * 6.283, tilt, grey(1.15 + rnd() * 0.2), KIND.coat);
    // its bars stand out of the broken edge
    for (let k = 0; k < 2; k++) {
      const a = rnd() * 6.283, r = len * 0.9, p0 = [x + Math.cos(a) * r, y0 + top(x, z) + 0.1 + rnd() * 0.3, z + Math.sin(a) * r], rust = S.lining.rust.map((v) => v * (0.7 + rnd() * 0.6));
      rod(G, p0, [p0[0] + Math.cos(a) * (0.15 + rnd() * 0.3), p0[1] + (rnd() - 0.4) * 0.3, p0[2] + Math.sin(a) * (0.15 + rnd() * 0.3)], S.lining.bar, rust);
    }
  }
  // pieces of wall with its coat on them, half buried
  const PL = S.plates, area = (e.maxX - e.minX) * (e.maxZ - e.minZ), plates = Math.min(PL.max * 2, Math.round(area * PL.perM2) + PL.min);
  for (let i = 0; i < plates; i++) {
    const p = spot(0.5);
    if (!p) continue;
    const [x, z] = p, len = PL.size[0] + (PL.size[1] - PL.size[0]) * rnd(), tilt = (rnd() < 0.5 ? -1 : 1) * (PL.tilt[0] + (PL.tilt[1] - PL.tilt[0]) * rnd());
    const half = [len, PL.thick[0] + (PL.thick[1] - PL.thick[0]) * rnd(), len * (0.45 + rnd() * 0.4)];
    plate(G, [x, y0 + top(x, z) + Math.abs(Math.sin(tilt)) * half[2] * 0.55 + half[1] * 0.4, z], half, rnd, colour(0.75 + rnd() * 0.3), core, rnd() * 6.283, tilt, coat >= 0 || b.tint ? colour(0.9 + rnd() * 0.25, 'coat') : null, KIND.coat);
  }
  // bricks and lumps on the heap, and out of the house where a wall is low
  const LU = S.lumps, n = Math.min(LU.max * 2, Math.round(area * LU.perM2));
  for (let i = 0; i < n; i++) {
    const x = e.minX - V.spill + (e.maxX - e.minX + 2 * V.spill) * rnd(), z = e.minZ - V.spill + (e.maxZ - e.minZ + 2 * V.spill) * rnd(), size = LU.size[0] + (LU.size[1] - LU.size[0]) * rnd() * rnd();
    const w = nearWall(b.frames, x, z), inside = inOutline(b.frames, x, z);
    if (inside ? w.d < HS.wallT + 0.05 : (w.d > V.spill || skyAt(lay.walls[w.k], w.u) > V.spillUnder)) continue;
    lumpOf(G, b.cls, [x, y0 + (inside ? top(x, z) : 0), z], size, rnd, colour, 0.2);
  }
  // inside, the baked light volume holds the house's solid dark: light is read above where its roof was;
  // outside, just above the ground
  const LO = S.ruinLight, roof = c.maxY + LO.up;
  const out = (x, y, z) => (inOutline(b.frames, x, z) || nearWall(b.frames, x, z).d < 0.05 ? [0, roof - y, 0] : [0, LO.up, 0]);
  return { G, out };
}

// a surface between four corners in cells about `cell` m, each corner shaded by shade(p) -> [r, g, b]
function sheet(G, a, b, c, d, cell, shade, kind) {
  const len = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), nu = Math.max(1, Math.round(len(a, b) / cell)), nv = Math.max(1, Math.round(len(a, d) / cell)), base = G.kind.length;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const s = i / nu, t = j / nv, p = [0, 1, 2].map((k) => (a[k] * (1 - s) + b[k] * s) * (1 - t) + (d[k] * (1 - s) + c[k] * s) * t), col = shade(p);
    G.pos.push(p[0], p[1], p[2]); G.col.push(col[0], col[1], col[2]); G.kind.push(kind);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = base + j * (nu + 1) + i; G.idx.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1); }
}

// how deep a room can lie behind the stretch u0..u1 of wall F before it leaves the outline (m, up to `max`)
export function roomDepth(frames, F, u0, u1, max) {
  let d = 0.2;
  for (; d + 0.2 <= max + 1e-9; d += 0.2) if (![u0 + 0.05, (u0 + u1) / 2, u1 - 0.05].every((u) => inOutline(frames, F.ox + F.ux * u - F.nx * (d + 0.2), F.oz + F.uz * u - F.nz * (d + 0.2)))) break;
  return d;
}

// The holes knocked through a standing house's walls (src/struct_house.js breachOf): the wall's broken section
// round each and the room behind it: floor, walls and ceiling lit only by what comes in at the hole (each corner
// of their cells is as bright as it sees the hole large and near), a door, a table and a cupboard, and what the
// blast threw in on the floor. The house stays solid: nothing here collides. -> { G, out } as houseSoup.
export function breachSoup(b, list, colourOf) {
  const G = soup(), HS = S.block.house, HB = HS.hole, T = HS.wallT, y0 = b.c.minY, rooms = [];
  for (const br of list) {
    const F = b.frames[br.k], rnd = makeRnd(br.seed * 40503 + 7), colour = (dark, of) => colourOf(rnd, dark, of);
    const P = (u, v, d) => [F.ox + F.ux * u + F.nx * d, y0 + v, F.oz + F.uz * u + F.nz * d];
    lining(G, br.ring, { at: P, L: F.len, H: b.H, v0: br.rect[2], flat: false, w0: -T, w1: 0, cls: b.cls, rnd, yaw: Math.atan2(-F.uz, F.ux), colour });
    const us = br.ring.map((p) => p[0]), vs = br.ring.map((p) => p[1]), m0 = Math.min(...us), m1 = Math.max(...us), n0 = Math.min(...vs), n1 = Math.max(...vs);
    const u0 = Math.max(0.3, m0 - HB.wide), u1 = Math.min(F.len - 0.3, m1 + HB.wide), depth = roomDepth(b.frames, F, u0, u1, HB.room + T), deep = depth > 1.2;
    const v0 = n0 < HB.low ? Math.min(HB.step, n0 - 0.05) : n0 - HB.under, v1 = Math.max(n1 + 0.12, Math.min(b.H - 0.12, v0 + HB.high)), d0 = -T - 0.01, d1 = -Math.max(T + 0.3, depth - 0.05);
    rooms.push({ F, u0, u1 });
    // the light of a point in the room: the hole seen from it (nearer and more squarely: brighter)
    const cu = (m0 + m1) / 2, cv = (n0 + n1) / 2, area = (m1 - m0) * (n1 - n0) * 0.7;
    const lit = (p) => {
      const du = (p[0] - F.ox) * F.ux + (p[2] - F.oz) * F.uz - cu, dv = p[1] - y0 - cv, dn = Math.max(0, -((p[0] - F.ox) * F.nx + (p[2] - F.oz) * F.nz) - T), r2 = du * du + dv * dv + dn * dn;
      return HB.dark + (1 - HB.dark) * Math.min(1, area * (0.25 + 0.75 * dn / Math.sqrt(r2 + 1e-4)) / (0.75 + 2.2 * r2));
    };
    const tone = (rgb, k = 1) => (p) => { const l = lit(p) * k * (0.92 + rnd() * 0.16); return [rgb[0] * l, rgb[1] * l, rgb[2] * l]; };
    const wall = tone(HB.wall), cell = HB.cell;
    // back, sides, ceiling, floor; the wall's own back round the hole (seen at a slant through it)
    sheet(G, P(u0, v0, d1), P(u1, v0, d1), P(u1, v1, d1), P(u0, v1, d1), cell, wall, KIND.coat);
    sheet(G, P(u0, v0, d0), P(u0, v0, d1), P(u0, v1, d1), P(u0, v1, d0), cell, wall, KIND.coat);
    sheet(G, P(u1, v0, d0), P(u1, v0, d1), P(u1, v1, d1), P(u1, v1, d0), cell, wall, KIND.coat);
    sheet(G, P(u0, v1, d0), P(u1, v1, d0), P(u1, v1, d1), P(u0, v1, d1), cell, tone(HB.ceil), KIND.coat);
    sheet(G, P(u0, v0, d0), P(u1, v0, d0), P(u1, v0, d1), P(u0, v0, d1), cell, tone(HB.floor), KIND.concrete);
    for (const [a0, a1, c0, c1] of [[u0, m0, v0, v1], [m1, u1, v0, v1], [m0, m1, v0, n0], [m0, m1, n1, v1]]) if (a1 - a0 > 0.01 && c1 - c0 > 0.01) sheet(G, P(a0, c0, d0), P(a1, c0, d0), P(a1, c1, d0), P(a0, c1, d0), cell, tone(HB.wall, 0.5), KIND.coat);
    // a box standing in the room (u, v, d ranges), each face its own light
    const box = (a0, a1, c0, c1, e0, e1, rgb, kind = KIND.wood) => {
      const sh = tone(rgb), q = (A, B, C, D) => sheet(G, A, B, C, D, 9, sh, kind);
      q(P(a0, c0, e0), P(a1, c0, e0), P(a1, c1, e0), P(a0, c1, e0)); q(P(a0, c0, e1), P(a1, c0, e1), P(a1, c1, e1), P(a0, c1, e1));
      q(P(a0, c0, e0), P(a0, c0, e1), P(a0, c1, e1), P(a0, c1, e0)); q(P(a1, c0, e0), P(a1, c0, e1), P(a1, c1, e1), P(a1, c1, e0));
      q(P(a0, c1, e0), P(a1, c1, e0), P(a1, c1, e1), P(a0, c1, e1));
    };
    const wood = HB.wood.map((v) => v * (0.8 + rnd() * 0.5)), W = u1 - u0;
    if (deep && W > 1.6 && v1 - v0 > 2.15) {
      // a door in the back wall, its frame round it
      const du = u0 + 0.25 + (W - 1.4) * rnd(), fr = wood.map((v) => v * 1.5);
      box(du, du + 0.82, v0, v0 + 2.0, d1, d1 + 0.035, wood);
      box(du - 0.07, du, v0, v0 + 2.07, d1, d1 + 0.05, fr); box(du + 0.82, du + 0.89, v0, v0 + 2.07, d1, d1 + 0.05, fr); box(du - 0.07, du + 0.89, v0 + 2.0, v0 + 2.07, d1, d1 + 0.05, fr);
    }
    if (deep && W > 2 && v1 - v0 > 1.9) {
      // a cupboard against one side wall, a table (pushed over by the blast on half of them) towards the other
      const left = rnd() < 0.5, cw = 0.42, cd = Math.min(1, -d1 - 0.9), c0 = d1 + 0.25 + rnd() * 0.3, cb = wood.map((v) => v * (0.7 + rnd() * 0.5));
      box(left ? u0 + 0.01 : u1 - cw, left ? u0 + cw : u1 - 0.01, v0, v0 + 1.5 + rnd() * 0.4, c0, c0 + cd, cb);
      const tu = left ? Math.min(u1 - 1.25, cu + 0.3 + rnd() * 0.4) : Math.max(u0 + 0.15, cu - 1.4 - rnd() * 0.4), td = d1 + 0.5 + rnd() * 0.5, tw = 1.1, tt = 0.6;
      if (tu > u0 + 0.1 && tu + tw < u1 - 0.1 && td + tt < -T - 0.5) {
        if (rnd() < 0.5) { box(tu, tu + tw, v0 + 0.7, v0 + 0.74, td, td + tt, wood); for (const [lu, ld] of [[tu + 0.04, td + 0.04], [tu + tw - 0.09, td + 0.04], [tu + 0.04, td + tt - 0.09], [tu + tw - 0.09, td + tt - 0.09]]) box(lu, lu + 0.05, v0, v0 + 0.7, ld, ld + 0.05, wood); }
        else { box(tu, tu + tw, v0, v0 + tt, td + 0.3, td + 0.34, wood); for (const [lu, lv] of [[tu + 0.04, v0 + 0.04], [tu + tw - 0.09, v0 + 0.04], [tu + 0.04, v0 + tt - 0.09], [tu + tw - 0.09, v0 + tt - 0.09]]) box(lu, lu + 0.05, lv, lv + 0.05, td + 0.34, td + 1.0, wood); }
      }
    }
    // what the blast threw in: thick under the hole, thinning into the room, with pieces of the wall's coat
    const reach = Math.min(1.5, -d1 - T - 0.15), dim = (p) => 0.35 + 0.65 * lit(p);
    for (let i = 0; i < 26; i++) {
      const t = rnd() * rnd(), at = P(m0 - 0.2 + (m1 - m0 + 0.4) * rnd(), v0, -T - 0.08 - t * reach), k = dim([at[0], at[1] + 0.3, at[2]]);
      lumpOf(G, b.cls, at, 0.05 + rnd() * 0.17 * (1 - t * 0.5), rnd, (dk, of) => colour(dk * k, of), 0.2);
    }
  }
  // the room lies where the baked light holds the house's solid: its light is read just outside the wall
  const out = (x, y, z) => {
    for (const { F, u0, u1 } of rooms) {
      const u = (x - F.ox) * F.ux + (z - F.oz) * F.uz, d = (x - F.ox) * F.nx + (z - F.oz) * F.nz;
      if (u > u0 - 0.6 && u < u1 + 0.6 && d < 0.6 && d > -HB.room - 1) return d > 0.02 ? [0, 0, 0] : [F.nx * (0.3 - d), 0, F.nz * (0.3 - d)];
    }
    return [0, 0, 0];
  };
  return { G, out };
}
