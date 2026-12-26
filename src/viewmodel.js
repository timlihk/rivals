// First-person view-model presentation for the Arsenal (weapons.js): builds each weapon with its arms,
// poses the holder (hip / ADS / sprint / sway / recoil / reload / switch), animates the moving parts and
// the hands that work them (left hand on the magazine, right hand on the bolt, pump hand), and the
// scope eyepiece fade into the full-screen scope overlay. No per-frame allocation.
import * as THREE from 'three';
import { updateVisibleGroup } from './visible_group.js';
import { clamp, damp, lerp } from './config.js';
import { PROCEDURAL_BUILDERS, buildArm } from './models.js';
import { handQuat, placeArm, TS } from './viewmodel_arms.js';
import { gunMeshes } from './viewmodel_grip_fit.js';
import { fitPlanSteps } from './vm_fit_plan.js';
import { startFitJob, fitJobSteps } from './vm_fit_job.js';
import { GEO_WORKER } from './config_prep.js';
import { applyGrips, SERVICE_TWEAK } from './viewmodel_grips.js';
import { blendFit, emptyFit } from './viewmodel_hand_pose.js';
import { animateSpecial } from './viewmodel_special.js';
import { FpBody } from './viewmodel_body.js';
import { swingSling } from './viewmodel_sling.js';
import { holderStepY } from './viewmodel_step.js';
import { stepLookSway, createShoulderFollow, stepShoulderFollow } from './viewmodel_feel.js';
import { createReloadVis, stepReloadVisual } from './viewmodel_reload.js';
import { FP_AIM, FP_LOAD, FP_RELOAD, FP_RELOAD_POSE, FP_SLIDE, FP_SPRINT, FP_SWITCH, FP_SIGHT_AXIS, FP_BREATH, FP_SEAT } from './viewmodel_config.js';
import { keepLoader, magPath, mountLoader, mountWorker, stepLoader, stepWorker } from './viewmodel_load.js';
import { carried, carryHands, carryHip, carryRot, seatRest, seatTweak, viewFov } from './viewmodel_seat.js';
import { stepFragHand } from './viewmodel_frag.js';
import { createFingerLife, stepFingerLife } from './viewmodel_fingers.js';
import { isReducedMotion } from './player_exertion.js';
import { motionBobMul, motionSwayMul } from './access_motion.js';
import { uGearWet, gearWetTarget, stepGearWet } from './viewmodel_wet.js';
import { SCOPE_CFG } from './scope_overlay_math.js';
import { placeReticles } from './weapon_markings.js';
import { ENERGY_TIME } from './weapon_materials.js';
import { ensureHD, startHD, setupVmShadows, shadowFlags, wantHD } from './viewmodel_hd.js';
import { SPECIALS_IDS } from './config_specials.js';
import { SERVICE_BASE, REAL_BUILTIN, realAsset, realBase, serviceViewDetail } from './config_service.js';
import { serviceFallbacks, installServiceModel, builtinModel, requestService, serviceView, animateServiceCharge } from './weapon_service_model.js';
import { drain } from './slice_job.js';
import { deferFit, ensureFit, cancelFit } from './viewmodel_fit_queue.js';
import { warmServiceView } from './viewmodel_service_warm.js';

export { startWarm } from './viewmodel_warm.js';

const _eye = new THREE.Vector3();

const smooth = (t) => t * t * (3 - 2 * t);
const _mp = [0, 0, 0];
const seg = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));
const _hp = new THREE.Vector3(), _ep = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

// Arm rest pose from a pose array: { pos, elbow, q }.
function restPose(p, mirror) {
  return {
    pos: new THREE.Vector3(p[0], p[1], p[2]), elbow: new THREE.Vector3(p[3], p[4], p[5]),
    q: handQuat(new THREE.Quaternion(), p[6], p[7], p[8], p[9], p[10], p[11], mirror),
  };
}

