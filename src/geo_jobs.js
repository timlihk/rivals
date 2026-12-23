// The jobs a geometry worker runs (geo_worker.js; geo_worker_host.js sends them): pure, plain data in and out.
//   fit  { meshes, plan }  -> { r, l: { fit0, fit1 } }  the glove-hand fits of one weapon (vm_fit_plan.js)
//   ao   [{ P, N, bake }]  -> [Float32Array | null]     the high-detail AO bake of one weapon (weapon_ao.js)
// Returns { value, transfer } (the buffers that can move instead of being copied back).
import { drain } from './slice_job.js';
import { fitPlanSteps, planFromData } from './vm_fit_plan.js';
import { aoBakeSteps } from './weapon_ao.js';

export function runGeoJob(kind, input) {
  if (kind === 'fit') return { value: drain(fitPlanSteps(input.meshes, planFromData(input.plan))), transfer: [] };
  if (kind === 'ao') {
    const value = drain(aoBakeSteps(input));
    return { value, transfer: value.filter(Boolean).map((a) => a.buffer) };
  }
  throw new Error('unknown geometry job ' + kind);
}
