// Tier P draw-stage camera and view-model presentation.
// Reads player.movePresentation (post-collision motion), applies cosmetic transforms ONLY during rendering,
// and restores the exact gameplay camera and weapon-holder state immediately afterward.
// Zero per-frame allocations; never writes player.fov, player.roll, player.sprintFov, or player.body.
import * as THREE from 'three';
import { PLAYER, clamp, lerp } from './config.js';
import { SLIDE } from './config_move.js';
import { isRealistic } from './rules.js';
import { isReducedMotion } from './player_exertion.js';
import { FP_BREATH } from './viewmodel_config.js';
import { comfortProfile } from './camera_comfort.js';
import { createVaultView, resetVaultView, evalVaultView } from './vault_view.js';
import { createWeightTransfer, resetWeightTransfer, stepWeightTransfer } from './viewmodel_weight.js';

const DEG = Math.PI / 180;
const smooth = (t) => t * t * (3 - 2 * t);

const CAM_PRES_TUNE = Object.freeze({
  sprintRiseTau: 0.11,
  sprintFallTau: 0.14,
  sprintBlockedTau: 0.06,
  airSprintHold: 0.135,
  strafeInTau: 0.09,
  strafeOutTau: 0.12,
  turnInTau: 0.09,
  turnOutTau: 0.12,
  turnAccelRef: 12,
  turnMinSpeed: 1.0,
});

function expStep(cur, target, tau, dt) {
  if (!(dt > 0) || !Number.isFinite(dt)) return cur;
  const next = cur + (target - cur) * (1 - Math.exp(-dt / tau));
  return target === 0 && Math.abs(next) < 1e-5 ? 0 : next;
}

function findFpBody(state, arsenal) {
  if (state.fpBodyRef) return state.fpBodyRef;
  const children = arsenal?.root?.children;
  if (!children) return null;
  for (let i = 0; i < children.length; i++) {
    const fb = children[i]?.userData?.fpBody;
    if (fb) {
      state.fpBodyRef = fb;
      return fb;
    }
  }
  return null;
}

export function createCameraPresentation() {
  return {
    active: false,
    savedPos: new THREE.Vector3(),
    savedRot: new THREE.Euler(0, 0, 0, 'YXZ'),
    savedQuat: new THREE.Quaternion(),
    savedFov: 80,
    savedProj: new THREE.Matrix4(),
    savedProjInv: new THREE.Matrix4(),
    savedMatWorld: new THREE.Matrix4(),
    savedMatWorldInv: new THREE.Matrix4(),
    holderSaved: false,
    holderRef: null,
    holderPos: new THREE.Vector3(),
    holderRot: new THREE.Euler(0, 0, 0, 'YXZ'),
    holderQuat: new THREE.Quaternion(),
    fpBodyRef: null,
    strafeRoll: 0,
    turnRoll: 0,
    actualSprint: 0,
    airSprintT: 0,
    lastLife: -1,
    vaultView: createVaultView(),
    _vaultOut: { x: 0, y: 0, z: 0 },
    weightState: createWeightTransfer(),
    weightOut: { x: 0, y: 0, z: 0, twist: 0, pitch: 0, elbowIn: 0 },
    weightOpts: { ads: 0, crouch: 0, scale: 1, stepPulseId: 0, stepPulseFoot: 0, stepPulseStrength: 0 },
    prof: {
      id: 'natural',
      strafeDeg: 0.55,
      turnDeg: 0.20,
      leanRollMaxDeg: 3.0,
      slideRollMaxDeg: 1.5,
      vaultRollScale: 0.60,
      sprintFovDeg: 2.0,
      slideFovDeg: 3.0,
      bobScale: 0.60,
      breathCamScale: 0.65,
      landDipScale: 0.75,
      armWeightScale: 1.0,
    },
  };
}

export function resetCameraPresentation(state, life = -1) {
  if (!state) return state;
  state.strafeRoll = 0;
  state.turnRoll = 0;
  state.actualSprint = 0;
  state.airSprintT = 0;
  state.lastLife = life;
  state.active = false;
  state.holderSaved = false;
  state.holderRef = null;
  resetVaultView(state.vaultView);
  resetWeightTransfer(state.weightState);
  if (state.weightOut) {
    state.weightOut.x = state.weightOut.y = state.weightOut.z = 0;
    state.weightOut.twist = state.weightOut.pitch = state.weightOut.elbowIn = 0;
  }
  return state;
}