// The rest pose of a hand in the frame of a part it never leaves (follow.ride: a thing held in the hand).
function rideLocal(rest, part) {
  part.updateMatrix();
  const inv = new THREE.Matrix4().copy(part.matrix).invert();
  return { pos: rest.pos.clone().applyMatrix4(inv), elbow: rest.elbow.clone().applyMatrix4(inv), q: part.quaternion.clone().invert().multiply(rest.q) };
}

function attachArm(w, M, sideKey) {
  const pose = w.hands[sideKey];
  if (!pose) return null;
  const style = (w.grip && w.grip[sideKey]) || (sideKey === 'r' ? 'pistol' : 'fore');
  const arm = buildArm(M, style, sideKey);
  const mirror = sideKey === 'l' ? -1 : 1;
  const rest = seatRest(restPose(pose, mirror), w, sideKey, style);
  placeArm(arm, rest.pos.x, rest.pos.y, rest.pos.z, rest.q, rest.elbow.x, rest.elbow.y, rest.elbow.z);
  w.group.add(arm);
  const f = w.follow && w.follow[sideKey];
  return { arm, rest, style, fit0: null, fit1: null, fitW: emptyFit(), follow: f ? { part: w.parts[f.part], local: f.ride ? rideLocal(rest, w.parts[f.part]) : restPose(f.pose, mirror), grip: f.grip, tweak: f.tweak, ride: !!f.ride } : null };
}

// The glove-hand fit plan of view model w on a gun (group + parts; the arms' rest poses come from w): the right
// hand first, then the left around the gun and the right hand; a hand that follows a moving part gets a second
// fit on that part (its pose read with the parts at rest). The solve: vm_fit_plan.js.
function fitPlan(w, parts) {
  const plan = [];
  for (const s of ['r', 'l']) {
    const a = w.arms && w.arms[s];
    if (!a) continue;
    const f = w.follow && w.follow[s], part = a.follow && f ? parts[f.part] || w.parts[f.part] : null;
    let follow = null;
    if (part) {
      const l = a.follow.local;
      part.updateMatrix();
      follow = { pos: l.pos.clone().applyMatrix4(part.matrix), q: part.quaternion.clone().multiply(l.q), grip: a.follow.grip || a.style, tweak: a.follow.tweak };
    }
    plan.push({ s, pos: a.rest.pos, q: a.rest.q, ts: TS[s], style: a.style, tweak: seatTweak(a.rest, w.tweak && w.tweak[s]), trig: s === 'r' && (a.style === 'pistol' || a.style === 'handgun'), follow });
  }
  return plan;
}
// Fits for the high-detail model hw of view model w, started before it is swapped in (viewmodel_hd.js).
const hdFits = (w, hw) => startFitJob(hw.group, fitPlan(w, hw.parts), GEO_WORKER.prio.hd);

// fits argument of rebase: fit the hands later, in slices (viewmodel_fit_queue.js), not now
const LATER = 'later';

function applyFits(w, got) {
  for (const s of ['r', 'l']) {
    const a = w.arms && w.arms[s];
    if (!a || !got[s]) continue;
    a.fit0 = got[s].fit0; a.fit1 = got[s].fit1;
    a.arm.userData.fit = a.fit0;
  }
}

