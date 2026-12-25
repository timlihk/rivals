// The houses of Nam Wai: every building of the play area drawn as a New Territories village house from
// its own OpenStreetMap footprint and tags (src/namwai_look.js), with its colliders. Walls follow the true
// footprint polygon, reach down to the lowest ground under them, and carry windows, balconies, gates,
// air-conditioners, parapets, roof tanks and drain pipes. Three houses get an external stair to a
// walkable roof, two get an open ground-floor garage, every other house is a solid block.
import { nwHash as hashOf, extent } from './namwai_geo.js';
import { NW_GAME as G } from './namwai_config.js';
import { lookOf } from './namwai_look.js';
import { namwaiWindowMat } from './namwai_materials.js';
import { dressMaterials, dressAC, dressHouse, doorColliders, dressWires, Washing } from './namwai_dress.js';
import { nwConc, nwRoof } from './namwai_mats.js';
import { floraOf } from './namwai_flora.js';
import { villageAC } from './namwai_village.js';
import { planWindows, wallRound, wallRange } from './namwai_house_walls.js';
import { Batches, VAR, FILM_KIND, SHEET_KIND } from './namwai_pack.js';
import { HOUSE, PLASTER, TILES, BRICKS, ROOFS, FRAMES, GATES, TANKS, CONCRETE, RECESS, DOORS, AC_BODY, PIPE, FACADE, OWN } from './namwai_house_tune.js';
import { P, framesOf, fbox, slopeWall, flat, apexRoof, clamp, pickOf, aabbOf, groundY, groundRange, edgeGround, frontFrame, frontU, pitchOf, pitchRoof } from './namwai_frames.js';
import { addColliders } from './namwai_house_cover.js';
import { placeStair, buildStair, stairGuard, stairTreads, buildGarage } from './namwai_house_stair.js';
import { drawWindow, drawGate, drawDoor, drawBalcony, drawTank, drawRoofClutter } from './namwai_house_parts.js';
import { styleOf, wallOf, wallRelief, downpipe, overflow, splitUnit, frontServices, sheet, film } from './namwai_facade.js';

// ------------------------------------------------------------------ materials
// The few materials that keep a mesh of their own, and the old paint names as faces of the packed batches.
function houseMaterials(M) {
  const m = { concrete: nwConc(CONCRETE), glass: namwaiWindowMat(M) };
  for (const r of ROOFS) m['roof_' + r.key] = nwRoof(r.rgb);
  return Object.assign(m, dressMaterials());
}
const PLASTIC = [[0.44, 0.13, 0.10], [0.13, 0.22, 0.38], [0.66, 0.64, 0.57], [0.56, 0.43, 0.14]]; // sun-faded, not toy colours
function aliases() {
  const a = { recess: ['pkplaster', RECESS, VAR.matte], ac: ['pkplaster', AC_BODY, VAR.plastic], pipe: ['pkplaster', PIPE, VAR.plastic],
    pot: ['pkplaster', [0.55, 0.27, 0.16], VAR.matte], cloth: ['pkplaster', [0.72, 0.34, 0.30], VAR.matte],
    stain: ['pkfilm', FILM_KIND.dirt], rust: ['pkfilm', FILM_KIND.rust], awning: ['pksheet', SHEET_KIND.corr + 1] };
  for (const p of PLASTER) a['plaster_' + p.key] = ['pkplaster', p.rgb, VAR.wall];
  for (const [i, t] of TILES.entries()) a['tile_' + t.key] = ['pktile', t.rgb, i % 2];
  for (const b of BRICKS) a['brick_' + b.key] = ['pkbrick', b.rgb, 0];
  DOORS.forEach((d, i) => { a['door' + i] = ['pkplaster', d, VAR.skirt]; });
  for (const f of FRAMES) a['frame_' + f.key] = ['pkplaster', f.rgb, f.key === 'alu' ? VAR.alu : VAR.steel];
  for (const g of GATES) a['gate_' + g.key] = ['pkplaster', g.rgb, VAR.steel];
  for (const t of TANKS) a['tank_' + t.key] = ['pkplaster', t.rgb, t.key === 'steel' ? VAR.alu : VAR.plastic];
  PLASTIC.forEach((rgb, i) => { a['pl' + i] = ['pkplaster', rgb, VAR.plastic]; });
  for (let i = 0; i < 3; i++) a['awn' + i] = ['pksheet', i];
  return a;
}

