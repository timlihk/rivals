// Prince's Building below its walkway level (podium and tower footprints from OpenStreetMap; the inside is
// invented for play): a colonnaded arcade under the podium all round, a dog-legged ground-floor lobby from
// Ice House Street to Statue Square with an escalator island that breaks the sight line, and the first-floor
// walkway gallery (L1) behind a parapet, reached by stairs in the arcade and by the two real footbridges
// (over Ice House Street and over Des Voeux Road Central). The Chater Road footbridge is shuttered at the edge.
import { shopDress } from './hk_shops.js';
import { slab, solidStairs } from './prefabs_large.js';
import { flatPaint, hkTint as tint } from './hk_geo.js';
import { beamGeo, boxGeo, cylGeo, place } from './geo.js';
import { subtractAll } from './hk_data.js';
import { centralMaterial, addCladding } from './hk_cladding.js';
import { FacadeBatch, STYLE } from './hk_facade.js';
import { HK_PRINCES as P, HK_LOOK, HK_GAME, HK_STREET, HK_BOUNDS, USE } from './hk_config.js';
import { addContactDisc, addContactEdge, spillTexture } from './hk_spill.js';
import { footbridge } from './hk_bridge.js';
import { registryOf } from './destruct_registry.js';

const STAIR = { w: 2.0, run: 0.28 };

// The steel handrail, posts, newels and balusters of the stair balustrades are high-tier only (src/hk_tiers.js
// highDetail); one material of its own, in a colour nothing else uses, so the mesh exists only for them.
const fineRails = new WeakMap();
function fineRail(M) {
  if (!fineRails.has(M)) {
    const m = M.paint(0.4217, 0.4383, 0.4491);
    if (m.userData) { m.userData.hkHigh = true; m.userData.noShadow = true; } // thin rods: no shadow-map pass
    fineRails.set(M, m);
  }
  return fineRails.get(M);
}

// Stair finish: a stone stringer wall up to a projecting sloped coping, a steel handrail on posts with a lower
// rail and vertical balusters, and newels at both ends. Only drawing: the flight's own colliders are unchanged.
const RAIL = { top: 1.0, gap: 0.17 };
function stairFit(b, mat, fine, s, h, M) {
  const sign = s.dir === '+z' ? 1 : -1, len = s.len, mid = s.z + sign * len / 2, pitch = (t) => h * t;
  const TOP = 0.28, COP = 0.07;
  for (const side of [-1, 1]) {
    const x = s.x + side * (STAIR.w / 2 + 0.045);
    const stringer = boxGeo(0.09, 1, len), sp = stringer.attributes.position, su = stringer.attributes.uv;
    for (let i = 0; i < sp.count; i++) {
      const lz = sp.getZ(i), t = 0.5 + sign * lz / len, y = sp.getY(i) > 0 ? pitch(t) + TOP : 0;
      sp.setY(i, y); su.setXY(i, lz, y);
    }
    stringer.computeVertexNormals(); stringer.translate(x, 0, mid); b.add(mat.col, stringer);
    const coping = boxGeo(0.17, COP, len), cp = coping.attributes.position, cu = coping.attributes.uv;
    for (let i = 0; i < cp.count; i++) {
      const lz = cp.getZ(i), t = 0.5 + sign * lz / len, base = pitch(t) + TOP, y = base + (cp.getY(i) > 0 ? COP : 0);
      cp.setY(i, y); cu.setXY(i, lz, y);
    }
    coping.computeVertexNormals(); coping.translate(x, 0, mid); b.add(mat.col, coping);
    const z1 = s.z + sign * len, yb = TOP + COP + 0.03;
    b.add(fine, beamGeo(x, RAIL.top, s.z, x, h + RAIL.top, z1, 0.05, 0.065));
    b.add(fine, beamGeo(x, yb, s.z, x, h + yb, z1, 0.04, 0.045));
    const n = Math.max(2, Math.round(len / 1.15));
    for (let i = 0; i <= n; i++) {
      const t = i / n, z = s.z + sign * len * t, base = pitch(t) + TOP + COP, top = pitch(t) + RAIL.top;
      b.box(fine, x, (base + top) / 2, z, 0.045, top - base, 0.045, { collide: false });
      b.box(fine, x, base + 0.012, z, 0.085, 0.024, 0.085, { collide: false });
    }
    for (const t of [0, 1]) {
      const z = s.z + sign * len * t, base = pitch(t) + TOP, hn = RAIL.top + 0.1;
      b.box(fine, x, base + hn / 2, z, 0.075, hn, 0.075, { collide: false });
      b.box(fine, x, base + hn + 0.025, z, 0.095, 0.05, 0.095, { collide: false });
    }
    const count = Math.floor(len / RAIL.gap), post = len / n;
    for (let k = 1; k < count; k++) {
      const along = k * RAIL.gap, t = along / len, z = s.z + sign * along;
      if (Math.abs(along - Math.round(along / post) * post) < 0.055) continue;
      const lo = pitch(t) + TOP + COP + 0.04, hi = pitch(t) + RAIL.top - 0.03;
      b.add(fine, place(cylGeo(0.0085, 0.0085, hi - lo, 4, true), x, (lo + hi) / 2, z));
    }
    if (M.hkCentral) addContactEdge(x, s.z, x, z1, 0.75, 0.42);
  }
}

