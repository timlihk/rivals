// High-detail first-person weapons and their lighting hooks. Every weapon is built at start-up at 'lite'
// detail (weapon_kit.js) and shown like that at once. The equipped ones are rebuilt at 'hd' detail with
// baked AO (weapon_ao.js) and swapped into the existing view model in place, so the Arsenal, the arms and
// the muzzle flash keep their references. Nothing of that blocks a frame: the hd geometry of the saved
// loadout is built while the page loads, and the AO bake and the hand fits run as a time-sliced job
// (slice_job.js), HD.frameMs per frame while a match runs or in idle slots in the menus; the lite model
// stays up until the job is done. Quality 'low' keeps the lite models.
// Also: view-model self-shadowing from the world-sun light (applyVmShadow, VM_LIGHT.shadow: only the presets
// that ask for it hold a shadow map).
import { PROCEDURAL_BUILDERS } from './models.js';
import { setDetail } from './weapon_kit.js';
import { startAOJob, finishAOSteps } from './weapon_ao_job.js';
import { fitJobSteps } from './vm_fit_job.js';
import { runSlice, sliceMeter, drain } from './slice_job.js';
import { uniformMuzzleTier } from './muzzle_light.js';
import { addSling } from './viewmodel_sling.js';
import { VM_LIGHT } from './viewmodel_config.js';
import { isCombatLive } from './countdown_prep.js';
import { FAST_DEPLOY, GEO_WORKER } from './config_prep.js';

// frameMs: work per frame on the upgrade job; idleMs: per idle slot when no frames ask for it; pollMs: how
// often the saved loadout is checked outside a match.
export const HD = { frameMs: 3, idleMs: 6, pollMs: 150 };
// id -> { ms (all work), buildMs (geometry, one piece), aoMs, swapMs, slices, maxSlice (longest slice after
// the build) and the phase it was in, tris, doneAt (page time of the swap) }
export const HD_STATS = {};
globalThis.__vmHD = HD_STATS; // read by the screenshot harness

const quality = () => (globalThis.__game && globalThis.__game.qualityLevel) || 'high';
export const wantHD = () => quality() !== 'low';
export const isProceduralWeapon = (id) => Boolean(PROCEDURAL_BUILDERS[id]);

function disposeTree(o) {
  o.traverse((c) => { if (c.isMesh && c.geometry) c.geometry.dispose(); });
}

// Shadow flags for a weapon's meshes: solid parts cast and receive; glass, glows, reticles and decals don't.
export function shadowFlags(group) {
  group.traverse((o) => {
    if (!o.isMesh) return;
    const mt = o.material, solid = !mt.transparent && !mt.isMeshBasicMaterial && !o.userData.keep;
    o.castShadow = solid; o.receiveShadow = !mt.transparent && !mt.isMeshBasicMaterial;
    o.frustumCulled = false;
  });
}

