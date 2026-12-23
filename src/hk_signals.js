// Central's street systems: three-aspect traffic signals and pedestrian signals that run a cycle (the lamp
// materials are switched every frame by src/hk_frame.js through `signalStep`), round and square sign plates
// with symbols only, glazed stop shelters with a timetable case and a route diagram (generic), and the
// fixings of the pedestrian railings. Everything hangs on poles the map already had: no new colliders.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { boxGeo, cylGeo, place, rodGeo } from './geo.js';
import { nearBuilder, nearKit, sheetQuad } from './hk_near.js';
import { HK_SIGNALS as C, HK_STREET as S } from './hk_config.js';

const DARK = [0.035, 0.037, 0.04], GALV = [0.55, 0.57, 0.58], STEEL = [0.2, 0.21, 0.22];
const COL = { r: [1, 0.06, 0.03], a: [1, 0.55, 0.04], g: [0.05, 1, 0.45] };
const lamps = new WeakMap();
// One material per lamp colour and signal group; userData.hkLamp names it for the frame step.
function lampMat(M, key) {
  if (!lamps.has(M)) lamps.set(M, {});
  const set = lamps.get(M);
  if (!set[key]) {
    const ped = key[0] === 'p', c = COL[key[ped ? 1 : 0]];
    set[key] = ped ? nearKit(M).lit.clone() : new THREE.MeshStandardMaterial({ color: new THREE.Color(c[0] * 0.12, c[1] * 0.12, c[2] * 0.12), emissive: new THREE.Color(...c), roughness: 0.25 });
    if (ped) { set[key].onBeforeCompile = nearKit(M).lit.onBeforeCompile; set[key].customProgramCacheKey = nearKit(M).lit.customProgramCacheKey; } else withAO(set[key], 'simple-hk', M.airHook);
    set[key].userData.hkLamp = key;
  }
  return set[key];
}

// Which lamps are lit at time t (s). Vehicles: green, amber, red, red with amber; the two groups half a cycle
// apart. Pedestrians cross while their road's traffic is held; the green man flashes before it ends.
export function signalStep(key, t) {
  const ped = key[0] === 'p', kind = key[ped ? 1 : 0], p = (t + (key[key.length - 1] === '1' ? C.cycle / 2 : 0)) % C.cycle, [g, a, r] = C.phase;
  if (ped) return kind === 'g' ? p > a + 1.5 && p < r - 2 && (p < r - 5 || p % 0.6 < 0.3) : !(p > a + 1.5 && p < r - 2);
  return kind === 'g' ? p < g : kind === 'a' ? (p >= g && p < a) || p >= r : p >= a;
}