// The arcade soffit as a structure rather than a flat sheet: downstand concrete beams across the gallery slab
// every two bays (7.2 m, on the column line), a perimeter edge beam, and the linear fittings missing from the
// alternate bays. High-tier copies only (src/hk_tiers.js highDetail); nothing here collides.
const arcMats = new WeakMap();
function arcadeMats(M) {
  if (!arcMats.has(M)) {
    const conc = tint(M.wall, 0.7613, 0.7601, 0.7584), glow = flatPaint(M, 0.9037, 0.8919, 0.8311);
    for (const m of [conc, glow]) if (m.userData) { m.userData.hkHigh = true; m.userData.noShadow = true; }
    glow.emissive.setRGB(.50, .39, .26);
    arcMats.set(M, { conc, glow });
  }
  return arcMats.get(M);
}
function arcadeDetail(b, M, panels, s0) {
  const { conc, glow } = arcadeMats(M), [px0, pz0, px1, pz1] = P.podium;
  for (const [x0, z0, x1, z1] of panels) {
    const w = x1 - x0, d = z1 - z0, alongX = w > d, bays = Math.ceil(Math.max(w, d) / 3.6);
    const sw = alongX ? d : w, sc = alongX ? (z0 + z1) / 2 : (x0 + x1) / 2;
    for (let i = 1; i < bays; i += 2) {
      const a = alongX ? x0 + w * i / bays : z0 + d * i / bays;
      if (alongX) b.box(conc, a, s0 - 0.215, sc, 0.24, 0.26, sw - 0.02, { collide: false });
      else b.box(conc, sc, s0 - 0.215, a, sw - 0.02, 0.26, 0.24, { collide: false });
    }
    for (let i = 1; i < bays; i += 2) {
      const pw = alongX ? w / bays : w, pd = alongX ? d : d / bays, bx = x0 + pw * (alongX ? i + 0.5 : 0.5), bz = z0 + pd * (alongX ? 0.5 : i + 0.5);
      if (Math.min(pw, pd) <= 1) continue;
      const reg = registryOf(b), lamp = (fn) => (reg ? reg.decor('lampFit', reg.capture(fn)) : fn());
      if (alongX) { b.box(conc, bx, s0 - 0.10, bz, 1.15, 0.03, 0.16, { collide: false }); lamp(() => b.box(glow, bx, s0 - 0.12, bz, 1.04, 0.02, 0.10, { collide: false })); }
      else { b.box(conc, bx, s0 - 0.10, bz, 0.16, 0.03, 1.15, { collide: false }); lamp(() => b.box(glow, bx, s0 - 0.12, bz, 0.10, 0.02, 1.04, { collide: false })); }
    }
  }
  const ye = s0 - 0.235, ex = 0.3;
  b.box(conc, (px0 + px1) / 2, ye, pz0 + 0.17, px1 - px0 - ex, 0.30, 0.30, { collide: false });
  b.box(conc, (px0 + px1) / 2, ye, pz1 - 0.17, px1 - px0 - ex, 0.30, 0.30, { collide: false });
  b.box(conc, px0 + 0.17, ye, (pz0 + pz1) / 2, 0.30, 0.30, pz1 - pz0 - ex, { collide: false });
  b.box(conc, px1 - 0.17, ye, (pz0 + pz1) / 2, 0.30, 0.30, pz1 - pz0 - ex, { collide: false });
}

