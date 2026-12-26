// Pack-safe real-vehicle runtime: decodes GLBs from the pack source or optional fallback loader.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { prepareModel, emptyParts, CORNERS, PANE_KEYS } from './vehicle_real_geometry.js';
import { bindAfterBuild, damageHandle } from './vehicle_real_damage.js';
import { REAL_VEHICLE as CFG, REAL_VEHICLE_META as META, ENABLED_REAL_TYPES } from './vehicle_real_config.js';
import { runSlice } from './slice_job.js';
import { boxFaces, boxFilm, dressBox } from './vehicle_real_box.js';
import { paintFn, pickVariant, hash01, WEAR } from './vehicle_look.js';
import { vehicleMaterials } from './vehicle_paint.js';
import { decalUv } from './vehicle_decals.js';
import { mergeAll, vgeo, lin } from './vehicle_mesh.js';
import { placeVehicle as procedural, vehicleParts as proceduralParts } from './vehicle_car.js';
import { addVehicleKit } from './vehicle_batch.js';
import { boxTruck as proceduralTruck } from './vehicle_truck.js';
import { cabColour, HL, W, H } from './vehicle_truck_dims.js';
import { withoutMarks } from './damage_skip.js';

const ready = new Map(), pending = new Map(), nextSlice = () => new Promise(ok => setTimeout(ok, 0));
let vehicleSource = null, fallbackLoader = null, enabledSet = new Set(ENABLED_REAL_TYPES);

export const setRealVehicleSource = (fn) => { vehicleSource = typeof fn === 'function' ? fn : null; };
export const setRealVehicleFallback = (fn) => { fallbackLoader = typeof fn === 'function' ? fn : null; };
export const setEnabledRealTypes = (t) => { enabledSet = new Set(Array.isArray(t) ? t : ENABLED_REAL_TYPES); };
export const isEnabledRealType = (t) => enabledSet.has(t);
export const hasRealVehicle = (t) => ready.has(t);
export const canUseRealVehicle = (t) => enabledSet.has(t) && ready.has(t);
export const realMapOpts = (o = {}) => (o.lite ? { ...o, lite: false, lodDist: CFG.liteLodDist } : o);

async function vehicleBytes(type) {
  const src = vehicleSource || globalThis.__RIVALS_VEHICLE_SOURCE__;
  if (typeof src === 'function') {
    let b = null;
    try { b = await src(type); } catch { b = null; }
    if (b && b.byteLength) return b instanceof Uint8Array ? b : new Uint8Array(b);
  }
  if (fallbackLoader) return fallbackLoader(type);
  throw new Error('No source: ' + type);
}

export function preloadRealVehicle(type, { budgetMs = CFG.sliceMs, schedule = nextSlice } = {}) {
  if (!Object.hasOwn(META, type)) return Promise.reject(new Error('Unknown: ' + type));
  if (pending.has(type)) return pending.get(type);
  const job = (async () => {
    await schedule();
    const b = await vehicleBytes(type);
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
    const work = prepareModel(gltf.scene, META[type]);
    for (;;) {
      const step = runSlice(work, budgetMs);
      if (step.done) { ready.set(type, step.value); return step.value; }
      await schedule();
    }
  })().catch(e => { pending.delete(type); throw e; });
  pending.set(type, job);
  return job;
}

const boxFront = (model) => CFG.boxFront * model.fit.scale + model.fit.matrix.elements[12];
function painted(row, model, rgb, vr, roofRgb) {
  const g = row.g.clone(), { position: p, normal: n, color, aux } = g.attributes;
  const fn = paintFn(model.spec, rgb, vr), white = lin(CFG.freightColor), roof = roofRgb ? lin(roofRgb) : null;
  const bx = boxFront(model), [ry, rny] = CFG.taxiRoof, faces = row.role === 'paint_box' ? boxFaces(model, bx) : null;
  for (let i = 0; i < p.count; i++) {
    const px = p.getX(i), py = p.getY(i), ny = n.getY(i), at = [px, py, p.getZ(i)];
    const { c, a } = fn(at, [n.getX(i), ny, n.getZ(i)]);
    const box = row.role === 'paint_box' && px < bx, rf = roof && py > ry && ny > rny;
    color.setXYZ(i, ...(box ? white : rf ? roof : c));
    // the freight box carries its own road film (src/vehicle_real_box.js)
    aux.setXYZ(i, box && faces ? Math.min(1, a[0] + boxFilm(faces, at, n.getX(i))) : a[0], box ? 0 : rf ? 0.65 : a[1], a[2]);
  }
  return g;
}

function plates(geo, num) {
  const g = geo.clone(), uv = g.attributes.uv, [u0, v0, u1, v1] = decalUv('plate' + num);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}

function omitTriangles(g, omit) {
  const idx = g.index.array, k = [];
  for (let i = 0; i < idx.length; i += 3) if (!omit(idx[i])) k.push(idx[i], idx[i + 1], idx[i + 2]);
  g.setIndex(k);
}

