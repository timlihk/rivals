// Standalone entry for real vehicles (Node tests and non-pack previews).
// Installs the direct .glb import fallback; --packs builds use vehicle_real_pack.js
// + vehicle_real_core.js directly so esbuild never bundles the GLB files into the HTML.
import {
  setRealVehicleFallback, setRealVehicleSource, preloadRealVehicle,
  realVehicleParts, vehicleParts, placeVehicle, boxTruck, boxTruckVisual,
  hasRealVehicle, isEnabledRealType, canUseRealVehicle, setEnabledRealTypes, realMapOpts,
} from './vehicle_real_core.js';

const files = {
  sedan: () => import('../assets/vehicles/sedan.glb'), hatch: () => import('../assets/vehicles/hatch.glb'),
  estate: () => import('../assets/vehicles/estate.glb'), pickup: () => import('../assets/vehicles/pickup.glb'),
  van: () => import('../assets/vehicles/van.glb'), boxtruck: () => import('../assets/vehicles/boxtruck.glb'),
};

setRealVehicleFallback(async (type) => {
  const loaded = await files[type]();
  return loaded.default;
});

export {
  setRealVehicleSource, preloadRealVehicle, realVehicleParts, vehicleParts,
  placeVehicle, boxTruck, boxTruckVisual, hasRealVehicle, isEnabledRealType,
  canUseRealVehicle, setEnabledRealTypes, realMapOpts,
};