export function buildPrinces(b, M, S) {
  const mat = {
    conc: tint(M.wall, 0.94, 0.93, 0.9), ceil: tint(M.plaster, 0.95, 0.95, 0.93), floor: tint(M.marble, 0.92, 0.93, 0.94),
    base: tint(M.cladStone || M.stone, 0.5, 0.51, 0.52), col: tint(M.cladStone || M.stone, 1.18, 1.2, 1.22), rail: M.paint(0.32, 0.34, 0.35), dark: M.paint(0.12, 0.12, 0.13),
  };
  const diffuser = flatPaint(M, .94, .92, .85);
  diffuser.emissive.setRGB(.52, .39, .24);
  const [px0, pz0, px1, pz1] = P.podium, [tx0, tz0, tx1, tz1] = P.tower, [s0, s1] = P.slab, top = HK_GAME.colliderTop;
  const ring = subtractAll([[px0, pz0, px1, pz1]], [[tx0, tz0, tx1, tz1]]);
  // stairs from the arcade up to the gallery: west ring (south end) and east ring (north end)
  const stairs = [
    { x: px0 + 1.3 + STAIR.w / 2, z: pz1 - 2.2, dir: '-z' },
    { x: px1 - 1.3 - STAIR.w / 2, z: pz0 + 1.6, dir: '+z' },
  ].map((s) => ({ ...s, len: Math.round(s1 / 0.2) * STAIR.run }));
  const holes = stairs.map((s) => {
    const zA = s.z, zB = s.z + (s.dir === '+z' ? 1 : -1) * s.len, zMid = s.z + (s.dir === '+z' ? 1 : -1) * s.len * 0.35;
    return [s.x - STAIR.w / 2 - 0.05, Math.min(zMid, zB), s.x + STAIR.w / 2 + 0.05, Math.max(zMid, zB)];
  });
  // gallery floor / arcade ceiling slab over the ring, minus the stair wells
  const panels = subtractAll(ring, holes);
  for (const r of panels) slab(b, mat.conc, r[0], s0, r[1], r[2], s1, r[3], { surface: 'concrete' });
  for (const [x0,z0,x1,z1] of panels) {
    const w = x1-x0, d = z1-z0, alongX = w>d;
    const bays = Math.ceil(Math.max(w,d)/3.6);
    for (let i=0; i<bays; i++) {
      const pw = alongX ? w/bays : w, pd = alongX ? d : d/bays;
      const x = x0+pw*(alongX ? i+.5 : .5), z = z0+pd*(alongX ? .5 : i+.5);
      b.box(mat.ceil,x,s0-.045,z,pw-.04,.085,pd-.04,{collide:false});
      if (i%2===0 && Math.min(pw,pd)>1) {
        const reg = registryOf(b), lamp = (fn) => (reg ? reg.decor('lampFit', reg.capture(fn)) : fn());
        if (alongX) { b.box(mat.dark,x,s0-.10,z,1.15,.03,.16,{collide:false}); lamp(() => b.box(diffuser,x,s0-.12,z,1.04,.02,.10,{collide:false})); }
        else { b.box(mat.dark,x,s0-.10,z,.16,.03,1.15,{collide:false}); lamp(() => b.box(diffuser,x,s0-.12,z,.10,.02,1.04,{collide:false})); }
      }
    }
  }
  if (M.hkCentral) arcadeDetail(b, M, panels, s0);
  for (const s of stairs) {
    solidStairs(b, mat.floor, s.x, s.z, 0, s1, s.dir, STAIR.w, { surface: 'stone' });
    stairFit(b, mat, fineRail(M), s, s1, M);
  }
  // podium mass above the gallery (its façade is drawn by hk_city.js): collider only
  b.collider(px0, P.l1Top, pz0, px1, P.podiumH, pz1, { surface: 'concrete' });
  columns(b, mat, stairs);
  parapets(b, mat);
  lobby(b, M, mat);
  // tower: solid above the lobby, walls around the lobby voids below
  b.collider(tx0, P.lobbyH, tz0, tx1, top, tz1, { surface: 'concrete' });
  for (const r of subtractAll([[tx0, tz0, tx1, tz1]], lobbyVoids())) b.collider(r[0], 0, r[1], r[2], P.lobbyH, r[3], { surface: 'concrete' });
  towerWalls(b, M);
  for (const [x,door,side] of [[tx0,P.doorW,-1],[tx1,P.doorE,1]]) {
    const z=(door[0]+door[1])/2, width=door[1]-door[0];
    b.box(mat.dark,x+side*.42,P.lobbyH-.26,z,.92,.15,width+.4,{collide:false});
    { const reg = registryOf(b), draw = () => b.box(M.lampOff,x+side*.71,P.lobbyH-.35,z,.06,.03,width-.35,{collide:false}); if (reg) reg.decor('lampFit', reg.capture(draw)); else draw(); }
    for (const edge of door) {
      b.box(mat.col,x-side*.4,P.lobbyH/2,edge,.85,P.lobbyH,.12,{collide:false});
    }
  }
  // footbridges (OSM): over Ice House Street into Alexandra House, over Des Voeux Road Central, over Chater Road
  footbridge(b, M, { axis: 'x', at: P.bridgeW, a0: HK_STREET.iceHouse.westKerb - 1.5, a1: px0, y: s1, w: 4, end0: 'far', end1: 'open', shutterAt: HK_STREET.iceHouse.westKerb - 0.7 });
  footbridge(b, M, { axis: 'z', at: P.bridgeS, a0: pz1, a1: HK_STREET.dvrc.southKerb + 0.3, y: s1, w: 3.6, end0: 'open', end1: 'landing' });
  footbridge(b, M, { axis: 'z', at: P.bridgeN, a0: HK_BOUNDS.minZ - 20, a1: pz0, y: s1, w: 3.6, end0: 'far', end1: 'open', shutterAt: HK_BOUNDS.minZ + 0.3 });
  if (M.hkCentral) spillTexture();
}

