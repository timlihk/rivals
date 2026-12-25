// Props of the Nam Wai village map: parked cars and vans, the minibus stop, street lamps, the public
// toilet, garden walls and railings, the railings of the open stream channel, litter bins
// and bollards, and the vegetation of src/namwai_plants.js. Everything is placed from the tables of
// src/namwai_props_tune.js and guarded by a clearance test, so nothing can stand in a house, on a route
// or in the stream channel.
import * as THREE from 'three';
import { cylGeo, place, rodGeo } from './geo.js';
import { propMaterials, guardrail, streetLamp, bollard, litterBin } from './hk_props.js';
import { wallRun } from './prefabs_large.js';
import { rng, samplePolyline, distToPolygon } from './namwai_geo.js';
import { placeVehicleSmart as placeVehicle } from './vehicle_real_hook.js';
import { CAR_TYPES } from './vehicle_types.js';
import { CLEAN } from './vehicle_look.js';
import { nwCarLib } from './namwai_car.js';
import { namwaiScene } from './namwai_scene.js';
import { villageBike } from './namwai_village.js';
import { NW_PROPS as P } from './namwai_props_tune.js';
import { buildPlants, clear, lifted, obstacles } from './namwai_plants.js';
import { floraOf } from './namwai_flora.js';
import { Tris } from './namwai_backdrop.js';
import { namwaiLampPoolMat } from './namwai_materials.js';
import { nwConc, nwMat } from './namwai_mats.js';
import { dressStream } from './namwai_stream.js';
import { dressPoles } from './namwai_poles.js';
import { layParking } from './namwai_parking.js';
import { lightProp } from './destruct_registry.js';

// A run may rise this far (m) before it is split, so a railing follows a slope instead of one terrace.
const RUN_SPAN = 0.18;
const POOL_SPAN = 11;
const POOL_LIFT = 0.06;

