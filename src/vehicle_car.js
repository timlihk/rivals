// Assembles a road vehicle from the kit: sculpted lofted body (vehicle_body.js), front and rear fascia
// panels with their lamps, grille and plates (vehicle_fascia.js, vehicle_lamps.js), trim and cabin
// (vehicle_details.js), wheels (props_wheels.js) and its look (vehicle_look.js) at each detail level,
// and hands it to the map's vehicle batch (vehicle_batch.js). Visual only: callers add the collider.
import * as THREE from 'three';
import { bodyShape, buildBody, archWarp } from './vehicle_body.js';
import { addFascia } from './vehicle_fascia.js';
import { headLamp, tailLamp, fogLamp, plate, grilleBars } from './vehicle_lamps.js';
import { addDetails, addMidDetails } from './vehicle_details.js';
import { wheelParts } from './props_wheels.js';
import { paintFn, dentsFor, WEAR } from './vehicle_look.js';
import { transformParts, vgeo, lin } from './vehicle_mesh.js';
import { addVehicleKit } from './vehicle_batch.js';
import { withoutMarks } from './damage_skip.js';

const SHAPES = new Map();
export const shapeOf = (spec) => { if (!SHAPES.has(spec)) SHAPES.set(spec, bodyShape(spec)); return SHAPES.get(spec); };
const empty = () => ({ paint: [], trim: [], glass: [], plate: [], tyre: [] });

// Body, fascias, detail and glass in vehicle space for one level ('near' | 'mid' | 'far' | 'shadow').
export function bodyParts(spec, rgb, vr, lod) {
  const sh = shapeOf(spec), res = lod === 'shadow' ? 'hull' : lod;
  const look = { paintFn: paintFn(spec, rgb, vr), broken: vr.broken, crazed: vr.crazed, lit: vr.lit, glassAux: [0, Math.min(0.8, vr.dust * WEAR.glassFilm), 0],
    warp: archWarp(sh, spec.flare, res === 'near' ? dentsFor(spec, vr) : []) };
  const body = buildBody(sh, res, look), P = empty();
  P.paint.push(...body.paint); P.trim.push(...body.trim); P.glass.push(...body.glass);
  if (lod === 'shadow') return { ...empty(), paint: P.paint, trim: P.trim };
  const F = spec.front ? addFascia(sh, P, 0, res, look) : {}, R = spec.rear ? addFascia(sh, P, 1, res, look) : {};
  if (lod === 'far') return P;
  if (F.plate) plate(P, F.plate, 1, vr.plate || 0);
  if (R.plate) plate(P, R.plate, -1, vr.plate || 0);
  if (lod === 'mid') { addMidDetails(sh, P, look, spec); return P; }
  for (const s of ['R', 'L']) {
    if (F['head' + s]) headLamp(P, F['head' + s], vr.lit);
    if (F['fog' + s]) fogLamp(P, F['fog' + s]);
    if (R['tail' + s]) tailLamp(P, R['tail' + s], vr.lit);
  }
  const fr = spec.front || {};
  if (F.grille) grilleBars(P, F.grille, fr.slats ?? 3, fr.grilleTop ?? 'chrome');
  if (F.intake) grilleBars(P, F.intake, fr.intakeSlats ?? 2, null, 0.02);
  addDetails(sh, P, look, spec);
  return P;
}

// The four wheels in vehicle space: corner k (0 front-left, 1 front-right, 2 rear-left, 3 rear-right).
export function carWheels(spec, vr, lod) {
  const P = empty(), sh = shapeOf(spec), { r, w } = spec.tyre;
  spec.axles.forEach((ax, a) => {
    for (const s of [1, -1]) {
      const k = a * 2 + (s > 0 ? 1 : 0), z = s * (sh.hwAt(ax) - w / 2 - 0.012);
      wheelParts(P, ax, r, z, { r, w, side: s, lod, style: spec.wheel || 'alloy5', flat: vr.flat === k, missing: vr.blocks === k, dirt: Math.min(1, 0.25 + vr.dirt * 0.6) });
    }
  });
  return P;
}