export function lobbyVoids() {
  const [tx0, , tx1] = P.tower, [hx0, hz0, hx1, hz1] = P.hall;
  return [[tx0 - 0.1, P.doorW[0], hx0, P.doorW[1]], [hx0, hz0, hx1, hz1], [hx1, P.doorE[0], tx1 + 0.1, P.doorE[1]]];
}

// Columns on the podium edge, ground to the podium mass; gaps at the footbridges and stair feet.
function columns(b, mat, stairs) {
  const [px0, pz0, px1, pz1] = P.podium, c = P.col, h = P.l1Top;
  const keepOut = [[P.bridgeW, 'w'], [P.bridgeS, 's'], [P.bridgeN, 'n']];
  const put = (x, z) => {
    for (const s of stairs) if (Math.abs(x - s.x) < 1.6 && Math.abs(z - s.z) < 1.6) return;
    b.box(mat.base,x,.18,z,c+.09,.36,c+.09,{collide:false});
    b.box(mat.col,x,P.slab[0]-.22,z,c+.24,.4,c+.24,{collide:false});
    b.box(mat.col, x, h / 2, z, c, h, c, { surface: 'stone', c: 0.04 });
    addContactDisc(x, z, 0.95, 0.58);
  };
  const along = (a0, a1, f, side) => {
    const n = Math.max(1, Math.round((a1 - a0) / P.colStep));
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * i / n;
      if (keepOut.some(([k, s]) => s === side && Math.abs(a - k) < 2.6)) continue;
      f(a);
    }
  };
  const e = c / 2;
  along(px0 + e, px1 - e, (x) => put(x, pz0 + e), 'n');
  along(px0 + e, px1 - e, (x) => put(x, pz1 - e), 's');
  along(pz0 + e + P.colStep, pz1 - e - P.colStep, (z) => put(px0 + e, z), 'w');
  along(pz0 + e + P.colStep, pz1 - e - P.colStep, (z) => put(px1 - e, z), 'e');
}

// Gallery parapet (1.1 m, solid) with a steel handrail, open where the footbridges meet it.
function parapets(b, mat) {
  const [px0, pz0, px1, pz1] = P.podium, y = P.slab[1], h = 1.1, t = 0.3, gap = 2.0;
  const run = (axis, at, a0, a1, cuts) => {
    let cur = a0;
    for (const c of [...cuts, a1 + gap].sort((p, q) => p - q)) {
      const end = Math.min(a1, c - gap);
      if (end - cur > 0.2) {
        if (axis === 'x') { slab(b, mat.conc, cur, y, at - t / 2, end, y + h, at + t / 2, { surface: 'concrete' }); b.box(mat.rail, (cur + end) / 2, y + h + 0.03, at, end - cur, 0.06, 0.12, { collide: false }); }
        else { slab(b, mat.conc, at - t / 2, y, cur, at + t / 2, y + h, end, { surface: 'concrete' }); b.box(mat.rail, at, y + h + 0.03, (cur + end) / 2, 0.12, 0.06, end - cur, { collide: false }); }
      }
      cur = c + gap;
    }
  };
  run('x', pz0 + t / 2, px0, px1, [P.bridgeN]);
  run('x', pz1 - t / 2, px0, px1, [P.bridgeS]);
  run('z', px0 + t / 2, pz0 + t, pz1 - t, [P.bridgeW]);
  run('z', px1 - t / 2, pz0 + t, pz1 - t, []);
}