// Terrain-draped quad under a lamp head: each vertex sits on the local ground height so slopes never
// clip the pool into a hard line. The material computes the smooth radial falloff from plane UVs.
function lampPoolGeo(x, z, heightAt, s = POOL_SPAN) {
  const g = new THREE.PlaneGeometry(s, s, 10, 10);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const wx = x + pos.getX(i), wz = z + pos.getZ(i);
    pos.setXYZ(i, wx, heightAt(wx, wz) + POOL_LIFT, wz);
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

// One parked vehicle: the kit's body at ground level, without its number plates (the plate decals carry
// registration marks, which this map does not allow), and its collider.
function park(b, M, look, x, z, ax, face, y) {
  const spec = CAR_TYPES[look.type], vr = { ...CLEAN, age: look.age, dirt: look.dirt, dust: look.dust, spray: 0.45 };
  const ry = Math.atan2(-(ax === 'z' ? face : 0), ax === 'x' ? face : 0);
  placeVehicle(b, nwCarLib(M), spec, x, z, ry, look.rgb, vr, { y, lite: P.vehicle.lite, noPlate: true });
  const len = spec.L + 0.1, wid = spec.W + 0.1, hgt = Math.max(...spec.top.map((p) => p[1])) + 0.02;
  const ex = ax === 'x' ? len / 2 : wid / 2, ez = ax === 'x' ? wid / 2 : len / 2;
  b.collider(x - ex, y - 0.05, z - ez, x + ex, y + hgt, z + ez, { surface: 'metal' });
}

// Where a vehicle of half-length hl and half-width hw parks beside route r near (x, z): turned to the
// nearest axis and pushed out until its box clears the corridor.
function beside(r, x, z, side, hl, hw) {
  let best = null;
  for (const s of samplePolyline(r.pts, 0.5)) { const d = Math.hypot(s.x - x, s.z - z); if (!best || d < best.d) best = { ...s, d }; }
  const alongX = Math.abs(best.dx) >= Math.abs(best.dz), err = Math.atan2(Math.abs(alongX ? best.dz : best.dx), Math.abs(alongX ? best.dx : best.dz));
  const off = r.width / 2 + hw + P.clear.corridor + 0.15 + hl * Math.tan(err);
  return { x: best.x + (alongX ? 0 : side) * off, z: best.z + (alongX ? side : 0) * off, ax: alongX ? 'x' : 'z', face: (alongX ? best.dx : best.dz) > 0 ? 1 : -1 };
}

// Pieces of a run along `axis` at `at`, each short enough that its ends stay within RUN_SPAN.
// The third value is the piece's average ground height in metres.
function levelRuns(g, axis, at, a0, a1) {
  const cell = g.cell, org = axis === 'x' ? g.x0 : g.z0;
  const yAt = (a) => g.heightAt(axis === 'x' ? a : at, axis === 'x' ? at : a);
  const cuts = [a0];
  for (let b = (Math.floor((a0 - org) / cell) + 1) * cell + org; b < a1 - 1e-6; b += cell) cuts.push(b);
  cuts.push(a1);
  const out = [];
  let s = 0;
  for (let i = 1; i < cuts.length; i++) {
    if (Math.abs(yAt(cuts[i]) - yAt(cuts[s])) <= RUN_SPAN && i < cuts.length - 1) continue;
    if (cuts[i] - cuts[s] > 0.4) out.push([cuts[s], cuts[i], (yAt(cuts[s]) + yAt(cuts[i])) / 2]);
    s = i;
  }
  return out;
}

// Minibus stop: a shelter open towards the road, with a bench and a pole sign (no text).
function stop(b, R, M, L, ob, out, flat) {
  const S = P.stop, hw = S.len / 2, hd = S.depth / 2, ex = S.ax === 'x' ? hw + 0.9 : hd + 0.1, ez = S.ax === 'x' ? hd + 0.1 : hw + 0.9;
  if (!clear(ob, S.x - ex, S.z - ez, S.x + ex, S.z + ez) || !flat(S.x - ex, S.z - ez, S.x + ex, S.z + ez)) { out.skipped.push('stop'); return; }
  const lb = lifted(b, L.ground.heightAt(S.x, S.z)), dx = S.ax === 'x' ? 1 : 0, dz = 1 - dx, nx = dz, nz = dx, o = S.open;
  const put = (mat, a, y, c, la, h, dc, opt) => lb.box(mat, S.x + dx * a + nx * c, y, S.z + dz * a + nz * c, S.ax === 'x' ? la : dc, h, S.ax === 'x' ? dc : la, opt);
  for (const a of [-hw, hw]) for (const c of [-hd, hd]) put(R.galv, a, S.h / 2, c, 0.08, S.h, 0.08, c === hd * o ? { surface: 'metal' } : { collide: false });
  put(R.white, 0, S.h + 0.05, 0, S.len + 0.5, 0.1, S.depth + 0.5, { collide: false });
  put(R.galv, 0, 1.0, -hd * o, S.len, 2.0, 0.05, { surface: 'metal' });
  put(M.wood, 0, 0.46, -hd * o + o * 0.3, S.len - 0.5, 0.06, 0.4, { collide: false });
  for (const a of [-hw + 0.4, hw - 0.4]) put(R.galv, a, 0.21, -hd * o + o * 0.3, 0.06, 0.42, 0.34, { collide: false });
  // the bench's collider runs from the ground to the seat
  const c = -hd * o + o * 0.3, al = S.ax === 'x', bx = al ? S.x : S.z + c, bz = al ? S.z + c : S.x, hx = (S.len - 0.5) / 2, hz = 0.2;
  lb.collider(bx - (al ? hx : hz), 0, bz - (al ? hz : hx), bx + (al ? hx : hz), 0.49, bz + (al ? hz : hx), { surface: 'wood' });
  lightProp('sign', (lb2) => {
    const p = (mat, a, y, c, la, h, dc, opt) => lb2.box(mat, S.x + dx * a + nx * c, y, S.z + dz * a + nz * c, S.ax === 'x' ? la : dc, h, S.ax === 'x' ? dc : la, opt);
    p(R.galv, hw + 0.6, 1.3, hd * o, 0.07, 2.6, 0.07, { surface: 'metal' });
    p(R.white, hw + 0.6, 2.45, hd * o, 0.5, 0.36, 0.04, { collide: false });
    p(R.green, hw + 0.6, 2.45, hd * o, 0.5, 0.1, 0.05, { collide: false });
  })(lb);
}

// A blank village board (no name, no house number): a post, a white panel and a green stripe.
const villageSign = lightProp('sign', function villageSign(lb, R, s) {
  lb.box(R.galv, s.x, 1.15, s.z, 0.08, 2.3, 0.08, { surface: 'metal' });
  lb.box(R.white, s.x, 2.2, s.z, 1.35, 0.72, 0.05, { collide: false });
  lb.box(R.green, s.x, 2.48, s.z, 1.35, 0.1, 0.06, { collide: false });
});
function sign(b, R, L, ob, out, s) {
  if (!clear(ob, s.x - 0.7, s.z - 0.2, s.x + 0.7, s.z + 0.2, { edge: 0.4 })) { out.skipped.push('sign ' + s.x); return; }
  villageSign(lifted(b, L.ground.heightAt(s.x, s.z)), R, s);
}

// The public toilet: a plain single-storey block, long side along z, doors towards the footway.
function toilet(b, R, M, L, ob, out) {
  const T = P.toilet, hw = T.w / 2, hd = T.d / 2, g = L.ground;
  const ys = [[T.x - hw, T.z - hd], [T.x + hw, T.z - hd], [T.x - hw, T.z + hd], [T.x + hw, T.z + hd]].map(([x, z]) => g.heightAt(x, z));
  if (!clear(ob, T.x - hw, T.z - hd, T.x + hw, T.z + hd) || Math.max(...ys) - Math.min(...ys) > 0.55) { out.skipped.push('toilet'); return; }
  const lb = lifted(b, L.ground.heightAt(T.x, T.z));
  lb.box(M.plaster, T.x, T.h / 2, T.z, T.w, T.h, T.d, { surface: 'concrete' });
  // Keep west side flush with the main wall so visual plinth/eave do not clip the adjacent house.
  lb.box(R.conc, T.x + 0.04, 0.12, T.z, T.w + 0.08, 0.24, T.d + 0.16, { collide: false });
  lb.box(R.conc, T.x + 0.175, T.h + 0.07, T.z, T.w + 0.35, 0.14, T.d + 0.5, { collide: false });
  for (const s of [-1, 1]) {
    lb.box(R.green, T.x + hw + 0.03, 1.05, T.z + s * 1.25, 0.06, 2.0, 0.85, { collide: false });
    lb.box(R.dark, T.x + hw + 0.04, 2.45, T.z + s * 1.25, 0.05, 0.3, 0.6, { collide: false });
  }
}

// The sunken concrete drainage channel: galvanised railings along both banks (open at the two
// footbridges and the east maintenance access stair), bridge guardrails, and bank-edge weeds.
function nullah(b, R, M, L, ob, out, rnd) {
  const N = L.nullah, S = P.nullah, g = L.ground, halfB = (N.bridgeW || 2.8) / 2;
  const gapsW = (N.bridges || []).map((z) => [z - halfB, z + halfB]);
  const gapsE = [...gapsW, ...(N.stairZ ? [N.stairZ] : [])];
  const segments = (z0, z1, gaps) => {
    const segs = [];
    let cur = z0;
    for (const [g0, g1] of gaps.slice().sort((a, c) => a[0] - c[0])) {
      if (g0 > cur + 0.35) segs.push([cur, Math.min(g0, z1)]);
      cur = Math.max(cur, g1);
    }
    if (cur + 0.35 < z1) segs.push([cur, z1]);
    return segs;
  };
  for (const [at, gaps] of [[N.x0 - S.inset, gapsW], [N.x1 + S.inset, gapsE]]) {
    for (const [a0, a1] of segments(S.z0, S.z1, gaps)) for (const [s, e, k] of levelRuns(g, 'z', at, a0, a1)) {
      if (!clear(ob, at - 0.1, s, at + 0.1, e, { nullah: 0.05 })) { out.skipped.push('nullah rail'); continue; }
      guardrail(lifted(b, k), R, 'z', at, s, e, { h: N.rail });
    }
  }
  // Galvanised guardrails on the north and south sides of each footbridge
  for (const bz of N.bridges || []) {
    const yDeck = Math.max(g.heightAt(N.x0 - 0.5, bz), g.heightAt(N.x1 + 0.5, bz)) + 0.05;
    for (const side of [-1, 1]) {
      guardrail(lifted(b, yDeck + 0.14), R, 'x', bz + side * (halfB - 0.08), N.x0 - 0.65, N.x1 + 0.65, { h: 1.0 });
    }
  }
  const F = floraOf(L);
  for (let i = 0; i < 16; i++) {
    const x = (i % 2 ? N.x0 - 0.35 : N.x1 + 0.35) + (rnd() - 0.5) * 0.25, z = N.z0 + 1 + rnd() * (S.z1 - N.z0 - 2);
    if ((N.bridges || []).some((bz) => Math.abs(z - bz) < halfB + 0.4)) continue;
    if (i % 3) F.grass(x, g.heightAt(x, z), z, 0.42, 0.5, rnd, 0.95, i % 2 ? 3 : 1); else F.taro(x, g.heightAt(x, z), z, 0.55 + rnd() * 0.25, rnd, 3);
  }
  dressStream(b, M, L, rnd);
}

// Returns true if an axis-aligned box is clear of all solid colliders above y0 + 0.04.
function boxFreeOfCols(cols, x0, y0, z0, x1, y1, z1) {
  for (const c of cols) {
    if (c.maxY <= y0 + 0.04 || c.minY >= y1 - 0.02) continue;
    if (x1 > c.minX && x0 < c.maxX && z1 > c.minZ && z0 < c.maxZ) return false;
  }
  return true;
}

// Waist/chest-high village cover: concrete/brick planter with shrubs, or green HK utility cabinet.
function addCover(b, R, M, L, ob, out, rnd) {
  const g = L.ground;
  for (const cv of P.cover || []) {
    const hw = cv.w / 2, hd = cv.d / 2;
    if (!clear(ob, cv.x - hw, cv.z - hd, cv.x + hw, cv.z + hd)) { out.skipped.push('cover ' + cv.x); continue; }
    const lb = lifted(b, g.heightAt(cv.x, cv.z));
    if (cv.kind === 'box') {
      lb.box(R.conc, cv.x, 0.08, cv.z, cv.w + 0.14, 0.16, cv.d + 0.14, { collide: false });
      lb.box(R.green, cv.x, cv.h / 2 + 0.08, cv.z, cv.w, cv.h - 0.12, cv.d, { surface: 'metal' });
      lb.box(R.dark, cv.x, cv.h * 0.62, cv.z + hd + 0.015, cv.w * 0.65, 0.28, 0.03, { collide: false });
      lb.box(R.dark, cv.x, cv.h * 0.62, cv.z - hd - 0.015, cv.w * 0.65, 0.28, 0.03, { collide: false });
    } else {
      lb.box(M.plaster, cv.x, cv.h / 2, cv.z, cv.w, cv.h, cv.d, { surface: 'concrete' });
      lb.box(R.conc, cv.x, cv.h + 0.04, cv.z, cv.w + 0.12, 0.08, cv.d + 0.12, { collide: false });
      const yTop = g.heightAt(cv.x, cv.z) + cv.h;
      for (let i = -1; i <= 1; i++) floraOf(L).taro(cv.x + i * (cv.w * 0.3), yTop, cv.z, 0.5, rnd, 3);
    }
    out.walls++;
  }
}

// Find a nearby position for a visual-only prop (bike or pot) that clears all solid colliders.
function nudgeClear(cols, g, x, z, hx, hz, h) {
  const dirs = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
  for (const dist of [0, 0.25, 0.5, 0.75, 1.0, 1.3]) {
    for (const [dx, dz] of dirs) {
      if (dist === 0 && (dx || dz)) continue;
      if (dist > 0 && !dx && !dz) continue;
      const nx = x + dx * dist, nz = z + dz * dist, ny = g.heightAt(nx, nz);
      if (boxFreeOfCols(cols, nx - hx, ny, nz - hz, nx + hx, ny + h, nz + hz)) return [nx, nz, ny];
    }
  }
  return null;
}

// Batched parked village bicycles (frames + rubber tyres, visual only: 2 draw calls total).
function addBikes(b, R, M, L, ob) {
  const g = L.ground, frame = new Tris(), tyre = new Tris();
  // Connected 12-segment wheel ring (outer tread, inner rim, both sides) + hub and crossed spokes.
  const putWheel = (cx, y, cz, c, s, r) => {
    const seg = 12, ri = r - 0.045, hw = 0.022, nSide = [-s, 0, -c];
    const pt = (u, v, t) => [cx + u * c + t * s, y + v, cz - u * s + t * c];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const oL0 = pt(c0 * r, s0 * r, -hw), oL1 = pt(c1 * r, s1 * r, -hw), oR0 = pt(c0 * r, s0 * r, hw), oR1 = pt(c1 * r, s1 * r, hw);
      const iL0 = pt(c0 * ri, s0 * ri, -hw), iL1 = pt(c1 * ri, s1 * ri, -hw), iR0 = pt(c0 * ri, s0 * ri, hw), iR1 = pt(c1 * ri, s1 * ri, hw);
      const nOut = [Math.cos(am) * c, Math.sin(am), -Math.cos(am) * s];
      tyre.face([oL0, oL1, oR1, oR0], nOut);
      tyre.face([iL1, iL0, iR0, iR1], [-nOut[0], -nOut[1], -nOut[2]]);
      tyre.face([iL0, oL0, oL1, iL1], nSide);
      tyre.face([oR0, iR0, iR1, oR1], [-nSide[0], 0, -nSide[2]]);
    }
    frame.box(cx, cz, 0.03, 0.03, y - ri - 0.01, y + ri + 0.01, Math.atan2(s, c)); // vertical spoke
    frame.box(cx, cz, ri * 2 + 0.02, 0.03, y - 0.015, y + 0.015, Math.atan2(s, c)); // horizontal spoke / hub
  };
  for (const [bx, bz, yaw] of P.bikes || []) {
    if (!clear(ob, bx - 0.3, bz - 0.3, bx + 0.3, bz + 0.3, { house: 0.1, corridor: 0.05 })) continue;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const hx = 0.86 * Math.abs(c) + 0.30 * Math.abs(s), hz = 0.86 * Math.abs(s) + 0.30 * Math.abs(c);
    const pos = nudgeClear(b.colliders, g, bx, bz, hx, hz, 1.0);
    if (!pos) continue;
    const [x, z] = pos;
    if (villageBike(b, x, Math.min(pos[2], g.heightAt(x + 0.52 * c, z - 0.52 * s), g.heightAt(x - 0.52 * c, z + 0.52 * s)) - 0.01, z, yaw, x * 7 + z)) continue; // the scanned bicycle
    const W = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    const [wx0, wz0] = W(-0.52, 0), [wx1, wz1] = W(0.52, 0);
    const y = Math.min(pos[2], g.heightAt(wx0, wz0), g.heightAt(wx1, wz1)) - 0.01;
    putWheel(wx0, y + 0.31, wz0, c, s, 0.31);
    putWheel(wx1, y + 0.31, wz1, c, s, 0.31);
    frame.box(x, z, 1.06, 0.04, y + 0.66, y + 0.70, yaw); // top tube
    frame.box(x, z, 1.06, 0.04, y + 0.30, y + 0.34, yaw); // down/chain stay reaching both axles
    const [sx, sz] = W(-0.18, 0), [hx2, hz2] = W(0.48, 0);
    frame.box(sx, sz, 0.04, 0.04, y + 0.32, y + 0.86, yaw); // seat post
    tyre.box(sx, sz, 0.24, 0.14, y + 0.84, y + 0.90, yaw);  // saddle
    frame.box(hx2, hz2, 0.04, 0.04, y + 0.30, y + 0.94, yaw); // fork/stem to front axle
    frame.box(hx2, hz2, 0.05, 0.56, y + 0.92, y + 0.96, yaw); // handlebars
  }
  if (!frame.empty) b.add(R.galv, frame.geo());
  if (!tyre.empty) b.add(M.rubber || R.dark, tyre.geo());
}