export function realVehicleParts(spec, rgb, vr, lod, o = {}) {
  const model = ready.get(spec.kind);
  if (!model) throw new Error('Preload: ' + spec.kind);
  const P = emptyParts();
  if (lod === 'shadow') { P.paint.push(model.hull.clone()); return P; }
  const lv = model.levels[lod === 'near' ? 'near' : 'far'];
  P.paint.push(mergeAll(lv.paint.map(r => painted(r, model, rgb, vr, o.roofRgb))));
  const trim = lv.trim.geo.clone(), ta = trim.attributes.aux, tc = trim.attributes.color, tp = trim.attributes.position;
  for (let i = 0; i < ta.count; i++) {
    const z = ta.getZ(i);
    if (z <= 0) continue;
    if (!vr.lit) { ta.setZ(i, 0); continue; }
    const f = tp.getX(i) > 0, [tgt, fl, mx] = f ? CFG.headGlow : CFG.tailGlow;
    const base = f ? Math.max(tc.getX(i), tc.getY(i), tc.getZ(i)) : tc.getX(i);
    ta.setZ(i, z * vr.lit * Math.min(mx, tgt / Math.max(base, fl)));
  }
  if (vr.blocks >= 0) omitTriangles(trim, i => lv.trim.ids[i] === vr.blocks + 1);
  if (vr.flat >= 0) {
    const drop = model.spec.tyre.r * CFG.flatRadiusFraction;
    for (let i = 0; i < tp.count; i++) if (lv.trim.ids[i] === vr.flat + 1) tp.setY(i, Math.max(0, tp.getY(i) - drop));
  }
  P.trim.push(trim);
  if (model.spec.kind === 'boxtruck') { const faces = boxFaces(model, boxFront(model)); if (faces) dressBox(P, faces, lod === 'near'); }
  if (vr.blocks >= 0) {
    const { x, z } = model.wheels[CORNERS[vr.blocks]].center;
    for (let i = 0; i < 2; i++) P.trim.push(vgeo(new THREE.BoxGeometry(...CFG.blockSize).rotateY(i * 1.4 + 0.2).translate(x, (i + 0.5) * CFG.blockSize[1], z), lin(CFG.blockColor), [0.95, 0, 0]));
  }
  const glass = lv.window.g.clone(), ga = glass.attributes.aux;
  for (let i = 0; i < ga.count; i++) if (lv.window.ids[i]) ga.setY(i, Math.min(0.8, ga.getY(i) + vr.dust * WEAR.glassFilm));
  if (vr.crazed?.length) for (let i = 0; i < lv.window.ids.length; i++) if (vr.crazed.includes(PANE_KEYS[lv.window.ids[i]])) ga.setX(i, 1);
  if (vr.broken?.length) omitTriangles(glass, i => vr.broken.includes(PANE_KEYS[lv.window.ids[i]]));
  P.glass.push(glass);
  if (lod !== 'far' && !o.noPlate) P.plate.push(plates(model.levels.near.plates, vr.plate || 0));
  return P;
}

export const vehicleParts = (spec, rgb, vr, lod, o = {}) => (ready.has(spec.kind) ? realVehicleParts : proceduralParts)(spec, rgb, vr, lod, o);

function placeVehicleBuild(b, M, spec, x, z, ry, rgb, vr, o = {}) {
  const model = ready.get(spec.kind);
  if (!model) return procedural(b, M, spec, x, z, ry, rgb, vr, o);
  const matrix = new THREE.Matrix4().makeTranslation(x, o.y || 0, z).multiply(new THREE.Matrix4().makeRotationY(ry));
  const key = ['real', spec.kind, rgb.join(','), JSON.stringify(vr)].join('|') + (o.noPlate ? '|np' : '') + (o.roofRgb ? '|rf' + o.roofRgb.join(',') : '');
  addVehicleKit(b, M, { key, matrix, x, z, lite: !!o.lite, lodDist: o.lodDist, spec: spec.kind === 'boxtruck' ? null : spec, vr, build: lod => realVehicleParts(spec, rgb, vr, lod, o) });
  const dmg = damageHandle(model, vr);
  bindAfterBuild(b, matrix, model, dmg, vehicleMaterials(M));
  return dmg.handle;
}

export function boxTruckVisual(b, M, x, z, o = {}) {
  const model = ready.get('boxtruck');
  if (!model) return null;
  const ax = (o.axis || 'x') === 'x', dir = o.dir || 1, seed = o.seed || 0;
  const ry = ax ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? -Math.PI / 2 : Math.PI / 2);
  return placeVehicle(b, M, model.spec, x, z, ry, cabColour(seed)[0], { ...pickVariant(x, z, o), plate: Math.floor(hash01(seed, 8.3) * 8) }, o);
}

export function boxTruck(b, M, x, z, o = {}) {
  if (!ready.has('boxtruck')) return proceduralTruck(b, M, x, z, o);
  const handle = boxTruckVisual(b, M, x, z, o), ax = (o.axis || 'x') === 'x';
  const ex = ax ? HL : W / 2, ez = ax ? W / 2 : HL;
  b.collider(x - ex, 0, z - ez, x + ex, H, z + ez, { surface: 'metal' });
  return handle;
}

// the colliders it adds never take building damage (src/damage_skip.js)
export const placeVehicle = (b, ...rest) => withoutMarks(b, () => placeVehicleBuild(b, ...rest));