const LOBBY = Object.freeze({ panel: 2.4, block: 1.1, lifts: [-3.7, 0, 3.7], door: [1.15, 2.15], screen: 0.34, board: [1.1, 1.5], steel: [0.55, 0.58, 0.6] });

// The lift lobby on the two long faces of the core: three lifts a side, each a pair of steel doors in a dark
// reveal with a call plate beside it, over a dark skirting. Drawn only; the core is the collider.
function liftBank(b, M, mat, ex, ez) {
  const [dw, dh] = LOBBY.door, steel = M.paint(...LOBBY.steel);
  for (const side of [-1, 1]) {
    const face = ex + side * 3, put = (m, out, y, z, t, h, w) => b.box(m, face + side * (out + t / 2), y, z, t, h, w, { collide: false });
    put(mat.dark, 0, 0.07, ez, 0.02, 0.14, 11.96);                                                    // skirting
    b.box(M.glass, ex, 1.55, ez + side * 6.02, LOBBY.board[0], LOBBY.board[1], 0.02, { collide: false }); // the glazed directory board on each end of the core
    for (const oz of LOBBY.lifts) {
      const z = ez + oz;
      put(mat.dark, 0, dh / 2 + 0.06, z, 0.03, dh + 0.12, dw + 0.24);                                 // reveal
      for (const leaf of [-1, 1]) put(steel, 0.03, dh / 2, z + leaf * (dw / 4 + 0.004), 0.012, dh, dw / 2 - 0.008);
      put(steel, 0, 1.15, z + dw / 2 + 0.34, 0.012, 0.26, 0.1);                                     // call plate
      put(mat.dark, 0.012, 1.15, z + dw / 2 + 0.34, 0.004, 0.05, 0.04);
      put(steel, 0, dh + 0.3, z, 0.012, 0.09, 0.34);                                                // floor indicator
    }
  }
}

// Ground-floor lobby: marble floor, a panelled lit ceiling, shopfronts on its walls, the lift core, and desks
// and planters for cover.
function lobby(b, M, mat) {
  const [hx0, hz0, hx1, hz1] = P.hall, H = P.lobbyH;
  for (const r of lobbyVoids()) {
    b.box(mat.floor, (r[0] + r[2]) / 2, 0.01, (r[1] + r[3]) / 2, r[2] - r[0], 0.02, r[3] - r[1], { collide: false });
    b.box(mat.ceil, (r[0] + r[2]) / 2, H + 0.01, (r[1] + r[3]) / 2, r[2] - r[0], 0.02, r[3] - r[1], { collide: false });
  }
  // escalator island (blocks every straight line from door to door) with glass balustrades
  const ex = (hx0 + hx1) / 2, ez = (hz0 + hz1) / 2;
  b.box(mat.col, ex, H / 2, ez, 6, H, 12, { surface: 'stone', c: 0.05 });
  if (M.hkCentral) for (const [ax, az, bx, bz] of [[ex - 3, ez - 6, ex + 3, ez - 6], [ex + 3, ez - 6, ex + 3, ez + 6], [ex + 3, ez + 6, ex - 3, ez + 6], [ex - 3, ez + 6, ex - 3, ez - 6]]) addContactEdge(ax, az, bx, bz, 0.85, 0.52);
  liftBank(b, M, mat, ex, ez);
  // shadow gaps between the ceiling's panels, so the soffit is a made ceiling and not one sheet
  const gap = (x, z, w, d) => b.box(mat.rail, x, H - 0.004, z, w, 0.012, d, { collide: false });
  for (let x = hx0 + LOBBY.panel; x < hx1 - 0.5; x += LOBBY.panel) gap(x, (hz0 + hz1) / 2, 0.022, hz1 - hz0 - 0.1);
  for (let z = hz0 + LOBBY.panel; z < hz1 - 0.5; z += LOBBY.panel) gap((hx0 + hx1) / 2, z, hx1 - hx0 - 0.1, 0.022);
  // cover: two display plinths and two reception desks (the colliders are the same four blocks as before)
  const spots = [[hx0 + 3, hz0 + 4, 2.4, 1.2], [hx1 - 3, hz1 - 4, 2.4, 1.2], [hx0 + 3.5, hz1 - 6, 1.2, 2.4], [hx1 - 3.5, hz0 + 7, 1.2, 2.4]];
  spots.forEach(([x, z, w, d], i) => {
    const T = LOBBY.block;
    b.box(mat.base, x, T / 2, z, w, T, d, { surface: 'metal', c: 0.03 });   // a steel carcass under the stone: the collider is as it was
    b.box(mat.dark, x, 0.05, z, w + 0.012, 0.1, d + 0.012, { collide: false });                       // plinth line
    { const along = w > d; b.box(M.glass, x + (along ? 0 : -w / 2 + 0.06), T + 0.04 + LOBBY.screen / 2, z + (along ? -d / 2 + 0.06 : 0), along ? w * 0.9 : 0.02, LOBBY.screen, along ? 0.02 : d * 0.9, { collide: false }); } // a low glass screen along one edge
    if (i % 2) { // a desk: a pale stone top that oversails the front, a steel modesty rail
      b.box(mat.col, x, T + 0.02, z, w + 0.1, 0.04, d + 0.1, { collide: false });
      b.box(mat.rail, x, T - 0.16, z, w + 0.016, 0.02, d + 0.016, { collide: false });
      return;
    }
    // a display plinth: the same top with a raised tray (the lobby's glass is too dark to stand a case here)
    b.box(mat.col, x, T + 0.02, z, w + 0.1, 0.04, d + 0.1, { collide: false });
    b.box(mat.col, x, T + 0.1, z, w * 0.5, 0.12, d * 0.5, { collide: false });                          // a raised stone tray
  });
}