// Re-read the moving parts' rest poses and seat the hands (fits: from fitSteps, made here at once, or LATER;
// prio: the background order of a LATER fit, GEO_WORKER.prio).
function rebase(w, fits, prio = GEO_WORKER.prio.later) {
  keepLoader(w);
  w.baseMag = w.parts.mag ? w.parts.mag.position.clone() : null;
  w.baseMagRot = w.parts.mag ? w.parts.mag.rotation.x : 0;
  w.baseBolt = w.parts.bolt ? w.parts.bolt.position.clone() : null;
  w.basePump = w.parts.pump ? w.parts.pump.position.clone() : null;
  w.baseCarrier = w.parts.carrier ? w.parts.carrier.position.clone() : null;
  w.ocular = w.parts.ocular || null;
  for (const s of ['r', 'l']) {
    const a = w.arms && w.arms[s], f = w.follow && w.follow[s];
    if (a && a.follow && f) a.follow.part = w.parts[f.part];
  }
  if (fits === LATER) {
    const job = startFitJob(w.group, fitPlan(w, w.parts), prio);
    deferFit(w, (own) => fitJobSteps(job, own), (got) => applyFits(w, got), job.task);
    return;
  }
  cancelFit(w); // fits made now (or handed in by the high-detail swap) replace one still outstanding
  applyFits(w, fits || drain(fitPlanSteps(gunMeshes(w.group), fitPlan(w, w.parts))));
}

function mountView(w, M, root, fits, prio) {
  const holder = new THREE.Group();
  holder.add(w.group);
  w.longGun = carried(w);
  if (w.serviceId && SERVICE_TWEAK[w.serviceId]) w.tweak = SERVICE_TWEAK[w.serviceId];
  w.hands = carryHands(w, w.magFront);
  w.hip = carryHip(w);
  w.hipRot = carryRot(w);
  const aim = FP_AIM[w.serviceId || w.holdId];
  if (aim !== undefined) w.adsZ = aim;
  mountLoader(w, M);
  mountWorker(w, M);
  w.arms = { r: attachArm(w, M, 'r'), l: attachArm(w, M, 'l') };
  shadowFlags(w.group);
  holder.visible = false;
  holder.updateMatrixWorld = updateVisibleGroup;
  root.add(holder);
  w.holder = holder;
  rebase(w, fits, prio);
  return w;
}

// id: the weapon the model is for (a service weapon, or a built-in one that a real model replaces).
async function installServiceView(ars, asset, lod, id = asset.manifest.id) {
  const cache = ars.serviceViews ||= new Map();
  let w = cache.get(asset);
  if (!w) {
    w = serviceView(asset, builtinModel(ars.models, realBase(id)), ars.game.MM);
    if (Object.hasOwn(REAL_BUILTIN, id)) w.hd = true; // nothing to upgrade: the procedural model's high-detail build is not wanted
    // baked hand fits (assets/weapons_real/<id>.json) hold for the seating they were
    // made with; any other is fitted here
    const baked = asset.manifest.handFits;
    mountView(w, ars.game.MM, ars.root, baked && baked.rev === FP_SEAT.rev && !globalThis.__vmBakeFits ? baked[lod] : undefined);
    w.serviceLod = lod;
    cache.set(asset, w);
  }
  // programs and textures ready before the swap (viewmodel_service_warm.js); the old model shows until then
  if (!w.warmed && ars.current === id) { w.warmed = true; await warmServiceView(ars.game, w.holder); }
  const old = ars.models[id];
  if (old.serviceId || ars.current === id) old.holder.visible = false;
  installServiceModel(ars.models, id, w);
  if (ars.current === id) {
    w.holder.visible = !ars.scopeOn;
    ars.muzzleFlash.attach(w);
  }
}

// Background order of a weapon's deferred lite fit: the specials are carried into every match, the loadout's
// weapons get high-detail models with fits of their own (their lite fits are needed only if that upgrade fails).
function liteFitPrio(id, hdIds) {
  const P = GEO_WORKER.prio;
  return SPECIALS_IDS.includes(id) ? P.now : wantHD() && hdIds.includes(id) ? P.spare : P.later;
}

