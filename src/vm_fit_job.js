// A weapon's hand fits as a background job: the gun's solid meshes are taken as they stand and
// the solve (vm_fit_plan.js) goes to a background thread (geo_worker_host.js); fitJobSteps waits for it, and
// solves on this thread when there is no thread, it failed, or the job is drained.
import { gunMeshes } from './viewmodel_grip_fit.js';
import { fitPlanSteps, planToData } from './vm_fit_plan.js';
import { submitGeo, awaitGeo } from './geo_worker_host.js';

// prio: GEO_WORKER.prio (src/config_prep.js)
export function startFitJob(group, plan, prio) {
  const meshes = gunMeshes(group);
  return { meshes, plan, task: submitGeo('fit', { meshes, plan: planToData(plan) }, prio) };
}

export function* fitJobSteps(job, own) {
  return yield* awaitGeo(job.task, () => fitPlanSteps(job.meshes, job.plan, own));
}