// Ground and gallery storeys of the tower walls as façade (shopfront glass), with the lobby doors cut out.
function towerWalls(b, M) {
  const fb = new FacadeBatch(), c = HK_LOOK.glassTints[3], s = [STYLE.glass + 8 * USE.arcade, 41, 4.6, 0];
  const [tx0, tz0, tx1, tz1] = P.tower, y1 = P.l1Top, H = P.lobbyH;
  const seg = (ax, az, bx, bz, holes) => {
    // holes: [[a0, a1]] along the wall where the ground floor is open (below H)
    const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
    let cur = 0;
    for (const [h0, h1] of holes) {
      fb.wall(ax + dx * cur, az + dz * cur, ax + dx * h0, az + dz * h0, 0, y1, c, s);
      fb.wall(ax + dx * h0, az + dz * h0, ax + dx * h1, az + dz * h1, H, y1, c, s);
      cur = h1;
    }
    fb.wall(ax + dx * cur, az + dz * cur, bx, bz, 0, y1, c, s);
  };
  // FacadeBatch.wall faces the right of travel: +x -> north, +z -> east, -x -> south, -z -> west
  seg(tx0, tz0, tx1, tz0, []);
  seg(tx1, tz1, tx0, tz1, []);
  seg(tx0, tz1, tx0, tz0, [[tz1 - P.doorW[1], tz1 - P.doorW[0]]]);
  seg(tx1, tz0, tx1, tz1, [[P.doorE[0] - tz0, P.doorE[1] - tz0]]);
  // lobby walls facing inward
  const [hx0, hz0, hx1, hz1] = P.hall;
  for (const [ax, az, bx, bz] of [[hx0, hz0, hx1, hz0], [hx1, hz1, hx0, hz1], [hx0, hz1, hx0, P.doorW[1]], [hx0, P.doorW[0], hx0, hz0], [hx1, hz0, hx1, P.doorE[0]], [hx1, P.doorE[1], hx1, hz1]]) {
    fb.wall(bx, bz, ax, az, 0, H, c, s);
  }
  for (const [z0, z1, x0, x1] of [[P.doorW[0], P.doorW[1], tx0, hx0], [P.doorE[0], P.doorE[1], hx1, tx1]]) {
    fb.wall(x1, z0, x0, z0, 0, H, c, s); fb.wall(x0, z1, x1, z1, 0, H, c, s);
  }
  const geo = fb.build();
  addCladding(b, M, geo); shopDress(b, M, geo);
}