// ------------------------------------------------------------------ the house
// Everything decided before a house is drawn: its look, the storey floors, the door side, the open sides
// of a garage and the roof stair. All houses are planned before any is drawn, so that no house's cover
// reaches over a neighbour's stair.
function planHouse(c, h) {
  const { L } = c, own = OWN[h.osm], look = own && own.finish ? { ...lookOf(h), wall: { finish: own.finish, key: 'own', rgb: own.calm } } : lookOf(h), frames = framesOf(h), seed = h.osm || h.id || 0;
  const isGarage = G.openHouses.includes(h.osm);
  const ground = groundRange(L, h), yBot = Math.min(h.lowY, h.baseY, ground[0]) - HOUSE.deep;
  // storey floor lines; an open garage's ground storey is as tall as the ground under it needs
  const floors = [], storeys = look.storeys, sh = look.storeyH, base = h.front ? h.baseY : Math.max(h.baseY, ground[1]);
  let y = base, ceil = 0;
  if (isGarage) {
    ceil = Math.max(base + sh - HOUSE.slab, ground[1] + HOUSE.garage.clear + 0.05);
    floors.push(base); y = ceil + HOUSE.slab;
    for (let k = 1; k < storeys; k++) { floors.push(y); y += sh; }
  } else for (let k = 0; k < storeys; k++) { floors.push(y); y += sh; }
  const roofTop = y, front = frontFrame(frames, h.front);
  const stair = G.stairHouses.includes(h.osm) ? placeStair(c, h, frames, roofTop, front) : null;
  const open = isGarage ? [front, frames.find((F) => F.nx * front.nx + F.nz * front.nz < -0.7)] : [];
  return { look, frames, seed, ground, yBot, floors, ceil, roofTop, front, stair, open, isGarage, style: styleOf(look, seed, OWN[h.osm]), own: OWN[h.osm] };
}