function head(b, M, D, x, z, dx, dz, group) {
  const ry = Math.atan2(dx, dz), y = 3.05, at = (g, lx, ly, lz) => place(g.translate(lx, ly, lz), x, y, z, ry);
  D.P(at(boxGeo(0.28, 0.98, 0.2, 0.03), 0, 0, 0), ...DARK);
  D.P(at(boxGeo(0.52, 1.2, 0.015), 0, 0, -0.06), 0.02, 0.02, 0.02);
  for (const [w, h, lx, ly] of [[0.52, 0.03, 0, 0.585], [0.52, 0.03, 0, -0.585], [0.03, 1.2, 0.245, 0], [0.03, 1.2, -0.245, 0]]) D.p(at(boxGeo(w, h, 0.004), lx, ly, -0.05), 0.85, 0.85, 0.82);
  ['r', 'a', 'g'].forEach((k, i) => {
    const ly = 0.31 - i * 0.31;
    b.add(lampMat(M, k + group), at(cylGeo(0.092, 0.092, 0.02, 16).rotateX(Math.PI / 2), 0, ly, 0.104));
    D.P(at(boxGeo(0.25, 0.015, 0.2), 0, ly + 0.115, 0.2), ...DARK);                              // hood: top and cheeks
    for (const s of [-1, 1]) D.p(at(boxGeo(0.015, 0.16, 0.16), s * 0.118, ly + 0.03, 0.18), ...DARK);
  });
}
function pedHead(b, M, D, x, z, dx, dz, group) {
  const ry = Math.atan2(dx, dz);
  D.P(place(boxGeo(0.3, 0.62, 0.16, 0.02), x, 2.3, z, ry), ...DARK);
  for (const [k, ly] of [['r', 0.145], ['g', -0.145]]) b.add(lampMat(M, 'p' + k + group), sheetQuad(k === 'r' ? 'pedR' : 'pedG', x + dx * 0.083, 2.3 + ly, z + dz * 0.083, 0.24, 0, ry, 0.24));
  D.p(place(boxGeo(0.32, 0.02, 0.24), x + dx * 0.04, 2.62, z + dz * 0.04, ry), ...DARK);
  D.p(place(boxGeo(0.12, 0.2, 0.08, 0.015), x - dx * 0.08, 1.15, z - dz * 0.08, ry), 0.8, 0.62, 0.08);   // push-button box on pole
  D.m(place(cylGeo(0.022, 0.022, 0.02, 8).rotateX(Math.PI / 2), x - dx * 0.035, 1.13, z - dz * 0.035, ry), ...GALV);
}
// Sign plate on a pole at (px, pz) facing (dx, dz): the plate, a backing and two clamp bands.
function plateOn(D, name, px, pz, y, dx, dz, size = 0.6) {
  const ry = Math.atan2(dx, dz), x = px + dx * 0.1, z = pz + dz * 0.1;
  D.plate(name, x + dx * 0.006, y, z + dz * 0.006, size, size, ry);
  D.m(place(name === 'warn' || name === 'cross' || name === 'park' ? boxGeo(size * 0.96, size * 0.96, 0.006) : cylGeo(size * 0.49, size * 0.49, 0.006, 20).rotateX(Math.PI / 2), x, y, z, ry), ...GALV);
  for (const s of [-1, 1]) D.m(place(boxGeo(0.17, 0.03, 0.12), px + dx * 0.03, y + s * size * 0.3, pz + dz * 0.03, ry), ...GALV);
}

// Glass canopy on a steel frame over (x, z), w x d, at height y: tubes, purlins, tinted panes, a gutter, litter on top.
function glassRoof(b, M, D, x, z, w, d, y) {
  for (const s of [-1, 1]) { D.P(place(boxGeo(w, 0.06, 0.05), x, y, z + s * d / 2), ...STEEL); D.P(place(boxGeo(0.05, 0.06, d), x + s * w / 2, y, z), ...STEEL); }
  for (let i = 1; i < 4; i++) D.P(place(boxGeo(0.035, 0.05, d), x - w / 2 + w * i / 4, y, z), ...STEEL);
  b.add(M.hkCarGlass, place(boxGeo(w - 0.04, 0.012, d - 0.04), x, y + 0.03, z));
  D.p(place(boxGeo(w + 0.06, 0.07, 0.09, 0.02), x, y - 0.02, z - d / 2 - 0.06), ...STEEL);
  D.mark('leaf0', x + w * 0.2, z, 0.9, 0.9, 0.7, y + 0.04); D.mark('leaf1', x - w * 0.3, z + 0.2, 0.8, 0.8, 2, y + 0.04);
}
// A case on a wall or pole: frame, a sheet behind glass, lit when `lit`.
function caseOn(D, name, x, y, z, w, h, ry, lit) {
  D.P(place(boxGeo(w + 0.07, h + 0.07, 0.05, 0.01), x, y, z, ry), ...STEEL);
  (lit ? D.lit : D.plate)(name, x + Math.sin(ry) * 0.027, y, z + Math.cos(ry) * 0.027, w, h, ry);
}

