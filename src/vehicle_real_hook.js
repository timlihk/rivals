// Tiny placement bridge for map builders: uses procedural vehicles when the real-vehicle
// pack backend is absent or loading, and records each placement recipe for zero-hitch swap.
import { placeVehicle as proceduralCar } from './vehicle_car.js';
import { boxTruck as proceduralTruck } from './vehicle_truck.js';
import { withoutMarks } from './damage_skip.js';

let backend = null;
const PLANS = new WeakMap();

export const setRealVehicleBackend = (next) => { backend = next && typeof next.placeVehicle === 'function' ? next : null; };
export const vehiclePlanOf = (g) => g?.userData?.vehiclePlan || null;

function planFor(b, M) {
  let plan = PLANS.get(b);
  if (plan) return plan;
  PLANS.set(b, plan = { M, entries: [] });
  const build = b.build;
  b.build = function () { const g = build.call(this); g.userData.vehiclePlan = plan; return g; };
  return plan;
}

export function placeVehicleSmart(b, M, spec, x, z, ry, rgb, vr, o = {}) {
  if (b.proceduralProps) return proceduralCar(b, M, spec, x, z, ry, rgb, vr, o);
  const plan = planFor(b, M), useReal = !!(backend && backend.canUse(spec.kind));
  plan.entries.push({ kind: 'car', type: spec.kind, spec, x, z, ry, rgb, vr, o, isReal: useReal });
  return useReal ? backend.placeVehicle(b, M, spec, x, z, ry, rgb, vr, backend.realOpts(o)) : proceduralCar(b, M, spec, x, z, ry, rgb, vr, o);
}

function boxTruckSmartBuild(b, M, x, z, o = {}) {
  const plan = planFor(b, M), useReal = !!(backend && backend.canUse('boxtruck'));
  plan.entries.push({ kind: 'truck', type: 'boxtruck', x, z, o, isReal: useReal });
  return useReal ? backend.boxTruck(b, M, x, z, o) : proceduralTruck(b, M, x, z, o);
}

// the colliders it adds never take building damage (src/damage_skip.js)
export const boxTruckSmart = (b, ...rest) => withoutMarks(b, () => boxTruckSmartBuild(b, ...rest));