// Concrete blocks under the corner whose wheel is missing (vehicle space).
function blocks(spec, vr) {
  if (vr.blocks < 0) return [];
  const ax = spec.axles[vr.blocks >> 1], s = vr.blocks & 1 ? 1 : -1, z = s * (spec.W / 2 - 0.25), out = [];
  for (let i = 0; i < 2; i++) {
    const g = new THREE.BoxGeometry(0.39, 0.105, 0.19);
    g.rotateY(i * 1.4 + 0.2); g.translate(ax - 0.05, 0.0525 + i * 0.105, z);
    out.push(vgeo(g, lin([0.5, 0.49, 0.46]), [0.95, 0, 0]));
  }
  return out;
}

// Sag towards a flat corner.
function tiltFor(spec, vr) {
  const tilt = new THREE.Matrix4();
  if (vr.flat < 0) return tilt;
  const s = vr.flat & 1 ? 1 : -1, front = vr.flat < 2 ? 1 : -1, drop = spec.tyre.r * 0.16;
  tilt.makeRotationFromEuler(new THREE.Euler(s * drop / 2 / spec.W * 2, 0, -front * drop / 2 / (spec.axles[0] - spec.axles[1]), 'XYZ'));
  return tilt.premultiply(new THREE.Matrix4().makeTranslation(0, -drop / 4, 0));
}

// Everything for one level, in vehicle space.
export function vehicleParts(spec, rgb, vr, lod) {
  const P = transformParts(bodyParts(spec, rgb, vr, lod), tiltFor(spec, vr));
  if (lod === 'shadow') return P;
  const W = carWheels(spec, vr, lod);
  for (const k of Object.keys(P)) P[k].push(...(W[k] || []));
  P.tyreSrc = W.tyreSrc;
  P.trim.push(...blocks(spec, vr));
  return P;
}

// o.roofRgb: a second colour on the roof panel (a Hong Kong taxi's silver top): every paint vertex that faces up
// within ROOF_BAND of the body's highest point.
const ROOF_BAND = 0.09, ROOF_UP = 0.55;
function roofPaint(geos, spec, rgb) {
  const c = lin(rgb), top = Math.max(...spec.top.map((p) => p[1])) - ROOF_BAND;
  for (const g of geos) {
    const p = g.attributes.position, n = g.attributes.normal, col = g.attributes.color;
    if (!p || !n || !col) continue;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > top && n.getY(i) > ROOF_UP) col.setXYZ(i, c[0], c[1], c[2]);
  }
}

// Places a car of type `spec` centred at (x, z), front towards +x turned by ry. o.lite: one mid-detail
// set at every distance (for maps at their triangle limit).
function placeVehicleBuild(b, M, spec, x, z, ry, rgb, vr, o = {}) {
  const matrix = new THREE.Matrix4().makeTranslation(x, o.y || 0, z).multiply(new THREE.Matrix4().makeRotationY(ry));
  const key = [spec.kind, rgb.join(','), JSON.stringify(vr)].join('|') + (o.noPlate ? '|np' : '') + (o.roofRgb ? '|rf' + o.roofRgb.join(',') : '');
  addVehicleKit(b, M, { key, matrix, x, z, lite: !!o.lite, spec, vr, build: (lod) => {
    const parts = vehicleParts(spec, rgb, vr, lod);
    if (o.noPlate) parts.plate = [];
    if (o.roofRgb && lod !== 'shadow') roofPaint(parts.paint, spec, o.roofRgb);
    return parts;
  } });
}

// the colliders it adds never take building damage (src/damage_skip.js)
export const placeVehicle = (b, ...rest) => withoutMarks(b, () => placeVehicleBuild(b, ...rest));
