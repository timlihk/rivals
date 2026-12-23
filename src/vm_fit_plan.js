// The glove-hand fits of one weapon as a job: what viewmodel.js fitSteps did inline, split into
// a plan (the hand poses, made on the page from the arms and the moving parts at rest) and the solve, which only
// needs the gun's solid meshes (viewmodel_grip_fit.js gunMeshes) and the plan. So the solve runs the same on a
// background thread (geo_worker.js) as here; vm_fit_job.js hands it there when one is available.
// plan: [{ s: 'r' | 'l', pos: Vector3, q: Quaternion, ts, style, tweak, trig, follow: { pos, q, grip, tweak } | null }],
// the right hand first (the left one closes around it).
import * as THREE from 'three';
import { fitHandSteps } from './viewmodel_grip_fit.js';

// Both hands, the right one first; a hand that follows a moving part gets a second fit on that part.
// Returns { r, l: { fit0, fit1 } }.
export function* fitPlanSteps(meshes, plan, own) {
  const out = {};
  let other = null;
  for (const h of plan) {
    const fit0 = yield* fitHandSteps(meshes, h.pos, h.q, h.ts, h.style, h.tweak, h.trig, other, own);
    const f = h.follow;
    const fit1 = f ? yield* fitHandSteps(meshes, f.pos, f.q, h.ts, f.grip, f.tweak, false, other, own) : null;
    out[h.s] = { fit0, fit1 };
    if (h.s === 'r') other = { pos: h.pos, q: h.q, fit: fit0, ts: h.ts };
  }
  return out;
}

const v3 = (v) => [v.x, v.y, v.z];
const q4 = (q) => [q.x, q.y, q.z, q.w];
const V3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const Q4 = (a) => new THREE.Quaternion(a[0], a[1], a[2], a[3]);

// The plan as plain data (for postMessage) and back.
export const planToData = (plan) => plan.map((h) => ({ ...h, pos: v3(h.pos), q: q4(h.q),
  follow: h.follow ? { ...h.follow, pos: v3(h.follow.pos), q: q4(h.follow.q) } : null }));
export const planFromData = (data) => data.map((h) => ({ ...h, pos: V3(h.pos), q: Q4(h.q),
  follow: h.follow ? { ...h.follow, pos: V3(h.follow.pos), q: Q4(h.follow.q) } : null }));