// Batched generic community railing banners (invented public-service text only, 1 draw call, no colliders).
let bannerMat = null;
function bannerMaterial() {
  if (bannerMat) return bannerMat;
  if (typeof document === 'undefined') return (bannerMat = nwMat('board', [1, 1, 1], [0, 0, 1, 0]));
  const W = 512, H = 512, cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d'), rows = 5, ch = H / rows, font = '"PingFang HK","Heiti TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif';
  const items = [
    ['保持村內清潔', 'KEEP VILLAGE CLEAN', '#1b4f8a', '#f5f4ef'],
    ['慢駛小心行人', 'DRIVE SLOWLY', '#e0ad18', '#14321c'],
    ['愛護郊野環境', 'PROTECT NATURE', '#1e5c3a', '#f4f2ea'],
    ['小心單車行人', 'WATCH FOR CYCLISTS', '#9c221b', '#f6f3ec'],
    ['切勿亂拋垃圾', 'NO LITTERING', '#235e56', '#f4f2ea'],
  ];
  items.forEach(([zh, en, bg, fg], i) => {
    const oy = i * ch;
    ctx.fillStyle = bg; ctx.fillRect(0, oy, W, ch);
    ctx.strokeStyle = fg; ctx.lineWidth = 4; ctx.strokeRect(8, oy + 8, W - 16, ch - 16);
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 42px ' + font; ctx.fillText(zh, W / 2, oy + ch * 0.38, W - 36);
    ctx.font = '600 20px ' + font; ctx.fillText(en, W / 2, oy + ch * 0.74, W - 36);
  });
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  bannerMat = nwMat('board', [1, 1, 1], [0, 0, 1, 0], { std: { map: t } });
  return bannerMat;
}