const isOpenFront = (open, front) => open.includes(front);
function buildHouse(c, h, p) {
  const { L, q, B } = c, { look, frames, seed, ground, yBot, floors, ceil, roofTop, front, stair, open, isGarage, style } = p;
  const storeys = look.storeys, ph = look.parapet, F0 = HOUSE.gate;
  c.perHouse = 0; c.style = style; B.age = style.age; B.at(h.cx, h.cz);
  c.tops.set(h, roofTop + ph);

  const wins = planWindows({ frames, front, open, storeys, floors, roofTop, look, seed, groundOf: (F) => edgeGround(L, F) });
  // the doors of the front: [{ uc, w, y0 }] (barred gates, or the one plain door of an outbuilding)
  const doors = [];
  if (!open.includes(front)) {
    if (look.ground.key !== 'plain') {
      const w = Math.min(F0.w, front.len - 1.0);
      const lo = w / 2 + 0.4, hi = front.len - w / 2 - 0.4, far = (u) => { const q0 = P(front, u, 0, 0); return Math.hypot(q0[0] - p.own.doorNear[0], q0[2] - p.own.doorNear[1]); };
      for (const uc of look.bays > 1 ? [front.len * 0.27, front.len * 0.73] : [p.own && p.own.doorNear ? (far(lo) < far(hi) ? lo : hi) : clamp(frontU(front, h.front), lo, hi)]) {
        const q0 = P(front, uc, 0.4, 0);
        doors.push({ uc, w, y0: Math.max(floors[0], groundY(L, q0[0], q0[2])) });
      }
    } else if (front.len > HOUSE.door.w + 0.6) {
      const D = HOUSE.door, uc = clamp(frontU(front, h.front), D.w / 2 + 0.3, front.len - D.w / 2 - 0.3), q0 = P(front, uc, 0.4, 0);
      doors.push({ uc, w: D.w, y0: Math.max(floors[0], groundY(L, q0[0], q0[2])), plain: true });
    }
  }

  // walls round their openings, plinth, slab bands, cornice, and the parapet with its coping
  const pitch = look.roof.form === 'slope' ? pitchOf(frames, look.roof.dir) : null, coping = B.paint(style.band.rgb, VAR.cement);
  for (const F of frames) {
    const isFront = F === front, isOpen = open.includes(F), y0 = isOpen ? ceil : yBot, wall = wallOf(c, look, style, isFront);
    if (pitch) slopeWall(wall, F, y0, roofTop + pitch.at(F.ox, F.oz), roofTop + pitch.at(F.ox + F.ux * F.len, F.oz + F.uz * F.len));
    else {
      const holes = wins.get(F).map((w) => [w.u - w.st.w / 2, w.u + w.st.w / 2, w.y, w.y + w.st.h]);
      if (isFront) for (const d of doors) if (!d.plain) holes.push([d.uc - d.w / 2, d.uc + d.w / 2, d.y0, d.y0 + F0.h]);
      const dado = isFront && style.dado && !isOpen ? (style.dado.full && storeys > 1 ? floors[1] - FACADE.bandH : floors[0] + FACADE.dado.h) : 0;
      if (dado) { wallRange(fbox, B.tile(style.dado.rgb, style.dado.v), F, y0, dado, holes); wallRange(fbox, wall, F, dado, roofTop, holes); }
      else wallRound(fbox, wall, F, y0, roofTop, holes);
    }
    if (!isOpen && !(stair && stair.F === F)) {
      const d = isFront && doors.length ? [Math.min(...doors.map((x) => x.uc - x.w / 2)) - 0.25, Math.max(...doors.map((x) => x.uc + x.w / 2)) + 0.25] : null;
      wallRelief(c, F, style, p, d, isFront);
    }
    const segs = stair && stair.F === F ? stair.gap : [[0, F.len]];
    for (const [a, b] of segs) if (b - a > 0.05) {
      fbox(wall, F, a, b, -HOUSE.parapetT, 0, roofTop, roofTop + ph, 'toirl');
      fbox(coping, F, a, b, -HOUSE.parapetT - 0.04, 0.05, roofTop + ph, roofTop + ph + 0.08, 'toib');
      if (style.roofTrim !== 'none' && !(stair && stair.F === F) && b - a > 1.2) {
        if (style.roofTrim === 'slabTrim') {
          fbox(coping, F, a - 0.06, b + 0.06, 0, 0.26, roofTop + ph - 0.16, roofTop + ph + 0.05, 'tobrl');
        } else {
          const cap = style.roofTrim === 'capRed', yw = roofTop + ph + 0.04, yl = roofTop + ph - (cap ? 0.24 : 0.80), out = cap ? 0.28 : 0.64;
          sheet(c, style.eaveSkirt, F, a - 0.06, b + 0.06, 0.052, yw, out, yl);
          fbox(c.B.paint([0.93, 0.92, 0.89], VAR.cement), F, a - 0.06, b + 0.06, out - 0.025, out + 0.015, yl - 0.06, yl + 0.01, 'obrl');
          film(c, FILM_KIND.shade, F, a, b, yw, yw - (cap ? 0.38 : 0.85));
        }
      }
    }
  }
  const hasPitched = style.pitchedRed && !stair && !isGarage;
  if (look.roof.form === 'apex') apexRoof(B.paint(look.roof.rgb, VAR.matte), h.pts, roofTop, look.roof.h);
  else if (pitch) pitchRoof(B.paint(look.roof.rgb, VAR.matte), h.pts, roofTop, pitch);
  else flat(q('roof_' + (look.roof.key === 'green' ? 'green' : 'screed')), h.pts, roofTop, true);
  if (hasPitched) {
    const eaveY = roofTop + ph + 0.02, ridgeY = eaveY + 1.45, longF = frames.reduce((a, b) => (a.len > b.len ? a : b));
    const tRoof = B.sheet(style.eaveSkirt || SHEET_KIND.tileRed), fasc = B.paint([0.93, 0.92, 0.89], VAR.cement);
    const rx = longF.ux, rz = longF.uz, nx = longF.nx, nz = longF.nz;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const pt of h.pts) {
      const u = (pt[0] - h.cx) * rx + (pt[1] - h.cz) * rz, v = (pt[0] - h.cx) * nx + (pt[1] - h.cz) * nz;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const rInset = Math.min((u1 - u0) * 0.25, (v1 - v0) * 0.45);
    const Wp = (u, v, y) => [h.cx + rx * u + nx * v, y, h.cz + rz * u + nz * v];
    const rA = Wp(u0 + rInset, (v0 + v1) / 2, ridgeY), rB = Wp(u1 - rInset, (v0 + v1) / 2, ridgeY);
    const c00 = Wp(u0 - 0.5, v0 - 0.5, eaveY), c10 = Wp(u1 + 0.5, v0 - 0.5, eaveY), c11 = Wp(u1 + 0.5, v1 + 0.5, eaveY), c01 = Wp(u0 - 0.5, v1 + 0.5, eaveY);
    tRoof.quad(c00, c10, rB, rA, [-nx * 0.4, 0.9, -nz * 0.4], 0, 1, u1 - u0 + 1, 0);
    tRoof.quad(c11, c01, rA, rB, [nx * 0.4, 0.9, nz * 0.4], 0, 1, u1 - u0 + 1, 0);
    tRoof.quad(c10, c11, rB, rB, [rx * 0.4, 0.9, rz * 0.4], 0, 1, v1 - v0 + 1, 0);
    tRoof.quad(c01, c00, rA, rA, [-rx * 0.4, 0.9, -rz * 0.4], 0, 1, v1 - v0 + 1, 0);
    const vMid = (v0 + v1) / 2;
    fasc.quad(Wp(u0 + rInset, vMid - 0.16, ridgeY - 0.04), Wp(u1 - rInset, vMid - 0.16, ridgeY - 0.04), Wp(u1 - rInset, vMid, ridgeY + 0.04), Wp(u0 + rInset, vMid, ridgeY + 0.04), [-nx * 0.45, 0.89, -nz * 0.45], 0, 0, 1, 1);
    fasc.quad(Wp(u1 - rInset, vMid + 0.16, ridgeY - 0.04), Wp(u0 + rInset, vMid + 0.16, ridgeY - 0.04), Wp(u0 + rInset, vMid, ridgeY + 0.04), Wp(u1 - rInset, vMid, ridgeY + 0.04), [nx * 0.45, 0.89, nz * 0.45], 0, 0, 1, 1);
  }

  // windows, gates, balconies
  for (const F of frames) {
    const isFront = F === front, wall = wallOf(c, look, style, isFront);
    for (const w of wins.get(F)) drawWindow(c, F, w.u, w.y, w.st, w.wid, w.ground, w.hasHood, pitch ? 0 : HOUSE.reveal, wall);
    if (!isFront) {
      if (style.glassBlock && !open.includes(F) && !(stair && stair.F === F) && F.len > 4.5 && wins.get(F).length < 2) {
        const gb = B.paint([0.58, 0.68, 0.66], VAR.bglass), fr = q('frame_alu');
        for (let gi = 0; gi < 4; gi++) {
          const gu = F.len * 0.25 + (gi % 2) * 0.42, gy = floors[1] + 0.6 + Math.floor(gi / 2) * 0.42;
          fbox(gb, F, gu, gu + 0.30, 0, 0.02, gy, gy + 0.30, 'o');
          fbox(fr, F, gu - 0.02, gu + 0.32, 0, 0.025, gy - 0.02, gy, 'ob');
        }
      }
      continue;
    }
    for (let k = 1; k < storeys; k++) if (look.balcony.floors.includes(k)) {
      const w = Math.min(HOUSE.balcony.maxW, F.len - 0.8), uc = look.bays > 1 ? F.len * (k === 1 ? 0.27 : 0.73) : F.len / 2;
      drawBalcony(c, F, uc, w, floors[k], wall, look.balcony.key === 'solid', k === storeys - 1);
    }
    for (const d of doors) {
      if (d.plain) drawDoor(c, F, d.uc, d.y0, pickOf(GATES, hashOf(seed, 91)).key);
      else drawGate(c, F, d.uc, d.w, d.y0, wall);
    }
    frontServices(c, F, style, p, doors);
  }

  // air-conditioners with brackets, drain pipes, roof tank and rooftop clutter
  const sides = frames.filter((F) => F !== front && F.len > 2.4), acBoxes = [];
  for (let i = 0; i < look.clutter.ac && sides.length; i++) {
    const F = pickOf(sides, hashOf(seed, 20 + i)), k = 1 + (i % Math.max(1, storeys - 1));
    if (k >= storeys) continue;
    const A = HOUSE.ac, u = 0.8 + hashOf(seed, 30 + i) * (F.len - 1.6), y = floors[k] + 1.95;
    acBoxes.push({ fi: F.i, u0: u - A.w / 2, u1: u + A.w / 2, y0: y - 0.08, y1: y + A.h });
    if (!villageAC(c.b, F, u, y, A, seed + i, c.acScans)) { // the scanned unit where the pack is in, else the drawn box
      fbox(q('ac'), F, u - A.w / 2, u + A.w / 2, A.out, A.out + A.d, y, y + A.h, 'toirl');
      fbox(q('frame_dark'), F, u - A.w / 2 + 0.06, u + 0.08, A.out + A.d, A.out + A.d + 0.015, y + 0.06, y + A.h - 0.06, 'o');
    }
    fbox(q('frame_alu'), F, u - A.w / 2 + 0.04, u - A.w / 2 + 0.09, 0, A.out + A.d, y - 0.06, y, 'toirl');
    fbox(q('frame_alu'), F, u + A.w / 2 - 0.09, u + A.w / 2 - 0.04, 0, A.out + A.d, y - 0.06, y, 'toirl');
    dressAC(c, F, u, y - 0.06, A.w, seed + i);
  }
  for (let i = 0; i < look.clutter.pipes; i++) {
    const F = pickOf(frames, hashOf(seed, 40 + i));
    if (!open.includes(F) && !(stair && stair.F === F)) downpipe(c, F, i ? F.len - 0.3 : 0.3, style, p);
  }
  // overflow stubs through the parapet, and split units on the side walls
  if (style.overflow) for (const F of sides) if (!open.includes(F) && hashOf(seed, 140 + F.i) < 0.6) overflow(c, F, F.len * (0.25 + 0.5 * hashOf(seed, 150 + F.i)), roofTop + 0.06, style);
  for (let i = 0; i < style.split && sides.length; i++) {
    const F = pickOf(sides, hashOf(seed, 160 + i)), k = Math.min(storeys - 1, 1 + (i % 2));
    if (k < 1 || open.includes(F) || (stair && stair.F === F)) continue;
    const su = 0.8 + hashOf(seed, 170 + i) * (F.len - 1.6), sy = floors[k] + 0.25, sp = FACADE.split;
    acBoxes.push({ fi: F.i, u0: su - sp.w / 2, u1: su + sp.w / 2, y0: sy - 0.3, y1: sy + sp.h });
    splitUnit(c, F, su, sy, style, seed + i);
  }
  if (look.clutter.tank !== 'none' && !hasPitched) {
    const key = pickOf(TANKS, hashOf(seed, 50)).key;
    for (const F of frames) if (drawTank(c, h, F, roofTop, look.clutter.tank, key)) break;
  }
  if (look.roof.form === 'flat' && !hasPitched) drawRoofClutter(c, h, frames, roofTop, look, wallOf(c, look, style, false), stair, seed);
  if (!isGarage) dressHouse(c, frames.filter((F) => !open.includes(F) && !(stair && stair.F === F)), isOpenFront(open, front) ? null : front, floors, storeys, seed, c.L.houses.indexOf(h), roofTop, acBoxes);
  if (!isGarage && !isOpenFront(open, front) && front.len > 3) doorColliders(c, front, seed);

  if (isGarage) { buildGarage(c, h, p); c.garages.push({ osm: h.osm, floorY: floors[0], ceil, roofTop, open: open.map((F) => F.i) }); }
  if (stair) { buildStair(c, stair, roofTop, yBot); c.stairs.push({ osm: h.osm, steps: stair.n, footY: stair.footY, roofTop, edge: stair.F.i, dir: stair.dir, uTop: stair.uTop, uFoot: stair.uFoot, treads: stairTreads(stair, roofTop) }); }
  addColliders(c, h, p);
  c.counts.push({ osm: h.osm, cls: look.cls, area: Math.round(h.area), colliders: c.perHouse, stair: stair ? stair.n : 0, garage: isGarage });
}