export function applyCameraPresentation(state, game, dt) {
  const cam = game && game.camera, player = game && game.player;
  if (!state || !cam || !player) return false;
  if (player.life !== state.lastLife || !player.alive) {
    resetCameraPresentation(state, player.life ?? -1);
  }
  if (!player.alive) return false;

  // Snapshot exact gameplay camera transform and projection before any cosmetic change.
  cam.updateMatrixWorld();
  state.savedPos.copy(cam.position);
  state.savedRot.copy(cam.rotation);
  state.savedQuat.copy(cam.quaternion);
  state.savedFov = cam.fov;
  state.savedProj.copy(cam.projectionMatrix);
  state.savedProjInv.copy(cam.projectionMatrixInverse);
  state.savedMatWorld.copy(cam.matrixWorld);
  state.savedMatWorldInv.copy(cam.matrixWorldInverse);
  state.active = true;
  state.holderSaved = false;
  state.holderRef = null;

  const mp = player.movePresentation;
  const prof = comfortProfile(game.settings, !!game.touchMode, state.prof);
  const frameDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 1 / 60;
  const ads = clamp(player.ads || 0, 0, 1);

  const grounded = mp ? !!mp.grounded : !!player.body?.onGround;
  const blocked = mp ? !!mp.blocked : false;
  const sliding = mp ? !!mp.sliding : !!player.sliding;
  const vaulting = mp ? !!mp.vaulting : !!player.vaulter?.active;
  const forward = mp ? mp.forward : 0;
  const lateral = mp ? mp.lateral : 0;
  const speed = mp ? mp.speed : (player.speed || 0);
  const accelLat = mp && Number.isFinite(mp.accelLateral) ? mp.accelLateral : 0;

  // 1. Actual-motion sprint presentation (neutral when blocked; 135 ms takeoff continuation).
  const walkSp = PLAYER.walk;
  const sprintSpan = Math.max(0.1, PLAYER.sprint - walkSp);
  let targetSprint = 0;
  if (grounded && !blocked && !sliding && !vaulting) {
    targetSprint = clamp((forward - walkSp) / sprintSpan, 0, 1);
    state.airSprintT = targetSprint > 0.05 ? CAM_PRES_TUNE.airSprintHold : 0;
  } else if (!grounded && !sliding && !vaulting && state.airSprintT > 0 && forward > walkSp) {
    state.airSprintT = Math.max(0, state.airSprintT - frameDt);
    targetSprint = clamp((forward - walkSp) / sprintSpan, 0, 1);
  } else {
    state.airSprintT = 0;
  }
  const sprintTau = blocked ? CAM_PRES_TUNE.sprintBlockedTau
    : (targetSprint > state.actualSprint ? CAM_PRES_TUNE.sprintRiseTau : CAM_PRES_TUNE.sprintFallTau);
  state.actualSprint = expStep(state.actualSprint, targetSprint, sprintTau, frameDt);

  // 2. Actual-velocity strafe roll (signed lateral velocity, never input sign).
  const maxStrafe = prof.strafeDeg * DEG;
  const targetStrafe = grounded && !sliding && !vaulting
    ? -clamp(lateral / walkSp, -1, 1) * maxStrafe * (1 - ads)
    : 0;
  const strafeTau = (Math.abs(targetStrafe) > Math.abs(state.strafeRoll) || targetStrafe * state.strafeRoll < 0)
    ? CAM_PRES_TUNE.strafeInTau : CAM_PRES_TUNE.strafeOutTau;
  state.strafeRoll = expStep(state.strafeRoll, targetStrafe, strafeTau, frameDt);

  // 3. Grounded running turn bank from actual lateral acceleration (suppressed when stationary / ADS / slide / vault / air).
  const maxTurn = prof.turnDeg * DEG;
  let targetTurn = 0;
  if (grounded && !sliding && !vaulting && speed > CAM_PRES_TUNE.turnMinSpeed && ads < 0.1) {
    const speedGate = clamp((speed - CAM_PRES_TUNE.turnMinSpeed) / Math.max(0.1, walkSp - CAM_PRES_TUNE.turnMinSpeed), 0, 1);
    targetTurn = -clamp(accelLat / CAM_PRES_TUNE.turnAccelRef, -1, 1) * maxTurn * speedGate * (1 - ads);
  }
  const turnTau = Math.abs(targetTurn) > Math.abs(state.turnRoll) ? CAM_PRES_TUNE.turnInTau : CAM_PRES_TUNE.turnOutTau;
  state.turnRoll = expStep(state.turnRoll, targetTurn, turnTau, frameDt);

  // 4. Apply roll adjustments (replace input roll, scale lean / slide / vault roll to comfort cap; zero added pitch).
  const rawLeanRoll = player.leanState ? player.leanState.roll : 0;
  const maxLeanRoll = prof.leanRollMaxDeg * DEG;
  const visLeanRoll = clamp(rawLeanRoll, -maxLeanRoll, maxLeanRoll);

  const rawSlideRoll = (player.slide || 0) * SLIDE.roll * (player.slider ? player.slider.side : 0);
  const maxSlideRoll = prof.slideRollMaxDeg * DEG;
  const visSlideRoll = clamp(rawSlideRoll, -maxSlideRoll, maxSlideRoll);

  const rawMoveRoll = player.moveRoll || 0;
  const visMoveRoll = rawMoveRoll * prof.vaultRollScale;

  const deltaRoll = (state.strafeRoll + state.turnRoll - (player.roll || 0))
    + (visLeanRoll - rawLeanRoll)
    + (visSlideRoll - rawSlideRoll)
    + (visMoveRoll - rawMoveRoll);

  if (deltaRoll !== 0) {
    cam.rotation.set(cam.rotation.x, cam.rotation.y, cam.rotation.z + deltaRoll, cam.rotation.order);
  }

  // 5. Scale bob, realistic camera breath, and landing dip to comfort profile (with ceiling clearance check).
  const real = isRealistic(game);
  const motionOk = !isReducedMotion(game.settings);
  const ex = player.presentation ? (player.presentation.exertion || 0) : 0;
  const rawBobScale = real && motionOk ? 1 + 0.1 * ex : 1;
  const origBobY = (1 - ads) * Math.sin(player.bobPhase * 2) * 0.03 * (player.bobAmt || 0) * rawBobScale;
  const origBobX = (1 - ads) * Math.cos(player.bobPhase) * 0.022 * (player.bobAmt || 0) * rawBobScale;
  const cy = Math.cos(player.yaw), sy = Math.sin(player.yaw);

  let dx = cy * origBobX * (prof.bobScale - 1);
  let dz = -sy * origBobX * (prof.bobScale - 1);
  let dy = origBobY * (prof.bobScale - 1);

  if (real && motionOk && player.presentation) {
    const origBreath = clamp((1 - ads) * player.presentation.breath * lerp(FP_BREATH.camMin, FP_BREATH.camMax, ex), -FP_BREATH.camMax, FP_BREATH.camMax);
    dy += origBreath * (prof.breathCamScale - 1);
  }
  if (!vaulting) {
    dy += (1 - prof.landDipScale) * (player.landDip || 0) * (1 - ads);
  }
  if (dx !== 0 || dy !== 0 || dz !== 0) {
    const nx = cam.position.x + dx;
    const nz = cam.position.z + dz;
    const ny = player._clearEye ? player._clearEye(nx, cam.position.y + dy, nz) : cam.position.y + dy;
    cam.position.set(nx, ny, nz);
  }

  // 5b. Continuous vault/mantle camera presentation (replaces first-frame jump while locked in traversal).
  if (evalVaultView(state.vaultView, player, game.physics, cam.position.x, cam.position.y, cam.position.z, frameDt, state._vaultOut)) {
    cam.position.set(state._vaultOut.x, state._vaultOut.y, state._vaultOut.z);
  }

  // 6. Visual-only FOV (never touches player.fov).
  const origFovKick = (player.sprintFov || 0) * 4 + (player.slide || 0) * SLIDE.fovKick;
  const baseFov = Number.isFinite(player.fov) ? player.fov - origFovKick : state.savedFov - origFovKick;
  const newFovKick = (state.actualSprint * prof.sprintFovDeg + (player.slide || 0) * prof.slideFovDeg) * (1 - ads);
  const visFov = baseFov + newFovKick;
  if (Math.abs(visFov - cam.fov) > 1e-4) {
    cam.fov = visFov;
    cam.updateProjectionMatrix();
  }

  // 7. Draw-time weapon holder sprint correction & directional arm weight transfer.
  const ars = game.arsenal;
  const m = ars && ars.models && ars.models[ars.current];
  const d = ars && ars.states && ars.states[ars.current] && ars.states[ars.current].def;
  const fb = findFpBody(state, ars);
  if (fb) {
    const wOpts = state.weightOpts;
    wOpts.ads = d && d.melee ? 0 : smooth(ars?.ads ?? player.ads ?? 0);
    wOpts.crouch = player.eyeCrouch || 0;
    wOpts.scale = prof.armWeightScale;
    const ls = game.audio && game.audio.localSteps;
    wOpts.stepPulseId = ls ? ls.pulseId || 0 : 0;
    wOpts.stepPulseFoot = ls ? ls.pulseFoot || 0 : 0;
    wOpts.stepPulseStrength = ls ? ls.pulseStrength || 0 : 0;
    stepWeightTransfer(state.weightState, mp, wOpts, frameDt, state.weightOut);
    if (typeof fb.setMoveWeight === 'function') fb.setMoveWeight(state.weightOut);
  }
  if (m && m.holder && d) {
    const a = d.melee ? 0 : smooth(ars.ads || 0);
    const shownSprintT = Math.max(state.actualSprint, player.moveLow || 0);
    const ds = (shownSprintT - (player.sprintT || 0)) * (1 - a);
    if (Math.abs(ds) > 1e-4) {
      state.holderRef = m.holder;
      state.holderPos.copy(m.holder.position);
      state.holderRot.copy(m.holder.rotation);
      state.holderQuat.copy(m.holder.quaternion);
      state.holderSaved = true;

      const hp = m.holder.position, hr = m.holder.rotation;
      if (!d.melee) {
        hp.x -= 0.02 * ds;
        hp.y -= 0.02 * ds;
        hp.z += 0.02 * ds;
        hr.set(hr.x - 0.16 * ds, hr.y + 0.36 * ds, hr.z + 0.32 * ds, 'YXZ');
      } else {
        hp.y -= 0.05 * ds;
        hr.set(hr.x - 0.3 * ds, hr.y, hr.z, 'YXZ');
      }
      m.holder.updateMatrixWorld(true);
    }
  }
  if (fb && typeof fb.repose === 'function') fb.repose();

  cam.updateMatrixWorld();
  return true;
}