const _life = { id: '', away: 0, transit: { r: 0, l: 0 } };
let fpBody;
export function buildViewModels(M, root, deferAll = false) {
  const models = {};
  fpBody = new FpBody(root);
  setupVmShadows(root);
  // the default loadout's sidearm and knife go hd in idle time after loading; the primary when it is known
  const saved = globalThis.__game && globalThis.__game.settings && globalThis.__game.settings.primary;
  // the saved loadout's hands are fitted now, every other weapon's after loading (ensureFit before it shows).
  // Behind the loading screen (deferAll) every hand fit is sliced by the preparation queue instead.
  const base = SERVICE_BASE[saved] || saved, now = new Set(deferAll ? [] : [PROCEDURAL_BUILDERS[base] ? base : 'ar', 'revolver', 'knife']);
  const hdIds = [saved, 'ar', 'revolver', 'knife']; // (the order of the background fits only)
  for (const id of Object.keys(PROCEDURAL_BUILDERS)) {
    const w = applyGrips(PROCEDURAL_BUILDERS[id](M), id);
    models[id] = mountView(w, M, root, now.has(id) ? undefined : LATER, liteFitPrio(id, hdIds));
  }
  serviceFallbacks(models);
  startHD(models, [models[saved] ? saved : 'ar', 'revolver', 'knife'], M, rebase, hdFits);
  return models;
}

// Blend an arm from its rest pose towards a pose carried by a moving part (k = 0..1).
function followArm(a, k) {
  const r = a.rest;
  if (k <= 0.001 || !a.follow || !a.follow.part) {
    a.arm.userData.fit = a.fit0;
    placeArm(a.arm, r.pos.x, r.pos.y, r.pos.z, r.q, r.elbow.x, r.elbow.y, r.elbow.z);
    return;
  }
  a.arm.userData.fit = a.fit1 ? blendFit(a.fit0, a.fit1, k, a.fitW) : a.fit0;
  const part = a.follow.part, l = a.follow.local;
  part.updateMatrix();
  _a.copy(l.pos).applyMatrix4(part.matrix);
  _b.copy(l.elbow).applyMatrix4(part.matrix);
  _q2.copy(part.quaternion).multiply(l.q);
  _hp.lerpVectors(r.pos, _a, k);
  _ep.lerpVectors(r.elbow, _b, k);
  _q.slerpQuaternions(r.q, _q2, k);
  placeArm(a.arm, _hp.x, _hp.y, _hp.z, _q, _ep.x, _ep.y, _ep.z);
}

function shiftArm(a, dz) {
  const r = a.rest;
  placeArm(a.arm, r.pos.x, r.pos.y, r.pos.z + dz, r.q, r.elbow.x, r.elbow.y, r.elbow.z + dz);
}

