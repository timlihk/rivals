// The high-detail AO bake of a first-person weapon as a background job: the gun's positions and
// normals are taken on the page, the bake (weapon_ao.js aoBakeSteps) runs on a background thread when there is
// one (geo_worker_host.js), and the result is written into the gun data on the page. Same numbers either way.
import * as THREE from 'three';
import { aoBakeSteps } from './weapon_ao.js';
import { submitGeo, awaitGeo } from './geo_worker_host.js';

// Gun-space positions and normals of every mesh under group that the bake reads (its children's current
// transforms = rest pose), with the geometry each belongs to.
const _m = new THREE.Matrix4(), _n3 = new THREE.Matrix3();
function aoItems(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert(), items = [];
  group.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry.attributes.position) return;
    if (o.geometry.index || o.material.transparent) return;
    const g = o.geometry, p = g.attributes.position, n = g.attributes.normal, nv = p.count;
    const e = _m.multiplyMatrices(inv, o.matrixWorld).elements.slice(), k = _n3.getNormalMatrix(_m).elements.slice();
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      P[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; P[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; P[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      if (!n) continue;
      const a = n.getX(i), b = n.getY(i), c = n.getZ(i);
      const nx = k[0] * a + k[3] * b + k[6] * c, ny = k[1] * a + k[4] * b + k[7] * c, nz = k[2] * a + k[5] * b + k[8] * c, l = Math.hypot(nx, ny, nz) || 1;
      N[i * 3] = nx / l; N[i * 3 + 1] = ny / l; N[i * 3 + 2] = nz / l;
    }
    items.push({ g, P, N, bake: !!(g.attributes.gd && n) });
  });
  return items;
}

// Write the AO into the z of each baked mesh's gun data, and darken x where no hand rubs the finish.
function applyAO(items, aos, hands) {
  const grips = Object.values(hands).filter(Boolean);
  items.forEach((it, j) => {
    const ao = aos[j], gd = it.g.attributes.gd;
    if (!ao || !gd) return;
    for (let i = 0; i < ao.length; i++) {
      const k = i * 3;
      let rubbed = 0;
      for (const p of grips) {
        const dx = (it.P[k]-p[0])/.060, dy = (it.P[k+1]-p[1])/.08, dz = (it.P[k+2]-p[2])/.09;
        rubbed = Math.max(rubbed,1-dx*dx-dy*dy-dz*dz);
      }
      gd.array[k] *= .57 + .63*rubbed;
      gd.array[k+2] = ao[i];
    }
    gd.needsUpdate = true;
  });
}

// Start the bake of group: its arrays are taken now and the bake goes to a background thread when there is one
// (geo_worker_host.js). prio: GEO_WORKER.prio.
export function startAOJob(group, prio) {
  const items = aoItems(group);
  const data = items.map(({ P, N, bake }) => ({ P, N, bake }));
  return { items, data, task: items.length ? submitGeo('ao', data, prio) : null };
}

// Finish a started bake (waits for the thread, or bakes here) and apply it. Returns the ms of work done on this
// thread, not counting the time between slices.
export function* finishAOSteps(job, hands = {}) {
  const meter = { ms: 0 };
  if (!job.items.length) return 0;
  const aos = yield* timed(awaitGeo(job.task, () => aoBakeSteps(job.data)), meter);
  const t0 = performance.now();
  applyAO(job.items, aos, hands);
  return meter.ms + performance.now() - t0;
}

// Run job, adding the time spent inside it (not between its yields) to meter.ms; passes slice commands through.
function* timed(job, meter) {
  let cmd;
  for (;;) {
    const t0 = performance.now(), r = job.next(cmd);
    meter.ms += performance.now() - t0;
    if (r.done) return r.value;
    cmd = yield r.value;
  }
}
