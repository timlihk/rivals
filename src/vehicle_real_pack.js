// Pack-build glue + zero-hitch procedural -> real vehicle live swap (--packs builds only).
import * as THREE from 'three';
import { hookTree } from './gi_shader.js';
import { setRealVehicleBackend, vehiclePlanOf } from './vehicle_real_hook.js';
import { preloadRealVehicle, placeVehicle, boxTruck, boxTruckVisual, canUseRealVehicle, isEnabledRealType, setEnabledRealTypes, realMapOpts } from './vehicle_real_core.js';
import { placeVehicle as placeProc } from './vehicle_car.js';
import { boxTruck as procTruck } from './vehicle_truck.js';
import { REAL_VEHICLE as CFG, ENABLED_REAL_TYPES } from './vehicle_real_config.js';

setRealVehicleBackend({ canUse: canUseRealVehicle, placeVehicle, boxTruck, realOpts: realMapOpts });

const nextFrame = () => new Promise(r => (globalThis.requestAnimationFrame ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));
const drop = (ms) => { for (const m of ms || []) { m.parent?.remove(m); m.geometry?.dispose(); } };
export const mapNeedsVehicleSwap = (w) => !!vehiclePlanOf(w)?.entries.some(e => !e.isReal && canUseRealVehicle(e.type));
export const mapVehicleTypes = (w) => [...new Set((vehiclePlanOf(w)?.entries || []).map(e => e.type))];
// A placement the pack can draw once its model is decoded (mapNeedsVehicleSwap asks for it decoded already).
export const mapWantsRealVehicles = (w) => !!vehiclePlanOf(w)?.entries.some(e => !e.isReal && isEnabledRealType(e.type));

function put(b, M, e) {
  if (e.kind === 'truck') return canUseRealVehicle('boxtruck') ? (boxTruckVisual(b, M, e.x, e.z, e.o), true) : (procTruck(b, M, e.x, e.z, e.o), false);
  if (canUseRealVehicle(e.type)) { placeVehicle(b, M, e.spec, e.x, e.z, e.ry, e.rgb, e.vr, realMapOpts(e.o)); return true; }
  placeProc(b, M, e.spec, e.x, e.z, e.ry, e.rgb, e.vr, e.o); return false;
}

export async function swapMapVehicles(game, { sliceMs = CFG.swapSliceMs, schedule = nextFrame } = {}) {
  const w = game?.world, plan = vehiclePlanOf(w);
  if (!w || !mapNeedsVehicleSwap(w)) return { swapped: false };
  const tmp = { build: () => new THREE.Group(), collider() {} }, fl = [], tPrep = performance.now();
  let slices = 0;
  for (let i = 0; i < plan.entries.length;) {
    if (game.world !== w) { drop(tmp.build().children.slice()); return { swapped: false }; }
    const s0 = performance.now(); slices++;
    while (i < plan.entries.length) {
      fl[i] = put(tmp, plan.M, plan.entries[i++]);
      if (performance.now() - s0 >= sliceMs) break;
    }
    if (i < plan.entries.length) await schedule();
  }
  const prepMs = performance.now() - tPrep;
  await schedule();
  if (game.world !== w) { drop(tmp.build().children.slice()); return { swapped: false }; }
  const tSwap = performance.now(), next = tmp.build();
  hookTree(next);
  if (game.camera) next.userData.vehicleLod?.update(game.camera);
  const oldMs = w.userData.vehicleMeshes || w.children.filter(c => c.isBatchedMesh), newMs = next.userData.vehicleMeshes || next.children.slice();
  for (const m of newMs) w.add(m);
  drop(oldMs);
  Object.assign(w.userData, { vehicles: next.userData.vehicles || [], vehicleMeshes: newMs, vehicleLod: next.userData.vehicleLod || null });
  for (let i = 0; i < fl.length; i++) plan.entries[i].isReal = fl[i];
  game.destruct?.cars?.rebind?.(w.userData.vehicles);
  if (game.renderer?.shadowMap) game.renderer.shadowMap.needsUpdate = true;
  return (game.__vehSwapStats = { swapped: true, map: game.mapKey, swapMs: +(performance.now() - tSwap).toFixed(2), prepMs: +prepMs.toFixed(2), slices, realCount: fl.filter(Boolean).length, totalCount: fl.length });
}

let preloadJob = null, swapJob = null, activeReader = null, activeGame = null;
const trigger = (g) => (!g || !mapNeedsVehicleSwap(g.world) ? Promise.resolve({ swapped: false }) : swapJob || (g.__vehSwapPromise = swapJob = swapMapVehicles(g).catch(() => ({ swapped: false })).finally(() => { swapJob = null; })));

export async function ensureMapVehiclesReady(game, capMs = 4000) {
  // The pack is usually in hand while the menu is still up, when nothing has been decoded: the map's own types are
  // decoded here, behind the loading screen, so the match opens on the modelled vehicles every time (it used to
  // do so only when the pack happened to arrive after the match had started).
  if (!activeReader || !game?.world || !mapWantsRealVehicles(game.world)) return { swapped: false };
  activeGame = game;
  let timer;
  const run = (async () => {
    const onMap = mapVehicleTypes(game.world).filter(isEnabledRealType);
    for (const t of onMap) {
      try { await preloadRealVehicle(t, { budgetMs: Math.max(CFG.preloadSliceMs || 4, 12), schedule: nextFrame }); } catch {}
    }
    return trigger(game);
  })();
  try {
    return await Promise.race([
      run,
      new Promise(resolve => { timer = setTimeout(() => resolve({ swapped: false, timedOut: true }), capMs); }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function bindVehiclesPack(reader, game) {
  activeReader = reader || null;
  if (game) activeGame = game;
  if (!reader) return;
  if (game) Object.assign(game, { __vehPreloadReady: () => preloadJob || Promise.resolve(), __vehSetEnabledTypes: setEnabledRealTypes, __vehPreloadType: (t) => preloadRealVehicle(t, { budgetMs: CFG.preloadSliceMs, schedule: nextFrame }) });
  if (game && (game.state === 'menu' || game.menuScene)) return;
  if (preloadJob) { trigger(game); return; }
  preloadJob = (async () => {
    const onMap = mapVehicleTypes(game?.world).filter(isEnabledRealType);
    let left = onMap.length;
    for (const t of [...onMap, ...ENABLED_REAL_TYPES.filter(k => isEnabledRealType(k) && !onMap.includes(k))]) {
      const neededHere = onMap.includes(t);
      if (!neededHere && activeGame?._inMatch?.()) continue;
      try { await preloadRealVehicle(t, { budgetMs: CFG.preloadSliceMs, schedule: nextFrame }); } catch {}
      if (neededHere && --left === 0) await trigger(activeGame || game);
    }
    await trigger(activeGame || game);
  })();
}

export const onVehicleMapChanged = trigger;