function countTris(group) {
  let t = 0;
  group.traverse((o) => { if (o.isMesh) t += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
  return Math.round(t);
}

function buildHD(id, M) {
  const old = setDetail(quality() === 'tablet' ? 'tablet' : 'hd');
  try {
    const model = PROCEDURAL_BUILDERS[id](M);
    addSling(model,id);
    return model;
  } finally { setDetail(old); }
}

// hd geometry built ahead of its bake (at page load, where a pause is not seen): id -> { w, ms, jobs }
const prebuilt = {};
let ctx = null; // { models, M, rebase, fit }

// The AO bake and the hand fits of hd model w (for view model m), started together: on background threads they
// run side by side while the page goes on (geo_worker_host.js). fit(m, w) is viewmodel.js's fit-job starter.
function startJobs(m, w) {
  return { ao: startAOJob(w.group, GEO_WORKER.prio.hd), fit: ctx.fit ? ctx.fit(m, w) : null };
}

// The whole upgrade of view model m (weapon id) as a job: build (one piece, unless prebuilt), bake, fit the
// hands, swap. The swap is the only step that touches the visible model.
function* upgradeSteps(m, id, st) {
  let t0 = performance.now();
  const pre = prebuilt[id];
  delete prebuilt[id];
  const w = pre ? pre.w : buildHD(id, ctx.M);
  st.buildMs = pre ? pre.ms : performance.now() - t0;
  const jobs = pre?.jobs || startJobs(m, w);
  yield;
  st.phase = 'ao';
  st.aoMs = yield* finishAOSteps(jobs.ao, m.hands);
  st.phase = 'fit';
  const fits = jobs.fit ? yield* fitJobSteps(jobs.fit) : null;
  yield;
  st.phase = 'swap';
  t0 = performance.now();
  const keep = new Set();
  for (const s of ['r', 'l']) if (m.arms && m.arms[s]) keep.add(m.arms[s].arm);
  for (const c of [...m.group.children]) {
    if (keep.has(c) || c.userData.vmKeep) continue;
    m.group.remove(c);
    disposeTree(c);
  }
  for (const c of [...w.group.children]) m.group.add(c);
  m.parts = w.parts;
  m.reticles = w.reticles;
  shadowFlags(m.group);
  ctx.rebase(m, fits);
  m.hd = true;
  st.swapMs = performance.now() - t0;
}

const queue = [];
let active = null; // { id, job, st, meter }
let lastFrame = -1e9, timer = null;

function finish(a, error) {
  const m = ctx.models[a.id], t = a.meter.stats(), r = Math.round;
  if (error) m.hdFailed = true; // keeps its lite model
  HD_STATS[a.id] = { ms: r(t.ms + (a.st.pre ? a.st.buildMs : 0)), buildMs: r(a.st.buildMs || 0), aoMs: r(a.st.aoMs || 0), swapMs: r(a.st.swapMs || 0),
    slices: t.slices, maxSlice: +a.maxAfterBuild.toFixed(1), maxAt: a.maxAt || '', tris: countTris(m.group), failed: !!error, doneAt: r(performance.now()) };
}

// Work on the upgrade queue for about budget ms (sync: to the end of the active upgrade, background work done
// here). first: weapon id to take next (the one in the hands).
function pump(budget, first, sync = false) {
  if (!ctx) return;
  if (!active) {
    if (first && queue.includes(first)) queue.splice(queue.indexOf(first), 1); else first = null;
    const id = first || queue.shift(), m = id && ctx.models[id];
    if (!m || m.hd || m.hdFailed) return;
    const st = { pre: !!prebuilt[id] };
    active = { id, st, job: upgradeSteps(m, id, st), meter: sliceMeter(), maxAfterBuild: 0, built: st.pre };
  }
  const a = active;
  try {
    const r = sync ? timedDrain(a.job) : runSlice(a.job, budget);
    a.meter.add(r.ms);
    if (a.built && r.ms > a.maxAfterBuild) { a.maxAfterBuild = r.ms; a.maxAt = a.st.phase; }
    a.built = true;
    if (r.done) { active = null; finish(a, false); }
  } catch (e) {
    active = null;
    finish(a, true);
  }
}

function timedDrain(job) {
  const t0 = performance.now(), value = drain(job);
  return { done: true, value, ms: performance.now() - t0 };
}

function enqueue(ids) {
  for (const id of ids) {
    const m = ctx.models[id];
    if (PROCEDURAL_BUILDERS[id] && m && !m.hd && !m.hdFailed && !queue.includes(id) && !(active && active.id === id)) queue.push(id);
  }
}

const idle = (fn) => (globalThis.requestIdleCallback ? globalThis.requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 30));
// Outside a match no frame calls ensureHD: idle slots do the work, and the saved primary is watched so a
// outside a match, or behind loading via finishHD.
function tick() {
  timer = null;
  const g = globalThis.__game, saved = g && g.settings && g.settings.primary;
  if (g?.deploying || isCombatLive(g) || (g?._countdownPrep && !g._countdownPrep.done)) { schedule(false); return; }
  if (saved) enqueue([saved]);
  const quiet = performance.now() - lastFrame > 200;
  if (quiet && (active || queue.length)) pump(HD.idleMs);
  schedule(quiet && (active || queue.length));
}
function schedule(busy) {
  if (timer !== null || typeof setTimeout !== 'function') return;
  timer = busy ? idle(tick) : setTimeout(tick, HD.pollMs);
}

// One bounded slice for a specific list of weapon ids (used by countdown_prep.js).
// Returns true once every procedural weapon in ids is HD or failed.
export function stepHD(ids, budgetMs = HD.frameMs) {
  if (!wantHD() || !ctx) return true;
  const list = (ids || []).filter(id => ctx.models[id] && !ctx.models[id].hd && !ctx.models[id].hdFailed && PROCEDURAL_BUILDERS[id]);
  if (!list.length) return true;
  enqueue(list);
  pump(budgetMs, list[0]);
  return list.every(id => ctx.models[id].hd || ctx.models[id].hdFailed);
}

// Synchronously finish any remaining HD upgrades in ids (last-resort drain right before live).
export function drainHDSync(ids) {
  if (!wantHD() || !ctx) return true;
  const list = (ids || []).filter(id => ctx.models[id] && !ctx.models[id].hd && !ctx.models[id].hdFailed && PROCEDURAL_BUILDERS[id]);
  if (!list.length) return true;
  enqueue(list);
  for (let guard = 0; guard < FAST_DEPLOY.drainMaxSteps; guard++) {
    const need = list.find(id => !ctx.models[id].hd && !ctx.models[id].hdFailed);
    if (!need) return true;
    pump(Infinity, need, true);
  }
  return list.every(id => ctx.models[id].hd || ctx.models[id].hdFailed);
}

// Drain carried loadout HD upgrades behind the loading screen, capped so weak hardware cannot hang.
export async function finishHD(ids, deadlineMs = 2500, sliceMs = FAST_DEPLOY.veilHdSliceMs) {
  if (!wantHD() || !ctx) return false;
  const list = (ids || []).filter(id => ctx.models[id] && !ctx.models[id].hd && !ctx.models[id].hdFailed && PROCEDURAL_BUILDERS[id]);
  if (!list.length) return true;
  enqueue(list);
  const stopAt = performance.now() + deadlineMs;
  const pause = () => new Promise(r => setTimeout(r, 0));
  while (performance.now() < stopAt) {
    const need = list.find(id => !ctx.models[id].hd && !ctx.models[id].hdFailed);
    if (!need) return true;
    pump(sliceMs, need);
    await pause();
  }
  return list.every(id => ctx.models[id].hd || ctx.models[id].hdFailed);
}

// At page load: build the hd geometry of ids now (the loading screen is up), then bake and swap them in
// slices. models: id -> view model; rebase(m, fits) re-reads the moving parts; fit(m, w): hand-fit job.
export function startHD(models, ids, M, rebase, fit) {
  if (!wantHD()) return;
  ctx = { models, M, rebase, fit };
  for (const id of ids) {
    if (!models[id] || models[id].hd || prebuilt[id] || !PROCEDURAL_BUILDERS[id]) continue;
    const t0 = performance.now();
    prebuilt[id] = { w: buildHD(id, M) };
    prebuilt[id].ms = performance.now() - t0;
    prebuilt[id].jobs = startJobs(models[id], prebuilt[id].w);
  }
  enqueue(ids);
  schedule(true);
}

// Per frame (current weapon id + loadout): a slice of work on the weapon in the hands first, then the rest
// of the loadout. The lite model is shown until its upgrade is complete.
export function ensureHD(ars) {
  trackVmPose(ars); // the self-shadow's redraw gate (a few floats; see trackVmPose)
  const g = globalThis.__game;
  if (g?._countdownPrep && !g._countdownPrep.done) {
    lastFrame = performance.now();
    g._countdownPrep.step();
    return;
  }
  if (!wantHD() || !ctx) return;
  lastFrame = performance.now();
  if (isCombatLive(g)) return;
  const s = ars.slots;
  if (s) enqueue(s);
  enqueue([ars.current]);
  if (active || queue.length) pump(HD.frameMs, ars.current);
}

// View-model sun shadow (self-shadowing of the hands, optic and receiver). The sun light the game adds to the
// view-model scene casts into a small ortho box around the eye, so those parts shadow each other. The presets
// that want it pay for it (VM_LIGHT.shadow): 8 MiB of map at 1024, 2 MiB at 512, and a shadow pass of 12 draw
// calls and about 41k triangles each time it is redrawn. A preset that says 0 does not cast at all: the map is
// freed and the pass never runs. src/post.js setQuality applies the table, so a quality change either way (and
// a context restore, which goes through the same call) takes the map with it.
let vmSun = null;       // the view-model scene's directional light, once the view models exist
let vmScene = null;     // ... and its scene
let vmShadowSize = -1;  // map size it was last tuned to (texels), -1 before the first tune
let vmGated = false;    // redraw only on a material move (VM_LIGHT.gated) instead of every frame
let vmDue = true;       // the gate's verdict for this frame, refreshed by trackVmPose
let vmForce = true;     // one redraw owed to a preset change or a new map, whatever the pose says
const poseNow = new Float32Array(16), poseDrawn = new Float32Array(16); // weapon matrix, last frame / last redraw
const sunDrawn = [0, 0, 0], sunNow = [0, 0, 0];                         // its light, at the last redraw / now
const ROT = [0, 1, 2, 4, 5, 6, 8, 9, 10];                               // the rotation part of the matrix

function tuneVmShadow(sun, size) {
  sun.castShadow = size > 0;
  if (size > 0) sun.shadow.mapSize.set(size, size);
  // three allocates the map again at the light's next shadow pass if a preset wants it back
  if (size !== vmShadowSize && sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  vmShadowSize = size;
  return size;
}

// How far the weapon and the light have moved since the last redraw: metres of travel and radians of turn
// (the rotation part of the matrix changes by ~the angle; the light sits on a unit sphere in the view-model
// scene, so its travel is the angle it has swung through). The weapon threshold is small (a reload or a
// switch moves it by centimetres, idle sway by less than a millimetre); the light's is deliberately coarse,
// so looking around only refreshes the shadow when it has swung far enough to matter.
function poseMoved() {
  const G = VM_LIGHT.gate;
  for (let i = 12; i < 15; i++) if (Math.abs(poseNow[i] - poseDrawn[i]) > G.move) return true;
  for (const i of ROT) if (Math.abs(poseNow[i] - poseDrawn[i]) > G.turn) return true;
  for (let i = 0; i < 3; i++) if (Math.abs(sunNow[i] - sunDrawn[i]) > G.sun) return true;
  return false;
}

// Per frame (from ensureHD, which the arsenal calls every frame while a weapon is up): sample what the gate
// looks at and decide whether the map is due. Cheap: 16 floats and a light position.
function trackVmPose(ars) {
  if (!vmGated) return;
  const m = ars && ars.models && ars.models[ars.current];
  const holder = m && m.holder;
  if (!holder) { vmDue = true; return; } // nothing to compare against: redraw
  poseNow.set(holder.matrixWorld.elements);
  sunNow[0] = vmSun.position.x; sunNow[1] = vmSun.position.y; sunNow[2] = vmSun.position.z;
  vmDue = poseMoved();
}

// The world pass renders first and clears three's update flag, so on a preset whose sun is only redrawn every
// third frame the view model's map would never be refreshed on its own. Ask for it explicitly, and only on
// the frames the gate allows.
function installVmShadowGate(renderer) {
  const sm = renderer && renderer.shadowMap;
  if (!sm || sm.vmShadowGate) return;
  const draw = sm.render;
  sm.render = function (lights, scene, camera) {
    if (!vmGated || scene !== vmScene) return draw.call(this, lights, scene, camera);
    if (!vmForce && !vmDue) return draw.call(this, lights, scene, camera); // nothing moved: let three skip it
    const keep = this.needsUpdate;
    this.needsUpdate = true;
    try {
      return draw.call(this, lights, scene, camera);
    } finally {
      this.needsUpdate = keep;
      poseDrawn.set(poseNow);
      sunDrawn[0] = sunNow[0]; sunDrawn[1] = sunNow[1]; sunDrawn[2] = sunNow[2];
      vmDue = false; vmForce = false;
    }
  };
  sm.vmShadowGate = true;
  // A restored context loses every GPU object, and three builds a new WebGLShadowMap when it comes back
  // (WebGLRenderer initGLContext), so the gate has to be put back on it and the map allocated and drawn again,
  // even on a preset whose redraws the gate would otherwise skip. main.js only re-applies the preset when it
  // leaves the menu, so this cannot be left to applyVmShadow.
  const canvas = renderer.domElement;
  if (canvas && canvas.addEventListener) {
    canvas.addEventListener('webglcontextrestored', () => {
      installVmShadowGate(renderer);
      if (!vmSun) return;
      if (vmSun.shadow.map) { vmSun.shadow.map.dispose(); vmSun.shadow.map = null; }
      vmDue = true; vmForce = true;
    });
  }
}

// Apply a preset's self-shadow. Called at build (setupVmShadows), on every quality change and after a context
// restore: src/post.js setQuality, which main.js calls from all three. Returns the map size (0 = none). An
// unknown name falls back to high, like the rest of the preset (src/post.js).
// gated (optional): redraw only on a material pose change; by default the presets of VM_LIGHT.gated. src/post.js
// passes true whenever the world sun runs on a cadence, because then nothing else asks for this map's redraws.
export function applyVmShadow(quality, gated = VM_LIGHT.gated.includes(quality)) {
  const muzzle = vmScene?.getObjectByName('vm-muzzle');
  if (muzzle) muzzle.visible = !uniformMuzzleTier(quality);
  if (!vmSun) return -1;
  const size = VM_LIGHT.shadow[quality];
  vmGated = !!gated;
  vmForce = true; // a new size or a new preset owes one redraw
  return tuneVmShadow(vmSun, size === undefined ? VM_LIGHT.shadow.high : size);
}

// Shadow flags for the view-model sun: a box around the eye, so the hands, optic and receiver shadow each
// other. Lighting only; whether the preset wants a map at all is applyVmShadow's business.
export function setupVmShadows(root) {
  const scene = root.parent;
  if (!scene) return null;
  const sun = scene.children.find((o) => o.isDirectionalLight);
  if (!sun) return null;
  const L = VM_LIGHT;
  const c = sun.shadow.camera;
  c.left = -L.shadowBox; c.right = L.shadowBox; c.top = L.shadowBox; c.bottom = -L.shadowBox;
  c.near = -L.shadowDepth; c.far = L.shadowDepth;
  c.updateProjectionMatrix();
  sun.shadow.bias = L.bias;
  sun.shadow.normalBias = L.normalBias;
  sun.shadow.radius = L.radius;
  vmSun = sun; vmScene = scene; vmShadowSize = -1;
  applyVmShadow(quality());
  installVmShadowGate(globalThis.__game && globalThis.__game.renderer);
  return sun;
}