// Moving parts and the hands that work them. ars: Arsenal; st: current WeaponState.
export function animateParts(ars, dt, st) {
  ensureFit(ars.models[ars.current]); // a weapon whose hands were left for later is fitted before it shows
  ensureHD(ars);
  if (realAsset(ars.current)) {
    const lod = serviceViewDetail(ars.game);
    requestService(ars, ars.current, lod, installServiceView);
  }
  const m = ars.models[ars.current], tl = ars.tl;
  if (m.parts.rocket) m.parts.rocket.visible = st.ammo > 0;
  let magK = 0;
  if (m.parts.mag) {
    const map = ars.reloadVis || (ars.reloadVis = Object.create(null));
    const vis = map[ars.current] || (map[ars.current] = createReloadVis());
    stepReloadVisual(vis, st, dt);
    magK = vis.handK;
    // the magazine goes with the hand: clear of the well, then down to the belt and out of the picture
    const at = magPath(m.magDrop || [0, -0.3, 0.05], vis.off, _mp);
    m.parts.mag.position.set(m.baseMag.x + at[0], m.baseMag.y + at[1], m.baseMag.z + at[2]);
    m.parts.mag.rotation.x = m.baseMagRot - 0.5 * Math.min(1, vis.off / FP_RELOAD.clearAt) * FP_RELOAD.clear;
    m.parts.mag.visible = vis.visible;
  }
  if (m.parts.carrier) {
    ars.cycleT = Math.max(0, (ars.cycleT || 0) - dt);
    const c = ars.cycleT > 0 ? Math.sin((1 - ars.cycleT / 0.06) * Math.PI) : 0;
    m.parts.carrier.position.z = m.baseCarrier.z + 0.022 * c;
  }
  let pumpOff = 0;
  if (m.parts.pump) {
    if (tl.name === 'pump') { const t = tl.t / tl.dur; pumpOff = t < 0.5 ? seg(0.1, 0.45, t) : 1 - seg(0.55, 0.9, t); }
    m.parts.pump.position.z = m.basePump.z + m.pumpTravel * pumpOff;
  }
  let boltK = 0;
  if (m.parts.bolt) {
    let up = 0, back = 0;
    if (tl.name === 'bolt') {
      const t = tl.t / tl.dur;
      up = t < 0.2 ? seg(0.08, 0.26, t) : 1 - seg(0.74, 0.86, t);
      back = t < 0.5 ? seg(0.28, 0.45, t) : 1 - seg(0.52, 0.7, t);
      boltK = t < 0.5 ? seg(0, 0.1, t) : 1 - seg(0.86, 1, t);
    }
    m.parts.bolt.rotation.z = 1.1 * up;
    m.parts.bolt.position.z = m.baseBolt.z + m.boltTravel * back;
  }
  if (m.parts.cyl) {
    ars.cylAngle = damp(ars.cylAngle, ars.cylTarget, 18, dt);
    m.parts.cyl.rotation.z = ars.cylAngle;
    let h = 0;
    if (tl.name === 'hammer') { const t = tl.t / tl.dur; h = Math.sin(t * Math.PI); }
    m.parts.hammer.rotation.x = 0.6 * h;
  }
  if (m.serviceId) animateServiceCharge(m, st);
  animateSpecial(ars, dt, st, m);
  const A = m.arms;
  // a gun loaded shell by shell: the support hand leaves the fore-end for the loading port while the gun is held there
  const loadK = m.loader ? smooth(clamp(ars.loadHold || 0, 0, 1)) : 0;
  if (m.loader) stepLoader(m, st.reloading && st.reloadDur > 0 ? st.reloadT / st.reloadDur : 0, st.reloading);
  // a gun with neither magazine nor port: the support hand works the part that is loaded (FP_WORK)
  const workK = m.worker ? stepWorker(m, st.reloading && st.reloadDur > 0 ? st.reloadT / st.reloadDur : -1) : 0;
  if (A.l) { if (m.parts.pump && loadK <= 0.001) shiftArm(A.l, m.pumpTravel * pumpOff); else followArm(A.l, m.loader ? loadK : m.worker ? workK : magK); }
  if (A.r) followArm(A.r, A.r.follow && A.r.follow.ride ? 1 : boltK);
  // The actual accepted shot starts the index curl, including the energy weapons.
  const age = ars.game.time - Math.max(ars.lastShot?.[ars.current] ?? -Infinity, m.devicePressAt ?? -Infinity);
  const beamAge = ars.game.time - (m.beamPressAt ?? -Infinity);
  const press = beamAge >= 0 && beamAge < .08 ? 1 : age >= 0 && age < .12 ? Math.sin(Math.PI * age / .12) : 0;
  const swing = ars.kickRoll*.1 + ars.swayX*.35 + Math.sin(ars.game.player.bobPhase)*ars.game.player.sprintT*.012;
  swingSling(m.parts.sling, swing, dt);
  const release = Math.sin(Math.PI * ars.throwT);
  ars.gearWet = stepGearWet(ars.gearWet, gearWetTarget(ars.game?.weather), dt);
  uGearWet.value = ars.gearWet;
  if (ars.game?.player?.presentation) ars.game.player.presentation.wetness = ars.gearWet;
  const sf = ars.shoulderFollow || (ars.shoulderFollow = createShoulderFollow());
  const bodyFx = ars._bodyFx || (ars._bodyFx = { x: 0, y: 0, z: 0, elbowY: 0 });
  const recoilZ = (ars.kick || 0) * 0.8 + (ars.feel ? ars.feel.back.x : 0);
  const pres = ars.game?.player?.presentation;
  const landTrail = pres ? pres.landTrail : (ars.game?.player?.landDip || 0);
  stepShoulderFollow(sf, recoilZ, landTrail, dt, bodyFx);
  const adsSmooth = smooth(ars.ads);
  if (pres && !isReducedMotion(ars.game?.settings)) {
    const breathAmp = lerp(FP_BREATH.shoulderMin, FP_BREATH.shoulderMax, pres.exertion);
    const breathY = (1 - adsSmooth * 0.85) * pres.breath * breathAmp;
    bodyFx.y += breathY;
    bodyFx.elbowY = -breathY * FP_BREATH.elbowCounter - Math.min(FP_BREATH.landElbowMax, landTrail * FP_BREATH.landElbowGain);
  } else {
    bodyFx.elbowY = -Math.min(FP_BREATH.landElbowMax, landTrail * FP_BREATH.landElbowGain);
  }
  if (fpBody) stepFragHand(fpBody, ars, dt);
  if (fpBody) {
    const life = ars.fingerLife || (ars.fingerLife = createFingerLife()), lk = _life;
    const lf = m.loader ? loadK : m.worker ? workK : magK;
    lk.id = ars.current; lk.away = ars.switchT || 0;
    lk.transit.l = lf; lk.transit.r = boltK;
    fpBody.life = stepFingerLife(life, lk, dt);
  }
  fpBody?.update(m, ars.current, adsSmooth, ars.scopeOn || (ars.current==='drone' && ars.game.specials?.feedActive()), ars.game.mapKey === 'pier', press, release, bodyFx);
  // red-dot reticles at infinity and the energy-glow clock
  ENERGY_TIME.value += dt;
  ars.sightWindow = false;
  if (m.reticles && m.reticles.length) {
    m.group.updateWorldMatrix(true, false);
    placeReticles(m, ars.game && ars.game.vmCamera ? ars.game.vmCamera.getWorldPosition(_eye) : _eye.set(0, 0, 0), ars.game?.MM?.lens);
    if (ars.ads >= SCOPE_CFG.ads.scopeFull && !ars.optic.sight.overlay) {
      for (const r of m.reticles) {
        ars.sightWindow ||= r.mesh.visible;
        r.mesh.visible = false;
      }
    }
  }
  if (m.ocular) {
    // the eyepiece darkens as it comes up to the eye, then the scope overlay takes over (hud)
    const k = seg(0.35, 0.9, ars.ads);
    m.ocular.material.opacity = lerp(0.18, 1, k);
    m.ocular.material.color.setRGB(0.004 * (1 - k), 0.01 * (1 - k), 0.02 * (1 - k));
  }
}