export function restoreCameraPresentation(state, game) {
  if (!state || !state.active) return;
  const cam = game && game.camera;
  if (cam) {
    cam.position.copy(state.savedPos);
    cam.quaternion.copy(state.savedQuat);
    cam.rotation._x = state.savedRot.x;
    cam.rotation._y = state.savedRot.y;
    cam.rotation._z = state.savedRot.z;
    cam.rotation._order = state.savedRot.order;
    cam.fov = state.savedFov;
    cam.projectionMatrix.copy(state.savedProj);
    cam.projectionMatrixInverse.copy(state.savedProjInv);
    cam.matrixWorld.copy(state.savedMatWorld);
    cam.matrixWorldInverse.copy(state.savedMatWorldInv);
  }
  if (state.holderSaved && state.holderRef) {
    const h = state.holderRef;
    h.position.copy(state.holderPos);
    h.quaternion.copy(state.holderQuat);
    h.rotation._x = state.holderRot.x;
    h.rotation._y = state.holderRot.y;
    h.rotation._z = state.holderRot.z;
    h.rotation._order = state.holderRot.order;
    h.updateMatrixWorld(true);
    const fb = findFpBody(state, game && game.arsenal);
    if (fb && typeof fb.repose === 'function') fb.repose();
  }
  state.holderSaved = false;
  state.holderRef = null;
  state.active = false;
}
