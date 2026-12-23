// Abandoned cars for the 4.40 x 1.84 x 1.46 m car collider (prefabs.js car()): a saloon, hatchback,
// estate or compact pickup from the vehicle kit (vehicle_car.js), picked per placement, with its own wear
// (dust, rust, a primer panel, dents, a flat tyre or a wheel off on blocks, broken glass). The map's
// colour is kept as the paint. Visual only (callers add the collider).
import { CAR_TYPES } from './vehicle_types.js';
import { placeVehicleSmart as placeVehicle } from './vehicle_real_hook.js';
import { pickVariant, hash01 } from './vehicle_look.js';

const CAR_BOX = ['sedan', 'hatch', 'estate', 'pickup', 'hatch', 'sedan'];

// Car centred at (x, z), length along x when ry = 0. color: [r, g, b] sRGB. o.lite: one mid-detail
// set at every distance (for maps at their triangle limit); o.type forces a CAR_TYPES key.
export function buildCar(b, M, x, z, ry = 0, color = [0.45, 0.08, 0.07], o = {}) {
  const key = o.type || CAR_BOX[Math.floor(hash01(Math.abs(x) * 1.7, Math.abs(z) * 0.9, 3.3) * CAR_BOX.length)];
  const vr = o.look ? { ...pickVariant(x, z, o), ...o.look } : pickVariant(x, z, o); // o.look: a map's own wear story (Old Town)
  placeVehicle(b, M, CAR_TYPES[key], x, z, ry + (vr.flip ? Math.PI : 0), color, vr, o);
}