function addBanners(b, g) {
  const t = new Tris(), w = 1.9, h = 0.66;
  for (const bn of P.banners || []) {
    const y = g.heightAt(bn.x, Math.max(-14, Math.min(66, bn.z))) + (bn.z < -14 ? 0.54 : 1.18), c = Math.cos(bn.yaw), s = Math.sin(bn.yaw);
    const dx = c * w / 2, dz = -s * w / 2, v0 = 1 - (bn.cell + 1) / 5, v1 = 1 - bn.cell / 5;
    t.quad([[bn.x - dx, y, bn.z - dz], [bn.x + dx, y, bn.z + dz], [bn.x + dx, y + h, bn.z + dz], [bn.x - dx, y + h, bn.z - dz]], [s, 0, c], [[0, v0], [1, v0], [1, v1], [0, v1]]);
  }
  if (!t.empty) b.add(bannerMaterial(), t.geo());
}

// b: WorldBuilder, M: materials, L: village layout. -> counts, and the placements the guards left out
export function buildProps(b, M, L) {
  const R = propMaterials(M), ob = obstacles(L), g = L.ground, rnd = rng(P.seed + 11), c0 = b.colliders.length;
  const RP = { ...R, pole: R.green };
  const out = { colliders: 0, vehicles: 0, lamps: 0, walls: 0, skipped: [] };
  const flat = (x0, z0, x1, z1) => {
    const ys = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => g.heightAt(x, z));
    return Math.max(...ys) - Math.min(...ys) <= 0.3;
  };
  const bays = [];

  for (const s of P.vehicle.spots) {
    const look = P.vehicle.looks[s.look], spec = CAR_TYPES[look.type], hl = (spec.L + 0.1) / 2, hw = (spec.W + 0.1) / 2;
    const at = s.route !== undefined ? beside(L.routes[s.route], s.x, s.z, s.side, hl, hw) : s;
    const ex = at.ax === 'x' ? hl : hw, ez = at.ax === 'x' ? hw : hl;
    if (!clear(ob, at.x - ex, at.z - ez, at.x + ex, at.z + ez) || !flat(at.x - ex, at.z - ez, at.x + ex, at.z + ez)) { out.skipped.push('vehicle ' + s.look); continue; }
    park(b, M, look, at.x, at.z, at.ax, at.face, g.heightAt(at.x, at.z));
    if (s.route === 0 && at.ax === 'x') bays.push({ x: at.x, z: at.z, ex, ez });
    out.vehicles++;
  }
  layParking(b, g, bays);
  const poolMat = namwaiLampPoolMat();
  const placed = [];
  for (const [x, z, ax, face] of P.lamp.spots) {
    if (!clear(ob, x - 0.15, z - 0.15, x + 0.15, z + 0.15, { edge: P.clear.wallEdge })) { out.skipped.push('lamp ' + x + ',' + z); placed.push(null); continue; }
    placed.push({ x, z, y: g.heightAt(x, z) });
    const dx = ax === 'x' ? face : 0, dz = ax === 'x' ? 0 : face;
    streetLamp(lifted(b, g.heightAt(x, z)), RP, x, z, dx, dz, P.lamp.h);
    b.add(poolMat, lampPoolGeo(x + dx * 1.6, z + dz * 1.6, g.heightAt));
    out.lamps++;
  }
  dressPoles(b, RP, L, placed);
  stop(b, R, M, L, ob, out, flat);
  for (const s of P.sign) sign(b, R, L, ob, out, s);
  toilet(b, R, M, L, ob, out);
  nullah(b, R, M, L, ob, out, rnd);
  for (const w of P.wall) {
    const t = w.kind === 'rail' ? 0.12 : 0.24, e = P.clear.wallEnd, along = w.ax === 'x';
    for (const [s, a1, k] of levelRuns(g, w.ax, w.at, w.a0, w.a1)) {
      const x0 = along ? s - e : w.at - t / 2, x1 = along ? a1 + e : w.at + t / 2, z0 = along ? w.at - t / 2 : s - e, z1 = along ? w.at + t / 2 : a1 + e;
      if (!clear(ob, x0, z0, x1, z1, { edge: P.clear.wallEdge })) { out.skipped.push('wall ' + w.at); continue; }
      const lb = lifted(b, k), mid = (s + a1) / 2;
      if (w.kind === 'rail') guardrail(lb, R, w.ax, w.at, s, a1, { h: w.h });
      else {
        wallRun(lb, nwConc(P.wallRgb), w.ax, w.at, s, a1, 0, w.h, t, [], { surface: 'concrete' });
        lb.box(R.conc, along ? mid : w.at, w.h + 0.04, along ? w.at : mid, along ? a1 - s : t + 0.08, 0.08, along ? t + 0.08 : a1 - s, { collide: false });
        if (w.kind === 'fence') guardrail(lifted(b, k + w.h + 0.06), { ...R, galv: R.dark }, w.ax, w.at, s, a1, { h: 0.55 });
        if (w.gate && a1 - s >= 3.2) {
          const gw = 1.8, gh = w.h + 0.36, pt = 0.28, wm = nwConc(P.wallRgb);
          for (const side of [-gw / 2 - pt / 2, gw / 2 + pt / 2]) {
            lb.box(wm, along ? mid + side : w.at, gh / 2, along ? w.at : mid + side, pt, gh, pt, { collide: false });
            lb.box(R.conc, along ? mid + side : w.at, gh + 0.04, along ? w.at : mid + side, pt + 0.08, 0.08, pt + 0.08, { collide: false });
          }
          const gMat = w.kind === 'fence' ? R.dark : R.white;
          lb.box(gMat, along ? mid : w.at, gh * 0.48, along ? w.at : mid, along ? gw : t + 0.04, gh * 0.82, along ? t + 0.04 : gw, { collide: false });
          lb.box(R.dark, along ? mid : w.at, gh * 0.48, along ? w.at : mid, along ? 0.03 : t + 0.06, gh * 0.82, along ? t + 0.06 : 0.03, { collide: false });
        }
      }
      out.walls++;
    }
  }
  addCover(b, R, M, L, ob, out, rnd);
  addBikes(b, R, M, L, ob);
  addBanners(b, g);
  namwaiScene(b, g);
  for (const [x, z] of P.bin) if (clear(ob, x - 0.3, z - 0.3, x + 0.3, z + 0.3)) litterBin(lifted(b, g.heightAt(x, z)), { ...R, pole: R.dark }, x, z); else out.skipped.push('bin ' + x + ',' + z);
  for (const [x, z] of P.bollard) if (clear(ob, x - 0.15, z - 0.15, x + 0.15, z + 0.15)) bollard(lifted(b, g.heightAt(x, z)), R, x, z); else out.skipped.push('bollard ' + x + ',' + z);

  const plants = buildPlants(b, M, L, ob);
  out.colliders = b.colliders.length - c0;
  out.skipped.push(...plants.skipped);
  return { ...out, ...plants, skipped: out.skipped };
}