// ------------------------------------------------------------------ entry
// L: the layout of src/namwai_layout.js. Adds every house of the play area to WorldBuilder b.
// -> { colliders, stairs: [{ osm, steps, footY, roofTop }], garages: [{ osm, floorY, ceil }] }
export function buildHouses(b, M, L) {
  const stairs = [], garages = [];
  const B = new Batches({ mats: houseMaterials(M) }, aliases());
  const c = {
    b, L, B, acScans: { n: 0 }, q: (name) => B.q(name), bounds: L.bounds, washing: new Washing(), flora: floraOf(L),
    lanes: L.corridors.map((cor, i) => ({ pts: cor.pts, width: cor.width, invented: !!(L.routes[i] && L.routes[i].invented), box: aabbOf(cor.pts) })), colliders: 0, perHouse: 0, counts: [], stairs, garages, stairGuards: [], tops: new Map(),
    flights: L.ground.flights.map((f) => ({ x0: f.x0 - HOUSE.laneClear, x1: f.x1 + HOUSE.laneClear, z0: f.z0 - HOUSE.laneClear, z1: f.z1 + HOUSE.laneClear })),
    lanesNear: (h) => { const e = extent(h.pts); return c.lanes.filter((cor) => cor.box[2] > e.x0 - 3 && cor.box[0] < e.x1 + 3 && cor.box[3] > e.z0 - 3 && cor.box[1] < e.z1 + 3); },
  };
  const plans = L.houses.map((h) => planHouse(c, h));
  for (const p of plans) if (p.stair) c.stairGuards.push(stairGuard(p.stair));

  for (let i = 0; i < L.houses.length; i++) buildHouse(c, L.houses[i], plans[i]);
  dressWires(c, L.houses, c.tops);
  B.flush(b);
  c.washing.flush(b);
  return { colliders: c.colliders, counts: c.counts, stairs, garages, tops: c.tops };
}
