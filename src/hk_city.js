// The city of the Hong Kong Central map from OpenStreetMap footprints: every building and building part
// as a façade prism (one merged mesh, src/hk_facade.js) with the roof form and colours its tags ask for
// (src/hk_look.js, src/hk_roof.js), and collision boxes for the ones that stand in or on the edge of the
// play area. Buildings the map builds by hand (Prince's Building below its walkway level, the Statue
// Square shelters and low walls, the station entrance) are left out or cut here.
import { shopDress } from './hk_shops.js';
import * as THREE from 'three';
import { boxGeo } from './geo.js';
import { hkData, BF, extent, overlaps, rectCover, polyArea, pointInPoly } from './hk_data.js';
import { centralMaterial, addCladding } from './hk_cladding.js';
import { FacadeBatch, STYLE } from './hk_facade.js';
import { lookOf } from './hk_look.js';
import { addRoof } from './hk_roof.js';
import { HK_BOUNDS, HK_PRINCES, HK_LOOK, HK_GAME } from './hk_config.js';
import { shareGeo } from './hk_geo.js';

export { lookOf };

const inBox = (x, z, r) => x > r[0] && x < r[2] && z > r[1] && z < r[3];
const extentsOverlap = (a, b) => !(a.x1 < b.x0 || a.x0 > b.x1 || a.z1 < b.z0 || a.z0 > b.z1);
const centre = (pts) => { const e = extent(pts); return [(e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2]; };
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// What the map builds itself: 'skip' (left out), a lowest height to start the prism at, or null.
function customCut(bld) {
  const [cx, cz] = centre(bld.pts), B = HK_BOUNDS;
  const inPlay = cx > B.minX && cx < B.maxX && cz > B.minZ && cz < B.maxZ;
  if (inBox(cx, cz, HK_PRINCES.podium)) return { from: HK_PRINCES.l1Top };
  if (inPlay && (bld.flags & BF.roof)) return 'skip';                    // Statue Square shelters (hk_square.js)
  if (inPlay && bld.h <= 4 && !(bld.flags & BF.lowRise) && Math.abs(polyArea(bld.pts)) > 100) return 'skip'; // station entrance
  return null;
}

// Stamps a template BufferGeometry at (x, y, z) rotated around Y by ry into flat output arrays.
function stampTemplate(tpl, list) {
  if (!list.length) return null;
  const pA = tpl.attributes.position.array, nA = tpl.attributes.normal.array, uA = tpl.attributes.uv.array;
  const iA = tpl.index.array, vCount = tpl.attributes.position.count, iCount = iA.length;
  const pos = new Float32Array(list.length * vCount * 3);
  const nor = new Float32Array(list.length * vCount * 3);
  const uv = new Float32Array(list.length * vCount * 2);
  const idx = new (list.length * vCount > 65535 ? Uint32Array : Uint16Array)(list.length * iCount);
  for (let m = 0; m < list.length; m++) {
    const [x, y, z, ry] = list[m], cs = Math.cos(ry), sn = Math.sin(ry);
    const vOff = m * vCount, pOff = vOff * 3, uOff = vOff * 2, iOff = m * iCount;
    for (let k = 0; k < vCount; k++) {
      const k3 = k * 3, k2 = k * 2;
      const px = pA[k3], py = pA[k3 + 1], pz = pA[k3 + 2];
      pos[pOff + k3] = px * cs + pz * sn + x;
      pos[pOff + k3 + 1] = py + y;
      pos[pOff + k3 + 2] = -px * sn + pz * cs + z;
      const nx = nA[k3], ny = nA[k3 + 1], nz = nA[k3 + 2];
      nor[pOff + k3] = nx * cs + nz * sn;
      nor[pOff + k3 + 1] = ny;
      nor[pOff + k3 + 2] = -nx * sn + nz * cs;
      uv[uOff + k2] = uA[k2];
      uv[uOff + k2 + 1] = uA[k2 + 1];
    }
    for (let k = 0; k < iCount; k++) idx[iOff + k] = vOff + iA[k];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

// Older low-rise blocks near the play area: window air-conditioner units and blank projecting sign
// brackets (plain painted panels, no lettering), collected into lists for fast template stamping.
function collectFittings(bld, look, budget, units, panels) {
  const F = HK_LOOK.fittings, cw = polyArea(bld.pts) > 0, n = bld.pts.length;
  const floors = Math.floor((bld.h - bld.min) / look.floorH);
  for (let i = 0; i < n && budget.n > 0; i++) {
    const a = bld.pts[i], c = bld.pts[(i + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (L < 4) continue;
    const dx = (c[0] - a[0]) / L, dz = (c[1] - a[1]) / L, nx = cw ? dz : -dz, nz = cw ? -dx : dx;
    const bays = Math.floor(L / F.bay);
    for (let k = 0; k < bays && budget.n > 0; k++) {
      const t = (k + 0.5) * L / bays, x = a[0] + dx * t, z = a[1] + dz * t, ry = Math.atan2(-dz, dx);
      if (hash(bld.id * 31.7 + i * 7.3 + k) < F.signShare) {
        panels[Math.floor(hash(bld.id + k * 3.1) * 3) % 3].push([x + nx * 0.5, bld.min + F.signY, z + nz * 0.5, ry]);
        budget.n--;
      }
      for (let f = 1; f < floors && budget.n > 0; f++) {
        if (hash(bld.id * 17.1 + i * 3.7 + k * 1.9 + f * 5.3) > F.unitShare) continue;
        units.push([x + nx * 0.22, bld.min + f * look.floorH + 0.45, z + nz * 0.22, ry]);
        budget.n--;
      }
    }
  }
}

// Podium outline with parts standing on it (BF.podium): only the walls the parts leave free are drawn (a
// wall behind a tower would z-fight with the tower's own). The roof still covers the whole footprint; the
// parts hide the part of it they stand on.
function podiumWalls(batch, pts, y0, y1, look, parts) {
  const cw = polyArea(pts) > 0, rs = [STYLE.roof, look.s[1], look.s[2], look.s[3]];
  const wall = (a, dx, dz, t0, t1) => {
    if (t1 - t0 < 0.05) return;
    const ax = a[0] + dx * t0, az = a[1] + dz * t0, bx = a[0] + dx * t1, bz = a[1] + dz * t1;
    if (cw) batch.wall(ax, az, bx, bz, y0, y1, look.wall, look.s); else batch.wall(bx, bz, ax, az, y0, y1, look.wall, look.s);
  };
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-3) continue;
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, ix = cw ? -dz : dz, iz = cw ? dx : -dx; // ix, iz point inside
    // a point of the wall counts as taken when a part stands 0.25 m behind it
    const free = (t) => {
      const x = a[0] + dx * t + ix * 0.25, z = a[1] + dz * t + iz * 0.25;
      return !parts.some((s) => x >= s.e.x0 && x <= s.e.x1 && z >= s.e.z0 && z <= s.e.z1 && pointInPoly(s.pts, x, z));
    };
    const n = Math.max(1, Math.ceil(L));
    let wasFree = free(0), run = wasFree ? 0 : -1;
    for (let k = 1; k <= n; k++) {
      const t = (k / n) * L, f = k < n ? free(t) : false;
      if (f === wasFree) continue;
      let lo = t - L / n, hi = t;
      for (let j = 0; j < 6; j++) { const mid = (lo + hi) / 2; if (free(mid) === wasFree) lo = mid; else hi = mid; }
      if (wasFree) { wall(a, dx, dz, run, hi); run = -1; } else run = hi;
      wasFree = f;
    }
    if (run >= 0) wall(a, dx, dz, run, L);
  }
  if (y0 > 0.3) batch.cap(pts, y0, false, look.wall, rs);
}

// What stands on a flat roof: on towers a louvred plant screen and a
// second tier (lift motors) off centre, tanks and cooling towers, and on some a lattice mast with cross arms;
// on lower blocks a water tank and a stair head. Hashed from the building's id; hk seed 78 marks louvres.
const PLANT = [STYLE.roof, 78, 3, 0], PLAIN = [STYLE.roof, 0, 3, 0];
function roofPlant(batch, bld, look, top, y0) {
  const [mx, mz] = centre(bld.pts), e = extent(bld.pts), H = bld.h - y0, r = (n) => { const v = Math.sin((bld.id + n) * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  const inset = (k) => bld.pts.map(([px, pz]) => [mx + (px - mx) * k, mz + (pz - mz) * k]);
  const sx = (e.x1 - e.x0) / 2, sz = (e.z1 - e.z0) / 2, grey = [0.3, 0.31, 0.32], pale = [0.55, 0.56, 0.55];
  const box = (cx, cz, w, d, a, b2, c, s = PLAIN) => batch.prism([[cx - w, cz - d], [cx + w, cz - d], [cx + w, cz + d], [cx - w, cz + d]], a, b2, c, s, c);
  const far = Math.hypot(mx, mz) > 300;
  if (H <= 45) { // a tank on legs and a stair head
    if (far || Math.min(sx, sz) < 4 || Math.hypot(mx, mz) > 120) return;
    const tx = mx + (r(1) - 0.5) * sx * 0.6, tz = mz + (r(2) - 0.5) * sz * 0.6;
    if (pointInPoly(bld.pts, tx, tz)) {
      box(tx, tz, 1.6, 1.2, top + 0.6, top + 2.6, pale);
      for (const lx of [-1.2, 1.2]) for (const lz of [-0.85, 0.85]) box(tx + lx, tz + lz, 0.14, 0.14, top, top + 0.62, grey);
    }
    const hx = mx + (r(3) - 0.5) * sx * 0.6, hz = mz + (r(4) - 0.5) * sz * 0.6;
    if (pointInPoly(bld.pts, hx, hz)) box(hx, hz, 1.5, 2.2, top, top + 2.7, look.wall);
    return;
  }
  const ch = 3 + ((bld.h * 7.3) % 4), k2 = 0.34 + 0.2 * r(5), ox = (r(6) - 0.5) * sx * 0.5, oz = (r(7) - 0.5) * sz * 0.5, y2 = top + ch + 2.5 + 3 * r(8);
  const screen = inset(0.82);
  batch.prism(screen, top, top + ch, grey, PLANT, grey);
  box(mx + ox, mz + oz, sx * k2, sz * k2, top + ch, y2, look.wall);
  if (far) return;
  for (let n = 0; n < 2; n++) {
    const ux = mx + (r(10 + n) - 0.5) * sx * 0.7, uz = mz + (r(20 + n) - 0.5) * sz * 0.7;
    if (!pointInPoly(screen, ux, uz)) continue;
    box(ux, uz, 1.3 + r(30 + n), 1.3 + r(40 + n), top + ch, top + ch + 1.6 + 1.4 * r(50 + n), n ? pale : grey, n ? PLAIN : PLANT);
  }
  if (H > 70 && r(9) < 0.55) { // a mast: a slim frame, two cross arms, a short pole
    const px = mx + ox, pz = mz + oz, mh = 9 + 9 * r(11);
    box(px, pz, 0.28, 0.28, y2, y2 + mh, grey);
    for (const f of [0.45, 0.72]) box(px, pz, 1.5 - f, 0.09, y2 + mh * f, y2 + mh * f + 0.22, grey);
    box(px, pz, 0.07, 0.07, y2 + mh, y2 + mh + 3.5, pale);
  }
}

// Precomputes and caches the material-independent city façade mesh, batched fittings and colliders once
// per page lifetime (also callable from idle prewarm before the player switches to Central).
let cachedCity = null;
export function cityGeometry() {
  if (cachedCity) return cachedCity;
  const D = hkData(), batch = new FacadeBatch();
  const parts = D.buildings.filter((s) => s.flags & BF.part).map((s) => ({ pts: s.pts, min: s.min, h: s.h, e: extent(s.pts) }));
  const near = { minX: HK_BOUNDS.minX - 2, maxX: HK_BOUNDS.maxX + 2, minZ: HK_BOUNDS.minZ - 2, maxZ: HK_BOUNDS.maxZ + 2 };
  const F = HK_LOOK.fittings, budget = { n: F.maxUnits };
  const units = [], panels = [[], [], []], colliders = [];
  for (const bld of D.buildings) {
    if (bld.pts.length < 3) continue;
    const cut = customCut(bld);
    if (cut === 'skip') continue;
    // Building part 299 is the lantern inside a hollow skyscraper crown whose OSM min_height (180 m) sits
    // 15 m above the solid crown floor below it (part 294, top 165 m); seat its shaft down onto 165 m.
    const y0 = cut ? Math.max(bld.min, cut.from) : bld.id === 299 ? 165 : bld.min;
    if (bld.h - y0 < 0.3) continue;
    const look = lookOf(bld);
    if (bld.flags & BF.roof) { // non-play canopies: ground-level ones get a solid dark concrete mass so they never float as flat cards
      const c = look.roof.colour, rh = look.roof.h || 0, shaped = rh > 0.5 && look.roof.shape !== 'flat';
      if (bld.min <= 0.5 || !shaped) {
        const top = shaped ? bld.h - rh : bld.h;
        const baseY = bld.min <= 0.5 ? y0 : Math.max(y0, top - 0.4);
        batch.prism(bld.pts, baseY, top, c, [STYLE.roof, 0, 3, 0], c);
        if (shaped) addRoof(batch, bld.pts, top, look, c);
        continue;
      }
      // an elevated canopy with a roof shape of its own (the crown of a tower): its eaves stand on the base
      // below, so it takes the ordinary path (a short wall up to the eaves, then the roof)
    }
    const wallTop = Math.max(y0 + 0.2, bld.h - (look.roof.h || 0));
    const e = extent(bld.pts);
    // Only omit podium wall runs where a part covers the full vertical span [y0, wallTop], never leaving a vertical gap.
    if (bld.flags & BF.podium) podiumWalls(batch, bld.pts, y0, wallTop, look, parts.filter((s) => s.min <= y0 + 0.1 && s.h >= wallTop - 0.1 && extentsOverlap(s.e, e)));
    else batch.prism(bld.pts, y0, wallTop, look.wall, look.s, null);
    addRoof(batch, bld.pts, wallTop, look, look.wall);
    if (bld.h - y0 < 8 && bld.h - y0 > 1.2 && !(bld.flags & BF.podium)) {
      const [mx, mz] = centre(bld.pts), out = (d) => bld.pts.map(([px, pz]) => { const L = Math.hypot(px - mx, pz - mz) || 1; return [px + (px - mx) / L * d, pz + (pz - mz) / L * d]; });
      batch.prism(out(0.07), wallTop - 0.2, wallTop - 0.02, look.wall, [STYLE.roof, 0, 3, 0], look.wall);
      batch.prism(out(0.05), y0, y0 + 0.32, look.wall, look.s, null);
    }
    if ((look.roof.h || 0) < 0.5 && !(bld.flags & BF.podium) && bld.h - y0 > 14) roofPlant(batch, bld, look, wallTop, y0);
    if (cut || bld.min > 2.5 || !overlaps(e, near)) {
      // backdrop blocks with residential bays get their fittings when they stand close to the play area
      const [cx, cz] = centre(bld.pts);
      if (look.style === 'punched' && bld.h - bld.min > 8 && Math.hypot(cx, cz) < F.radius) collectFittings(bld, look, budget, units, panels);
      continue;
    }
    const surface = look.style === 'stone' ? 'stone' : 'concrete', hTop = Math.min(bld.h, HK_GAME.colliderTop);
    for (const r of rectCover(bld.pts, HK_GAME.colliderCell, near)) colliders.push([r[0], 0, r[1], r[2], hTop, r[3], surface]);
  }
  const unitTpl = boxGeo(0.75, 0.5, 0.42, 0.02), panelTpl = boxGeo(0.06, 0.9, 0.9);
  const unitGeo = stampTemplate(unitTpl, units);
  const panelGeos = panels.map((list) => stampTemplate(panelTpl, list));
  unitTpl.dispose(); panelTpl.dispose();
  cachedCity = { facadeGeo: batch.empty ? null : batch.build(), unitGeo, panelGeos, colliders };
  return cachedCity;
}

// Adds the façades (and colliders near the play area) of every data building to WorldBuilder b.
export function buildCity(b, M) {
  const C = cityGeometry(), mat = centralMaterial(M);
  if (C.unitGeo) b.add(M.paint(0.74, 0.74, 0.72), shareGeo(C.unitGeo));
  const panelMats = [M.paint(0.5, 0.12, 0.1), M.paint(0.1, 0.3, 0.2), M.paint(0.12, 0.2, 0.45)];
  for (let i = 0; i < 3; i++) if (C.panelGeos[i]) b.add(panelMats[i], shareGeo(C.panelGeos[i]));
  for (const r of C.colliders) b.collider(r[0], r[1], r[2], r[3], r[4], r[5], { surface: r[6] });
  if (C.facadeGeo) addCladding(b, M, C.facadeGeo); // shop band + plain walls (src/hk_cladding_split.js)
  if (C.facadeGeo && M.hkCentral) shopDress(b, M, C.facadeGeo);
  return { colliders: C.colliders.length };
}