// Holder pose: hip <-> ADS, sprint, look sway, bob, recoil spring, reload, switch, throw, melee, lean.
export function poseHolder(ars, dt, input, player) {
  const m = ars.models[ars.current], d = ars.states[ars.current].def;
  const a = d.melee ? 0 : smooth(ars.ads);
  const axis = FP_SIGHT_AXIS[ars.current];
  let px = lerp(m.hip[0], axis ? -axis[0] : 0, a), py = lerp(m.hip[1], axis ? -axis[1] : -m.sightY, a), pz = lerp(m.hip[2], m.adsZ, a);
  let rx = 0, ry = 0, rz = 0;
  if (m.hipRot) { rx = m.hipRot[0] * (1 - a); ry = m.hipRot[1] * (1 - a); rz = m.hipRot[2] * (1 - a); }
  // sprint: muzzle down and across the body, pulled in so the gun stays clear of the camera
  const s = player.sprintT * (1 - a);
  if (!d.melee) {
    const S = m.longGun ? FP_SPRINT : FP_SPRINT.other;
    px += S.pos[0] * s; py += S.pos[1] * s; pz += S.pos[2] * s; rx += S.rot[0] * s; ry += S.rot[1] * s; rz += S.rot[2] * s;
  }
  else { py -= 0.05 * s; rx -= 0.3 * s; }
  // slide: the gun drops a little, cants and rides back toward the body (less when aiming)
  const sl = (player.slide || 0) * (1 - a * FP_SLIDE.adsKeep);
  px += FP_SLIDE.pos[0] * sl; py += FP_SLIDE.pos[1] * sl; pz += FP_SLIDE.pos[2] * sl;
  rx += FP_SLIDE.rot[0] * sl; ry += FP_SLIDE.rot[1] * sl; rz += FP_SLIDE.rot[2] * sl;
  // look sway (normalized to 60 Hz reference so 30/60/120 Hz give the same apparent weapon inertia)
  const swayK = motionSwayMul(ars.game?.settings);
  const k = (1 - a * 0.8) * swayK;
  const lookActive = player.alive !== false && !player.frozen && !player.pilotLocked;
  stepLookSway(ars, input?.mdx ?? 0, input?.mdy ?? 0, dt, lookActive);
  px += ars.swayX * 0.7 * k; py += ars.swayY * 0.7 * k;
  ry += ars.swayX * 1.4 * k; rx += ars.swayY * 1.2 * k; rz += ars.swayX * 1.0 * k;
  if (player.hipY || player.hipP) { ry += player.hipY; rx += player.hipP; } // realistic hip motion: where the shot goes
  // movement bob + vertical lag + breathing coupling
  const bob = player.bobAmt * (1 - a * 0.88) * motionBobMul(ars.game?.settings);
  px += Math.cos(player.bobPhase) * 0.0065 * bob;
  py += -Math.abs(Math.sin(player.bobPhase)) * 0.0075 * bob + 0.0035 * bob;
  rz += Math.cos(player.bobPhase) * 0.012 * bob;
  if (player.presentation && !isReducedMotion(ars.game?.settings)) {
    const p = player.presentation;
    py += (1 - a) * p.breath * lerp(FP_BREATH.shoulderMin, FP_BREATH.shoulderMax, p.exertion) * FP_BREATH.weaponShare;
  }
  py += clamp(-player.body.vy * 0.003, -0.025, 0.025) * (1 - a * 0.6) * swayK;
  py -= player.landDip * 0.35 * swayK;
  // kerbs and terrace steps: the weapon dips through its own spring (viewmodel_step.js); on a flight the
  // camera already follows the incline
  py += holderStepY(ars, player, dt);
  // recoil spring
  if (!Number.isFinite(ars.kick)) ars.kick = 0;
  if (!Number.isFinite(ars.kickRot)) ars.kickRot = 0;
  if (!Number.isFinite(ars.kickRoll)) ars.kickRoll = 0;
  ars.kick = damp(ars.kick, 0, 15, dt);
  ars.kickRot = damp(ars.kickRot, 0, 13, dt);
  ars.kickRoll = damp(ars.kickRoll, 0, 11, dt);
  pz += ars.kick * 0.8; rx += ars.kickRot; py += ars.kick * 0.12; rz += ars.kickRoll;
  // per-shot springs (src/recoil_feel.js): setback toward the eye, muzzle rise, roll and a little side kick
  const f = ars.feel;
  if (f) { pz += f.back.x; py += f.back.x * 0.15; rx += f.rise.x; rz += f.roll.x; ry += f.side.x; }
  // the hands' knocks (magazine, bolt, shells) and flinches, on their own slower springs
  if (f && f.hBack) { pz += f.hBack.x * swayK; rx += f.hRise.x * swayK; rz += f.hRoll.x * swayK; py -= f.hDrop.x * swayK; }
  // reload: tilt the gun to present the magwell / loading port
  const st = ars.states[ars.current];
  // a shell-by-shell reload is held between shells, so the gun is carried up to that pose and back, not cut to it
  const held = d.shellReload && ars.switchT <= 0 ? (st.reloading ? 1 : 0) : 0;
  ars.loadHold = d.shellReload ? damp(ars.loadHold || 0, held, held ? FP_RELOAD.holdIn : FP_RELOAD.holdOut, dt) : 0;
  if (st.reloading || ars.loadHold > 0.002) {
    const f = st.reloading ? st.reloadT / st.reloadDur : 0;
    const dip = d.shellReload ? (0.75 + 0.25 * Math.sin(f * Math.PI)) * ars.loadHold : Math.sin(Math.min(1, f) * Math.PI);
    const own = m.loader ? FP_LOAD.gun : m.reloadPose ? null : FP_RELOAD_POSE;
    const rp = own ? own.pose : m.reloadPose;
    ry += (own ? own.yaw : m.reloadYaw || 0) * dip;
    px += rp[0] * dip; py += rp[1] * dip; pz += Math.max(rp[2] + FP_RELOAD.pull, FP_RELOAD.out) * dip; rz += rp[3] * dip * FP_RELOAD.tilt; rx += rp[4] * dip * FP_RELOAD.tilt; py += FP_RELOAD.lift * dip; rx += FP_RELOAD.pitch * dip;
    if (d.shellReload) py += Math.sin(f * Math.PI) * 0.01 * ars.loadHold;
  }
  // switch raise / lower
  if (ars.switchT > 0) { const t = smooth(ars.switchT), W = m.longGun ? FP_SWITCH.long : FP_SWITCH; py -= W.drop * t; rx += W.pitch * t; rz += W.roll * t; pz += W.back * t; }
  // grenade throw dip
  if (ars.throwT > 0) { const t = Math.sin(ars.throwT * Math.PI); py -= 0.15 * t; rx -= 0.5 * t; rz -= 0.3 * t; }
  const tl = ars.tl;
  if (tl.name === 'slash') {
    const t = tl.t / tl.dur;
    const sw = t < 0.35 ? smooth(t / 0.35) : 1 - smooth((t - 0.35) / 0.65);
    ry += lerp(0.9, -0.9, smooth(clamp(t / 0.5, 0, 1))) * (1 - smooth(clamp((t - 0.5) / 0.5, 0, 1))) * 0.9 - 0.5 * sw;
    px -= 0.16 * sw; pz -= 0.14 * sw; py += 0.03 * sw; rz += 0.7 * sw;
  } else if (tl.name === 'bolt') {
    const t = tl.t / tl.dur;
    rz -= 0.14 * Math.sin(t * Math.PI); py -= 0.01 * Math.sin(t * Math.PI); px -= 0.01 * Math.sin(t * Math.PI);
  } else if (tl.name === 'pump') {
    const t = tl.t / tl.dur;
    rx += 0.05 * Math.sin(t * Math.PI); pz += 0.01 * Math.sin(t * Math.PI);
  }
  px += 0.025 * player.lean * (1 - a); rz -= 0.1 * player.lean * (1 - a);
  // position fields directly: three.js set() takes three doubles, one boxed heap number per frame. The
  // rotation keeps set(), which is what syncs the Euler's quaternion.
  const hp = m.holder.position;
  hp.x = px; hp.y = py; hp.z = pz;
  // the hip view of a carried long gun is wider than the aimed one (FP_VIEW)
  const cam = ars.game?.vmCamera, fov = ars.vmFovTrial && a < 0.001 ? ars.vmFovTrial : viewFov(m.longGun, a);
  if (cam && Math.abs(cam.fov - fov) > 0.005) { cam.fov = fov; cam.updateProjectionMatrix(); }
  m.holder.rotation.set(rx, ry, rz, 'YXZ');
}