// Tram stop: the cantilever's roof glazed, a timetable case and a route diagram on its post.
export function tramShelter(b, M, x, z) {
  const D = nearBuilder(b, M);
  glassRoof(b, M, D, x, z - 0.4, 4.15, 1.65, 2.9);
  caseOn(D, 'times', x + 0.1, 1.55, z, 0.5, 0.5, Math.PI / 2, false); caseOn(D, 'route', x - 0.1, 1.55, z, 0.5, 0.5, -Math.PI / 2, false);
  D.p(place(boxGeo(0.26, 0.015, 0.26), x, 0.008, z), ...STEEL);
  for (const [ox, oz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) D.m(place(cylGeo(0.014, 0.014, 0.03, 6), x + ox * 0.1, 0.02, z + oz * 0.1), ...GALV);
  D.mark('gum', x + 0.9, z - 0.5, 1.2, 1.2); D.mark('butts', x - 1.1, z - 0.4, 0.9, 0.9, 1);
}
// Bus shelter: glazed roof, and on the solid back panel a lit poster case, the timetable and the route diagram.
export function shelterDress(b, M, x, z, faceZ, w, d, H) {
  const D = nearBuilder(b, M), back = z - faceZ * d / 2 + faceZ * 0.035, ry = faceZ > 0 ? 0 : Math.PI;
  glassRoof(b, M, D, x, z, w + 0.3, d + 0.3, H + 0.02);
  caseOn(D, 'poster', x - w * 0.22, 1.3, back, 1.1, 1.45, ry, true); caseOn(D, 'times', x + w * 0.2, 1.5, back, 0.55, 0.55, ry, false); caseOn(D, 'route', x + w * 0.38, 1.5, back, 0.4, 0.4, ry, false);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) D.p(place(boxGeo(0.2, 0.012, 0.2), x + sx * w / 2, 0.006, z + sz * d / 2), ...STEEL);
  D.mark('gum', x, z + faceZ * 0.9, 1.6, 1.3); D.mark('butts', x + 1.2, z + faceZ * 0.7, 0.9, 0.9, 2); D.mark('shade', x, z, w + 1.4, d + 1.4);
}

// Railing fixings: a bolted base plate and a cap on every post of a guardrail run (same spacing as guardrail()).
export function railFixings(b, M, axis, at, a0, a1, y0 = 0, h = 1.1) {
  const D = nearBuilder(b, M), len = a1 - a0, n = Math.max(1, Math.round(len / 2.5));
  if (len < 0.3) return;
  for (let i = 0; i <= n; i++) {
    const a = a0 + len * i / n, x = axis === 'x' ? a : at, z = axis === 'x' ? at : a;
    D.m(place(boxGeo(0.17, 0.012, 0.13), x, y0 + 0.006, z, axis === 'x' ? 0 : Math.PI / 2), ...GALV);
    D.m(place(boxGeo(0.09, 0.018, 0.09, 0.005), x, y0 + h + 0.008, z), ...GALV);
    for (const s of [-1, 1]) D.m(place(cylGeo(0.011, 0.011, 0.02, 6), x + (axis === 'x' ? s * 0.06 : 0), y0 + 0.018, z + (axis === 'x' ? 0 : s * 0.06)), 0.3, 0.3, 0.31);
  }
}

export function buildSignals(b, M) {
  const D = nearBuilder(b, M);
  for (const [px, pz, dx, dz, group, ped] of C.heads) {
    const sx = -dz * C.side(px, pz, dx, dz), sz = dx * C.side(px, pz, dx, dz); // the head hangs on the road side of its pole
    if (ped) { pedHead(b, M, D, px + dx * 0.16, pz + dz * 0.16, dx, dz, group); continue; }
    head(b, M, D, px + sx * 0.3, pz + sz * 0.3, dx, dz, group);
    D.P(place(boxGeo(0.34, 0.05, 0.05), px + sx * 0.15, 3.35, pz + sz * 0.15, Math.atan2(-sz, sx)), ...STEEL);
    D.P(place(boxGeo(0.34, 0.05, 0.05), px + sx * 0.15, 2.75, pz + sz * 0.15, Math.atan2(-sz, sx)), ...STEEL);
  }
  for (const [px, pz] of C.poles) { D.P(place(cylGeo(0.055, 0.055, 3.75, 10), px, 1.875, pz), ...STEEL); D.p(place(cylGeo(0.11, 0.12, 0.2, 10), px, 0.3, pz), 0.75, 0.6, 0.08); D.mark('shade', px, pz, 0.7, 0.7); }
  for (const [sx, z0, z1] of C.stop) D.mark('white', sx, (z0 + z1) / 2, 0.3, z1 - z0, 0, 0.0135); // stop lines
  for (const [name, px, pz, y, dx, dz, size] of C.plates) plateOn(D, name, px, pz, y, dx, dz, size);
}
