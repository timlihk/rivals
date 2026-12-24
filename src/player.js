// First-person player: movement, camera feel, health.
import { FEEL_FLINCH } from './config_gunfeel.js';
import { PLAYER, STAMINA, LEAN, NOISE, clamp, damp, lerp } from './config.js';
import { sensitivityScale, fovForMagnification, adsMoveMul } from './aim_optics.js';
import { Stamina } from './stamina.js';
import { SLIDE, MOVE, GROUND, STAIR, REAL_MOVE } from './config_move.js';
import { followHeight, groundSpeed } from './ground_follow.js';
import { eyeStep, landDipStep, surfaceSmooth } from './eye_follow.js';
import { createCrouchEase, crouchEaseStep, crouchEaseAt } from './crouch_view.js';
import { rulesOf, isRealistic } from './rules.js';
import { createMovePresentation, resetMovePresentation, updateMovePresentation, isNaturalMove } from './move_profile.js';
import { groundMoveNatural, airAccelNatural, landingPenaltyNatural, directionalBaseSpeed, readTouchMag, touchSprintStep, overheadClearanceTime, autoLeanStep } from './move_natural.js';
import { createPresentation, resetPresentation, stepPresentation, isReducedMotion } from './player_exertion.js';
import { FP_BREATH } from './viewmodel_config.js';
import { createRealSway, realSwayStep } from './aim_sway.js';
import { SlideCtl } from './player_slide.js';
import * as VaultMod from './player_vault.js';
// the vault controller is optional: if src/player_vault.js stops exporting VaultCtl the game still boots and
// simply cannot vault (src/input.js never imports that module; it only exposes setFireLock / setVaultHint)
const VaultCtl = VaultMod.VaultCtl || class { constructor() { this.active = false; this.locks = { fire: false }; } reset() {} update() { return this; } };
import { LEAN_MOVE, createLean, leanStep, leanStepInto } from './move_lean.js';
import { encodeMove } from './move_net.js';
import { playerRaycast, traversalOffset } from './player_hitpose.js';
import { createGait, gaitMove, gaitRest, gaitLand, gaitBob, strideFor, directionScale } from './step_cadence.js';
import { STRIDE, STEP_GAIT } from './config_steps.js';

import { onFlight, posedBase, stairBlend, stairPace, stairStride } from './stair_motion.js';
import { movementAxis } from './touch_look.js';
import { HANDLING as H } from './config_handling.js';
import { landingSettle, turnRemainder } from './handling.js';

import { COMBAT as C } from './config_combat.js';
import { warnFall, landPlayer } from './landing.js';
import { hitResponse } from './combat_response.js';
import { captureDeath } from './death_capture.js';
import { teamHeld } from './team_countdown.js';
import { wadeQuery, stepWadeWake } from './wade.js';
import { computeGentleAimSlow } from './access_assist.js';
import { motionShakeMul } from './access_motion.js';
import { underdogOf } from './duel_underdog.js';
const DEG = Math.PI / 180;
const _wade = { depth: 0, kind: 'none', surfaceY: 0, mul: 1 };


export class Player {
  constructor(game) {
    this.game = game;
    this.body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: PLAYER.radius, h: PLAYER.height, onGround: false };
    this.yaw = 0; this.pitch = 0; this.turnX = this.turnY = 0;
    this.hp = PLAYER.hp;
    this.alive = true;
    this.frozen = false;
    this.lookFree = false;
    this.crouching = false;
    this.crouchT = 0;
    this.crouchEase = createCrouchEase(); this.eyeCrouch = 0; // the first-person eye (src/crouch_view.js)
    this.stepLag = 0; this.groundView = { y: 0, v: 0, lead: true }; // eye_follow.js
    this.bobPhase = 0; this.bobAmt = 0;
    this.kickPitch = 0; this.kickYaw = 0;
    this.shake = 0; this.roll = 0;
    this.fov = 80;
    this.landDip = 0;
    this.coyote = 0; this.jumpBuf = 0;
    this.sprinting = false; this.sprintT = 0;
    this.sprintBlock = 0;
    this.moveMul = 1;      // set by the arsenal (weapon weight, a spun-up minigun) and the freeze ray chill
    this.turnMul = 1;      // look speed multiplier (freeze ray chill, src/gadgets.js)
    this.ads = 0;
    this.zoom = 1;
    this.speed = 0;
    this.stepDist = 0;
    this.gait = createGait();  // footfalls and view bob on one stride (src/step_cadence.js)
    this.deadT = 0;
    this.shakeT = 0;
    this.lastHurt = -10;
    this.stamina = new Stamina(STAMINA);
    this.lean = 0; this.leanX = 0; this.leanZ = 0;   // -1..1 and the eye offset it gives (m)
    this.scoped = false; this.swayP = 0; this.swayY = 0; this.hipP = 0; this.hipY = 0;
    this.landSlow = 0; this.landSlowMul = PLAYER.landSlowMul; this.landSettle = 0; this.hurtSlow = this.concussion = this.passStress = 0;
    this.wadeKind = 'none'; this._wadeDist = 0;
    this.sliding = false; this.slide = 0;  // slide running; 0..1 strength (camera / view model), src/player_slide.js
    this.slider = new SlideCtl(this);
    this.cornerT = 0; this.cornerSide = 0;
    this.leanState = createLean();          // the Q / E lean on its reducer (src/move_lean.js)
    this.spreadMul = 1;                     // weapon spread multiplier of the lean (weapons.spread)
    this.vaulter = new VaultCtl(this);      // vault / mantle, src/player_vault.js
    this.vaultPhase = 0;                    // 0..1 phase of the running move, 0 while none runs (src/move_net.js)
    this.moveRoll = 0; this.moveLow = 0;    // camera roll (rad) and weapon lowering (0..1) of a running move
    this.sprintFov = 0;                     // sprint blend for the field of view; sprintT also carries moveLow
    this.life = 0;         // life counter: +1 at every spawn (team play checks hits against it)
    this.protectedUntil = 0; // spawn protection until this game time (s); firing ends it (weapons.js)
    this.shrinkEye = 1; this.shrinkSpeed = 1; this.shrinkJump = 1; this.shrinkBody = 1; this.shrinkPitch = 1;
    this.stunT = 0; this.pilotLocked = false; // shrink ray and the parked drone (src/specials_play.js)
    this._sprintChord = false;
    this._touchSprint = { engaged: false, frac: 0 };
    this._airSteer = { x: 0, z: 0 };
    this._landPen = { velKeep: 1, moveMul: 1, duration: 0 };
    this._clearOut = { tEnter: Infinity, reqCrouch: 0 };
    this._clearEaseOut = { y: 0, v: 0 };
    this._autoLean = { side: 0, cand: 0, stableT: 0, lossT: 0, probeT: 0 };
    this._leanIn = { want: 0, yaw: 0, freeL: 0, freeR: 0, sprinting: false, sliding: false, airborne: false };
    this.presentation = createPresentation();
    this.movePresentation = createMovePresentation();
    this._movePresFlags = { sliding: false, vaulting: false, crouching: false, sprinting: false };
    this.exertion = 0;
    this._presIn = { alive: true, staminaFrac: 1, sprinting: false, passStress: 0, landDip: 0, landDipGoal: 0, holding: false, exhale: 0 };
  }

  reset(x, y, z, yaw) {
    this.fallWarned = false;
    this.lookFree = false; // a new life or round: frozen means no look again unless the team countdown says so
    const b = this.body;
    b.x = x; b.y = y; b.z = z; b.vx = b.vy = b.vz = 0; b.h = PLAYER.height; b.onGround = false;
    this.yaw = yaw; this.pitch = 0; this.turnX = this.turnY = 0;
    this.hp = PLAYER.hp; this.alive = true;
    this.crouching = false; this.crouchT = 0;
    this.crouchEase = createCrouchEase(); this.eyeCrouch = 0; // a teleport starts standing
    this.kickPitch = this.kickYaw = 0; this.shake = 0; this.roll = 0;
    followHeight(this.groundView, y, false, 0); // a teleport: the eye starts on the new feet
    Object.assign(this.groundView, { lastTarget: y, lastFeet: y, lastSupport: null, lastStair: null, lastGraded: false, lastX: x, lastZ: z });
    b.stair = null; b.support = null; b.gradeX = b.gradeZ = b.groundSlip = 0;
    this.stepDist = 0; this.gait = createGait();
    this.bobAmt = 0;
    this.stepLag = 0; this.landDip = 0; this.landDipGoal = 0; this.landDipState = null; this.deadT = 0;
    this.sprinting = false; this.sprintT = 0; this.sprintFov = 0; this.ads = 0;
    this.sprintBlock = 0; this.jumpBuf = this.coyote = 0;
    this.stamina.reset();
    this.lean = 0; this.leanX = 0; this.leanZ = 0;
    this.cornerT = 0; this.cornerSide = 0;
    this.leanState = createLean(); this.spreadMul = 1;
    this.scoped = false; this.swayP = 0; this.swayY = 0; this.hipP = 0; this.hipY = 0; this.realSway = null; this.landSlow = 0; this.landSlowMul = PLAYER.landSlowMul; this.landSettle = 0; this.hurtSlow = this.concussion = this.passStress = 0;
    this.wadeKind = 'none'; this._wadeDist = 0;
    this.slider.reset();
    this.vaulter.reset(); this.vaultPhase = 0; this.moveRoll = 0; this.moveLow = 0;
    this.shrinkEye = this.shrinkSpeed = this.shrinkJump = this.shrinkBody = this.shrinkPitch = 1;
    this.stunT = 0; this.pilotLocked = false;
    this._sprintChord = false;
    this._touchSprint.engaged = false; this._touchSprint.frac = 0;
    this._airSteer.x = 0; this._airSteer.z = 0;
    this._autoLean.side = 0; this._autoLean.cand = 0; this._autoLean.stableT = 0; this._autoLean.lossT = 0; this._autoLean.probeT = 0;
    resetPresentation(this.presentation);
    resetMovePresentation(this.movePresentation, yaw);
    this.exertion = 0;
    this.life++;
  }

  // The eye the camera, the first-person weapon and the shot share. Its crouch part eases on eyeCrouch
  // (src/crouch_view.js), not crouchT, so the view has no first-frame step.
  eyeY() {
    return lerp(PLAYER.eye, PLAYER.crouchEye, this.eyeCrouch) * (this.shrinkEye || 1) - this.leanState.drop;
  }
  // The body's eye on the old crouchT clock: the head hit box, bot sight and the lean probes.
  poseEyeY() {
    return lerp(PLAYER.eye, PLAYER.crouchEye, this.crouchT) * (this.shrinkEye || 1) - this.leanState.drop;
  }
  // Keep near-plane clearance even while descending a tread or crouching into a doorway.
  _clearEye(x, y, z) {
    const head = this.body.y + this.body.h, clear = GROUND.eyeClear;
    return y + clear > head && !this.game.physics.boxFree(x, head, z, clear, y + clear - head)
      ? head - clear : y;
  }
  // The shot starts at the same smoothed eye height as a fully aimed sight.
  eyePos(out) {
    const b = this.body, x = b.x + this.leanX, z = b.z + this.leanZ;
    return out.set(x, this._clearEye(x, b.y + this.eyeY() + this.stepLag, z), z);
  }
  aimDir(out) {
    if (this.hipY || this.hipP) return this._hipAimDir(out);
    const p = clamp(this.pitch + this.kickPitch + this.swayP, -1.55, 1.55), y = this.yaw + this.kickYaw + this.swayY;
    const cp = Math.cos(p);
    return out.set(-Math.sin(y) * cp, Math.sin(p), -Math.cos(y) * cp);
  }
  // realistic hip fire: the weapon's own motion is added to the view (src/aim_sway.js)
  _hipAimDir(out) {
    const p = clamp(this.pitch + this.kickPitch + this.swayP + this.hipP, -1.55, 1.55), y = this.yaw + this.kickYaw + this.swayY + this.hipY;
    const cp = Math.cos(p);
    return out.set(-Math.sin(y) * cp, Math.sin(p), -Math.cos(y) * cp);
  }
  // The hit volumes' crouch: the old crouchT clock, or in a preset with eye-tied hit boxes the eye's own eased
  // fraction (src/crouch_view.js), so the head is where the camera is
  hitCrouch() { return rulesOf(this.game).eyeHitbox ? this.eyeCrouch : this.crouchT; }
  // the top of the hit box: the collider's height, or the eased height between standing and crouched
  hitH() {
    if (!rulesOf(this.game).eyeHitbox) return this.body.h;
    return lerp(PLAYER.height, PLAYER.crouchHeight, this.eyeCrouch) * (this.shrinkBody > 0 ? this.shrinkBody : 1);
  }
  chest(out) {
    out.set(this.body.x + this.leanX * 0.5, posedBase(this) + lerp(1.25, 0.8, this.hitCrouch()), this.body.z + this.leanZ * 0.5);
    return this.vaulter.active ? traversalOffset(this, out, MOVE.chestFoldShare) : out;
  }
  head(out) {
    const eye = rulesOf(this.game).eyeHitbox ? this.eyeY() : this.poseEyeY();
    out.set(this.body.x + this.leanX, posedBase(this) + eye + 0.05, this.body.z + this.leanZ);
    return this.vaulter.active ? traversalOffset(this, out, 1) : out;
  }
  // hit zone for a world-space hit height on this player's body (crouch lowers the head)
  hitZone(y) {
    const top = this.hitH(), h = y - posedBase(this);
    return h > top - 0.3 ? 'head' : h < top * 0.45 ? 'limb' : 'body';
  }
  raycast(ox, oy, oz, dx, dy, dz, maxT, out) {
    return playerRaycast(this, ox, oy, oz, dx, dy, dz, maxT, out);
  }

  // short visual punch that settles by itself (also used for flinch)
  addRecoil(pitchDeg, yawDeg) {
    this.kickPitch += pitchDeg * DEG;
    this.kickYaw += yawDeg * DEG;
  }
  // moves the real aim: weapon recoil climbs the view and only part of it comes back (see recoil.js)
  addViewRecoil(pitchDeg, yawDeg) {
    this.pitch = clamp(this.pitch + pitchDeg * DEG, -1.5, 1.5);
    this.yaw += yawDeg * DEG;
  }

  update(dt, input, settings) {
    const b = this.body, phys = this.game.physics;
    if (!this.alive) {
      if (input.aimToggle && input.adsOn && !input.touch && input.clearAdsToggle) input.clearAdsToggle();
      if (this.game.specials) this.game.specials.prePlayer(this, input, dt, settings);
      if (this.sliding) this.slider.end('dead');
      this.vaulter.update(input, dt); // a move stops where it stands when its player dies
      this.vaultPhase = 0; this.moveRoll = 0; this.moveLow = 0;
      if (input.setFireLock) input.setFireLock(false); // the hands are free again (also after the respawn)
      this.deadT += dt;
      b.vx *= Math.max(0, 1 - 6 * dt); b.vz *= Math.max(0, 1 - 6 * dt);
      const oldX = b.x, oldZ = b.z;
      if (isNaturalMove(this.game)) phys.moveNatural(b, dt, 0, REAL_MOVE.gravity, 0);
      else { b.vy -= PLAYER.gravity * dt; phys.move(b, dt, 0); }
      this._updateMovePresentation(dt, 0, Math.hypot(b.x - oldX, b.z - oldZ), false);
      this._updatePresentation(dt, false);
      return;
    }
    if (this.game.specials) this.game.specials.prePlayer(this, input, dt, settings);
    // look (the drone camera owns the look while the body is parked)
    // lookFree: frozen in place but free to look around (the team start countdown, src/team_countdown.js)
    if ((!this.frozen || this.lookFree) && !this.pilotLocked) {
      const zoom = sensitivityScale(this.fov, settings.fov, settings.adsSens);
      const assist = computeGentleAimSlow(this.game, this, settings);
      const s = settings.sens * 0.0021 * zoom * this.turnMul * assist;
      const x = input.mdx * s, y = input.mdy * s * (settings.invertY ? -1 : 1);
      const raise = H.raise[this.game.arsenal?.current];
      const nextX = turnRemainder(this.turnX, x, raise, dt);
      const nextY = turnRemainder(this.turnY, y, raise, dt);
      this.yaw -= x + this.turnX - nextX;
      this.pitch -= y + this.turnY - nextY;
      this.turnX = nextX; this.turnY = nextY;
      this.pitch = clamp(this.pitch, -1.5, 1.5);
    } else this.turnX = this.turnY = 0;
    let f = 0, s = 0;
    if (!this.frozen && !this.pilotLocked && !(this.stunT > 0)) {
      f = movementAxis(input, input.moveY, 'KeyW', 'ArrowUp', 'KeyS', 'ArrowDown');
      s = movementAxis(input, input.moveX, 'KeyD', 'ArrowRight', 'KeyA', 'ArrowLeft');
    }
    const len = Math.hypot(f, s);
    if (len > 0) { f /= len; s /= len; }
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    const wx = -sy * f + cy * s, wz = -cy * f - sy * s;

    // slide (crouch pressed while sprinting) keeps the crouch collider; then crouch
    const natural = isNaturalMove(this.game);
    this.slider.pre(input, wx, wz, len, dt);
    const parked = !!this.pilotLocked;
    const sc = this.shrinkBody > 0 ? this.shrinkBody : 1;
    const wantCrouch = parked || (!this.frozen && input.down('KeyC'));
    if (wantCrouch || this.sliding) this.crouching = true;
    else if (this.crouching && phys.boxFree(b.x, b.y, b.z, PLAYER.radius * sc, PLAYER.height * sc)) this.crouching = false;
    b.r = PLAYER.radius * sc;
    b.h = (this.crouching ? PLAYER.crouchHeight : PLAYER.height) * sc;
    if (natural) {
      const targetC = this.crouching ? 1 : 0;
      let crouchDur = targetC ? REAL_MOVE.crouchDownTime : REAL_MOVE.crouchUpTime;
      let urgentDur = 0;
      if (targetC === 1 && !this.sliding && this.eyeCrouch < 1) {
        const clr = overheadClearanceTime(phys, b, this.eyeY(), crouchDur, this._clearOut);
        if (clr.reqCrouch > this.eyeCrouch && Number.isFinite(clr.tEnter)) {
          const sp = Math.hypot(b.vx, b.vz);
          const tEst = sp > REAL_MOVE.crouch ? clr.tEnter * (sp / ((sp + REAL_MOVE.crouch) * 0.5)) : clr.tEnter;
          const projected = this.crouchEase.to === 1
            ? crouchEaseAt(this.crouchEase, this.crouchEase.t + tEst, PLAYER.crouchSkew, this._clearEaseOut).y
            : this.eyeCrouch;
          if (projected < clr.reqCrouch) {
            const remRatio = (clr.reqCrouch - this.eyeCrouch) / Math.max(1e-4, 1 - this.eyeCrouch);
            const sReq = Math.max(0.35, Math.min(1, remRatio * 0.7));
            urgentDur = Math.max(dt, tEst / sReq);
          }
        }
      }
      this.eyeCrouch = crouchEaseStep(this.crouchEase, targetC, dt, crouchDur, urgentDur);
      this.crouchT = this.eyeCrouch;
    } else {
      this.crouchT = damp(this.crouchT, this.crouching ? 1 : 0, 14, dt);
      this.eyeCrouch = crouchEaseStep(this.crouchEase, this.crouching ? 1 : 0, dt);
    }

    // lean (Q / E): blocked by walls, cancels sprint (sprint still needs leanWant === 0, as before)
    const manualLean = (input.down('KeyE') ? 1 : 0) - (input.down('KeyQ') ? 1 : 0);
    const canLean = !this.frozen && !parked && !(this.stunT > 0) && !this.vaulter.active;
    const auto = canLean && settings.autoLean && input.btn?.[2] && this.ads > MOVE.cornerAds && !this.sliding && b.onGround;
    if (natural) {
      if (!auto) {
        this.cornerSide = autoLeanStep(this._autoLean, false, 0, dt);
        this.cornerT = 0;
      } else {
        if ((this._autoLean.probeT -= dt) <= 0) {
          this._autoLean.lastDet = this._corner(sy, cy);
          this._autoLean.probeT = REAL_MOVE.cornerProbeEvery;
        }
        this.cornerSide = autoLeanStep(this._autoLean, true, this._autoLean.lastDet || 0, dt);
      }
    } else {
      if (!auto) { this.cornerSide = 0; this.cornerT = 0; }
      else if ((this.cornerT -= dt) <= 0) {
        this.cornerSide = this._corner(sy, cy);
        this.cornerT = MOVE.cornerEvery;
      }
    }
    const leanWant = canLean ? manualLean || this.cornerSide : 0;

    // sprint (needs stamina) and stamina / breath
    if (this.sprintBlock > 0) this.sprintBlock -= dt;
    const st = this.stamina;
    const touchMag = natural ? readTouchMag(input) : null;
    const sprintChord = !this.frozen && (touchMag !== null ? touchMag >= REAL_MOVE.touchSprintEnter : input.down('ShiftLeft')) && f > 0.5;
    if (sprintChord && !this._sprintChord && input.aimToggle && input.adsOn && !input.touch
      && !this.crouching && !input.btn?.[0] && !input.btnPressed?.[0]
      && this.sprintBlock <= 0 && b.onGround && leanWant === 0 && !this.vaulter.active
      && st.canSprint() && input.clearAdsToggle) {
      input.clearAdsToggle();
    }
    this._sprintChord = sprintChord;
    let sprintFrac = 0;
    if (touchMag !== null) {
      const canTouchSprint = !this.frozen && !this.crouching && !input.btn?.[2] && !input.btn?.[0] && !input.btnPressed?.[0] && this.ads < 0.3 && this.sprintBlock <= 0 && b.onGround && leanWant === 0 && !this.vaulter.active && st.canSprint();
      touchSprintStep(this._touchSprint, touchMag, f, canTouchSprint, REAL_MOVE);
      this.sprinting = this._touchSprint.engaged;
      sprintFrac = this._touchSprint.frac;
    } else {
      if (natural) { this._touchSprint.engaged = false; this._touchSprint.frac = 0; }
      this.sprinting = !this.frozen && input.down('ShiftLeft') && f > 0.5 && !this.crouching && !input.btn?.[2] && !input.btn?.[0] && !input.btnPressed?.[0] && this.ads < 0.3 && this.sprintBlock <= 0 && b.onGround && leanWant === 0 && !this.vaulter.active && st.canSprint();
      sprintFrac = this.sprinting ? 1 : 0;
    }
    this.sprintFov = damp(this.sprintFov, this.sprinting ? 1 : 0, 9, dt);
    // the view model reads sprintT for its lowered pose, so a vault / mantle borrows it (src/player_vault.js)
    this.sprintT = Math.max(this.sprintFov, this.moveLow);
    const shift = input.keys.has('ShiftLeft') || input.keys.has('ShiftRight') || input.touchHeld?.breath;
    const holdBreath = !this.frozen && shift && input.btn?.[2] && this.ads > 0.8 && this.scoped;
    const stance = this.crouching ? 'crouch' : 'stand';
    if (touchMag !== null) {
      const draining = sprintFrac > 0 && this.speed > 1;
      if (draining) st._spend(STAMINA.sprintDrain * dt * sprintFrac);
      st.update(dt, false, holdBreath, stance, this.speed, input.touch);
      if (draining) st.rest = 0;
    } else {
      st.update(dt, this.sprinting && this.speed > 1, holdBreath, stance, this.speed, input.touch);
    }
    this._lean(leanWant, dt);

    // the rope stores a velocity delta; a vault that starts this frame wins (src/specials_play.js)
    if (this.game.specials) this.game.specials.pull(this, input, dt);
    const V = this.vaulter.update(input, dt);
    this.vaultPhase = V.active ? V.phase : 0;
    if (V.active && this.lean) {
      this.leanState = createLean();
      this.lean = this.leanX = this.leanZ = 0;
      this.spreadMul = 1;
    }
    if (input.setFireLock) input.setFireLock(V.active || V.locks.fire); // no firing or aiming while the hands are busy
    if (this.game.specials) this.game.specials.afterVault(this);

    if (this.landSlow > 0) this.landSlow -= dt;
    this.landSettle = Math.max(0, this.landSettle - dt);
    this.passStress = Math.max(0, this.passStress - dt / H.passRecovery);
    this.hurtSlow = Math.max(0, this.hurtSlow - dt);
    this.concussion = Math.max(0, this.concussion - dt);
    let max;
    if (natural) {
      const base = len > 0 ? directionalBaseSpeed(f, s, REAL_MOVE) : 0;
      const runTarget = touchMag !== null ? base + (REAL_MOVE.sprint - base) * sprintFrac : (this.sprinting ? REAL_MOVE.sprint : base);
      max = this.crouching ? REAL_MOVE.crouch : this.ads > 0.5 ? REAL_MOVE.ads : runTarget;
      const mag = touchMag !== null && (len === 0 || touchMag > 0) ? touchMag : Math.min(1, len);
      max *= mag;
    } else {
      max = this.crouching ? PLAYER.crouch : this.ads > 0.5 ? PLAYER.ads : this.sprinting ? PLAYER.sprint : PLAYER.walk;
      max *= Math.min(1, len);
    }
    const wade = b.onGround && !V.active
      ? wadeQuery(this.game.fx?.water, this.game.mapKey, this.game.weather?.grid, b.x, b.y, b.z, _wade)
      : (_wade.kind = 'none', _wade.mul = 1, _wade);
    this.wadeKind = wade.kind;
    if (b.onGround && !this.sliding) max *= b.stair
      ? stairPace(b, wx, wz, this.sprinting, max)
      : groundSpeed(b, wx, wz);
    if (wade.mul < 1) max *= wade.mul;
    if (this.hurtSlow > 0) max *= C.limp;
    if (this.landSlow > 0) max *= natural ? this.landSlowMul : PLAYER.landSlowMul;
    max *= this.moveMul * this.leanState.speedMul * (this.shrinkSpeed || 1);
    max *= adsMoveMul(this.zoom, this.ads); // a magnified sight is heavy to carry once it is up
    if (V.active || this.sliding || b.onGround) {
      this._airSteer.x = 0; this._airSteer.z = 0;
    }
    if (V.active) { /* the move places the body on its path */ }
    else if (this.sliding) this.slider.move(dt);
    else if (b.onGround) {
      if (natural) groundMoveNatural(b, len > 0 ? wx * max : 0, len > 0 ? wz * max : 0, dt);
      else this._groundMove(len > 0 ? wx * max : 0, len > 0 ? wz * max : 0, len > 0 ? PLAYER.accel : PLAYER.friction, dt);
    }
    else if (natural) airAccelNatural(b, this._airSteer, wx, wz, dt, REAL_MOVE, Math.min(max, REAL_MOVE.airWishCap));
    else this._accel(wx, wz, Math.min(max, PLAYER.walk), PLAYER.airAccel, dt);

    const oldX = b.x, oldZ = b.z;
    if (!V.active) { warnFall(this); this._jumpAndLand(input, dt); }
    const moveDist = Math.hypot(b.x - oldX, b.z - oldZ);
    if (b.onGround && !V.active) stepWadeWake(this, moveDist, b.vx, b.vz, wade, this.game.fx);
    this._steps(dt, moveDist);
    this._sway(dt);
    if (V.active) eyeStep(this.groundView, b.y, b.y, dt, true, true); // the traversal path moves the body itself
    this.stepLag = this.groundView.y - b.y;
    landDipStep(this, dt);
    this.kickPitch = damp(this.kickPitch, 0, 9, dt);
    this.kickYaw = damp(this.kickYaw, 0, 9, dt);
    this.shake = damp(this.shake, 0, 5.5, dt);
    this.roll = damp(this.roll, -s * 0.014 * Math.min(1, this.speed / PLAYER.walk), 8, dt);
    this.shakeT += dt;
    this.slider.update(dt);
    this._updateMovePresentation(dt, V.active ? 0 : (len > 0 ? max : 0), moveDist, true);
    this._updatePresentation(dt, true);
  }

  _updateMovePresentation(dt, wantSpeed, dist, alive) {
    const f = this._movePresFlags;
    f.sliding = alive && this.sliding;
    f.vaulting = alive && this.vaulter.active;
    f.crouching = alive && this.crouching;
    f.sprinting = alive && this.sprinting;
    updateMovePresentation(this.movePresentation, this.body, this.yaw, dt, wantSpeed, dist, f);
  }

  _updatePresentation(dt, alive) {
    const p = this._presIn;
    p.alive = alive;
    p.staminaFrac = this.stamina.frac;
    p.sprinting = this.sprinting;
    p.passStress = this.passStress;
    p.landDip = this.landDip;
    p.landDipGoal = this.landDipGoal || 0;
    p.holding = this.stamina.holding;
    p.exhale = this.stamina.exhale;
    stepPresentation(this.presentation, p, dt);
    this.exertion = this.presentation.exertion;
  }

  // jump (buffered, with coyote time; costs stamina), gravity, collision, landing
  _jumpAndLand(input, dt) {
    const b = this.body, g = this.game, natural = isNaturalMove(g);
    if (g.specials) g.specials.applyRope(this);
    if (!this.frozen && this.stunT <= 0 && input.hit('Space')) this.jumpBuf = 0.13;
    if (natural) {
      if (this.jumpBuf > 0 && this.coyote > 0 && (!this.crouching || (this.sliding && this.slider.jump()))) {
        b.vy = REAL_MOVE.jumpVel * (this.shrinkJump || 1) * (this.stamina.jump() ? 1 : PLAYER.exhaustedJump);
        b.onGround = false;
        this.jumpBuf = 0; this.coyote = 0;
        g.audio.jump();
      }
      if (this.jumpBuf > 0) this.jumpBuf -= dt;
      if (this.coyote > 0) this.coyote -= dt;
      const following = b.onGround && b.vy <= 0 && !this.sliding;
      g.physics.moveNatural(b, dt, PLAYER.stepHeight, REAL_MOVE.gravity, REAL_MOVE.airStepHeight, following ? this.groundView : null);
      if (!following) {
        const gv = this.groundView, air = !b.onGround || b.landSpeed > 0;
        if (air) { gv.stair = null; gv.lastSupport = null; }
        const smooth = !air && surfaceSmooth(gv, b);
        eyeStep(gv, b.y, b.y, dt, smooth, air, gv.slack);
      }
      this.slider.post(dt);
      if (b.onGround) this.coyote = 0.1;
      if (b.landSpeed > 0) {
        this.landSettle = landingSettle(b.landSpeed);
        this.landDipGoal = Math.max(this.landDipGoal || 0, Math.min(0.14, b.landSpeed * 0.012));
        g.audio.land(b.landSpeed);
        gaitLand(this.gait, b.landSpeed);
        g.noise(b.x, b.y, b.z, NOISE.land, g.myId);
        if (b.landSpeed > REAL_MOVE.landPenaltyMin) {
          const pen = landingPenaltyNatural(b.landSpeed, REAL_MOVE, this._landPen);
          this.landSlow = pen.duration;
          this.landSlowMul = pen.moveMul;
          b.vx *= pen.velKeep; b.vz *= pen.velKeep;
        }
        landPlayer(this);
      }
      if (b.y < -30) { b.y = 5; b.vy = 0; }
      return;
    }
    if (this.jumpBuf > 0) this.jumpBuf -= dt;
    if (this.coyote > 0) this.coyote -= dt;
    if (this.jumpBuf > 0 && this.coyote > 0 && (!this.crouching || (this.sliding && this.slider.jump()))) {
      b.vy = PLAYER.jumpVel * (this.shrinkJump || 1) * (this.stamina.jump() ? 1 : PLAYER.exhaustedJump);
      b.onGround = false;
      this.jumpBuf = 0; this.coyote = 0;
      g.audio.jump();
    }
    b.vy -= PLAYER.gravity * dt;
    const following = b.onGround && b.vy <= 0 && !this.sliding;
    g.physics.move(b, dt, PLAYER.stepHeight, following ? this.groundView : null);
    if (!following) {
      // in the air the eye rides with the body; a slide follows its own support (eye_follow.js)
      const gv = this.groundView, air = !b.onGround || b.landSpeed > 0; // the landing frame still moved with the body
      if (air) { gv.stair = null; gv.lastSupport = null; }
      const smooth = !air && surfaceSmooth(gv, b);
      eyeStep(gv, b.y, b.y, dt, smooth, air, gv.slack);
    }
    this.slider.post(dt);
    if (b.onGround) this.coyote = 0.1;
    if (b.landSpeed > 0) {
      this.landSettle = landingSettle(b.landSpeed);
      this.landDipGoal = Math.max(this.landDipGoal || 0, Math.min(0.14, b.landSpeed * 0.012));
      g.audio.land(b.landSpeed);
      gaitLand(this.gait, b.landSpeed);
      g.noise(b.x, b.y, b.z, NOISE.land, g.myId);
      if (b.landSpeed > PLAYER.landSlowFrom) {
        // a hard landing costs momentum and a moment of slow movement
        this.landSlow = Math.min(PLAYER.landSlowMax, 0.2 + (b.landSpeed - PLAYER.landSlowFrom) * 0.08);
        b.vx *= 0.5; b.vz *= 0.5;
      }
      landPlayer(this);
    }
    if (b.y < -30) { b.y = 5; b.vy = 0; }
  }

  // head bob and footsteps on one stride (src/step_cadence.js): a footfall per stride of ground actually
  // covered, the view dipping with it (crouch-walking is silent to the AI)
  _steps(dt, distance) {
    const b = this.body;
    this.speed = Math.hypot(b.vx, b.vz);
    const flight = onFlight(b.stair, b.x, b.z) ? b.stair : null;
    const moving = b.onGround && this.speed > (flight ? 0.03 : 0.6) && !this.sliding; // a slide makes its own sound
    const blend = stairBlend(b.stair, b.x, b.z);
    const flatBob = Math.min(1.25, this.speed / PLAYER.walk);
    const gait = this.gait;
    gait.bobLevel = damp(gait.bobLevel, moving ? lerp(flatBob, Math.min(STAIR.bob, flatBob), blend) : 0, 8, dt);
    const ordinary = strideFor(this.speed);
    const stride = stairStride(b.stair, b.vx, b.vz, this.speed, isNaturalMove(this.game) ? ordinary * directionScale(b.vx, b.vz, this.yaw) : ordinary, blend);
    // A shorter stride raises the bob frequency. Scale the displacement by
    // inverse frequency squared to keep the eye and weapon acceleration steady.
    this.bobAmt = moving ? gait.bobLevel * Math.min(1, stride / ordinary) ** 2 : damp(this.bobAmt, 0, 8, dt);
    const yaw = this.yaw;
    const prev = this._yawPrev;
    this._yawPrev = yaw;
    const dyaw = prev == null ? 0 : Math.abs(Math.atan2(Math.sin(yaw - prev), Math.cos(yaw - prev)));
    if (!moving) {
      if (this._stepMoving) {
        this._stepMoving = false;
        this.game.audio.step(false, 0, 0, null, this.gait.foot, { scuff: true });
      } else if (dt > 0 && dyaw / dt > STEP_GAIT.turnRate && b.onGround && (this._turnAt || 0) <= 0) {
        this.game.audio.step(false, 0, 0, null, this.gait.foot, { turn: true });
        this._turnAt = STEP_GAIT.turnGap;
      }
      if (this._turnAt > 0) this._turnAt -= dt;
      gaitRest(this.gait, dt);
      return;
    }
    this._stepMoving = true;
    const fromRest = this.gait.rest >= STRIDE.rest;
    const strike = gaitMove(this.gait, distance, this.speed, stride);
    this.bobPhase = gaitBob(this.gait);
    if (!strike) return;
    this.game.audio.step(this.sprinting, 0, 0, null, this.gait.foot, { fromRest, vx: b.vx, vz: b.vz, yaw });
    if ((this.shrinkPitch || 1) > 1.05 && this.game.audio.tone) {
      const pitch = this.shrinkPitch;
      this.game.audio.tone({ f0: 880 * pitch, f1: 1400 * pitch, dur: 0.06, gain: 0.08, type: 'sine' });
    }
    if (!this.crouching) this.game.noise(b.x, b.y, b.z, this.sprinting ? NOISE.sprintStep : NOISE.walkStep, this.game.myId);
  }

  // ground movement: velocity moves toward the wanted velocity at a limited rate (gives weight)
  _groundMove(tx, tz, rate, dt) {
    const b = this.body;
    const dx = tx - b.vx, dz = tz - b.vz, d = Math.hypot(dx, dz), step = rate * dt;
    if (d <= step) { b.vx = tx; b.vz = tz; return; }
    b.vx += (dx / d) * step; b.vz += (dz / d) * step;
  }

  _accel(wx, wz, max, acc, dt) {
    const b = this.body;
    const cur = b.vx * wx + b.vz * wz;
    const add = max - cur;
    if (add <= 0) return;
    const a = Math.min(acc * dt, add);
    b.vx += wx * a; b.vz += wz * a;
  }

  // lean toward want (-1 left .. 1 right) on the leanStep reducer: eased, dropped while sprinting,
  // sliding or airborne, and clamped to the free space beside the head so the camera stays out of walls
  _lean(want, dt) {
    const c = LEAN_MOVE, idle = want === 0 && this.leanState.amount === 0;
    const li = this._leanIn;
    li.want = want;
    li.yaw = this.yaw;
    li.freeL = idle ? c.openFree : this._headRoom(-1);
    li.freeR = idle ? c.openFree : this._headRoom(1);
    li.sprinting = this.sprinting;
    li.sliding = this.sliding;
    li.airborne = !this.body.onGround;
    leanStepInto(this.leanState, li, dt, this.leanState);
    const L = this.leanState;
    this.lean = L.amount; this.leanX = L.headX; this.leanZ = L.headZ;
    this.spreadMul = L.spreadMul;
  }

  // Facing the end of cover: the centre ray is blocked, exactly one offset ray sees out.
  // Alongside cover: the short side probe sees the wall; lean toward the clear side.
  _corner(sy, cy) {
    const b = this.body, phys = this.game.physics, y = b.y + this.poseEyeY();
    const dist = LEAN_MOVE.dist, reach = MOVE.cornerReach;
    const left = this._headRoom(-1), right = this._headRoom(1);
    if ((left < dist) !== (right < dist)) {
      const open = left < right ? 1 : -1;
      // Only the end of a side wall is a corner. A long parallel wall stays neutral.
      if (phys.boxFree(b.x - sy * reach - cy * dist * open, y - MOVE.probeDrop,
        b.z - cy * reach + sy * dist * open, LEAN.probeR, MOVE.probeH)) return open;
    }
    if (!phys.raycast(b.x, y, b.z, -sy, 0, -cy, reach)) return 0;
    const dx = cy * dist, dz = -sy * dist;
    const clearL = !phys.raycast(b.x - dx, y, b.z - dz, -sy, 0, -cy, reach);
    const clearR = !phys.raycast(b.x + dx, y, b.z + dz, -sy, 0, -cy, reach);
    return Number(clearR) - Number(clearL);
  }

  // metres the head can travel to one side before its box touches a wall (LEAN_MOVE.openFree when nothing
  // is in the way): one box test in the open, a short bisection against a wall
  _headRoom(sign) {
    const b = this.body, phys = this.game.physics, c = LEAN_MOVE;
    const y = b.y + lerp(PLAYER.eye, PLAYER.crouchEye, this.crouchT) - MOVE.probeDrop;
    const ux = Math.cos(this.yaw) * sign, uz = -Math.sin(this.yaw) * sign;
    const free = (k) => phys.boxFree(b.x + ux * k, y, b.z + uz * k, LEAN.probeR, MOVE.probeH);
    if (free(c.dist)) return c.openFree;
    let lo = 0, hi = c.dist;
    for (let i = 0; i < MOVE.probeSteps; i++) { const m = (lo + hi) / 2; if (free(m)) lo = m; else hi = m; }
    return lo;
  }

  // aim sway while aimed: grows with low stamina and after sprinting, steadied by holding breath
  _sway(dt) {
    const A = rulesOf(this.game).aim;
    if (A) { this._realSway(A, dt); return; }
    const sway = this.stamina.sway;
    const gain = this.ads * (this.scoped ? 1 : H.ironSway) * (1 + this.passStress * H.passSway) / 1000;
    this.swayY = sway.xMrad * gain;
    this.swayP = sway.yMrad * gain;
    this.hipY = 0;
    this.hipP = 0;
  }

  // realistic (src/aim_sway.js): aimed, the sight and the camera carry the motion; from the hip only the weapon
  // does (hipY / hipP: the view model and the shot, never the camera)
  _realSway(A, dt) {
    const s = this.realSway || (this.realSway = createRealSway());
    const o = this._realIn || (this._realIn = {});
    o.ads = this.ads; o.scoped = this.scoped; o.crouched = this.crouching; o.speed = this.speed;
    o.airborne = !this.body.onGround && !this.sliding; o.stamina = this.stamina.frac; o.holding = this.stamina.holding;
    realSwayStep(A, s, o, dt);
    const k = this.ads;
    this.swayY = s.x * k / 1000; this.swayP = s.y * k / 1000;
    this.hipY = s.x * (1 - k) / 1000; this.hipP = s.y * (1 - k) / 1000;
  }

  applyCamera(camera, settings, time) {
    const b = this.body;
    let eye = this.eyeY();
    let roll = this.roll + this.leanState.roll + this.moveRoll + this.slide * SLIDE.roll * this.slider.side, pitch = this.pitch + this.kickPitch + this.swayP, yaw = this.yaw + this.kickYaw + this.swayY;
    const real = isRealistic(this.game);
    const motionOk = !isReducedMotion(settings);
    const ex = this.presentation.exertion;
    const bobScale = real && motionOk ? 1 + 0.1 * ex : 1;
    let bobY = (1 - this.ads) * Math.sin(this.bobPhase * 2) * 0.03 * this.bobAmt * bobScale;
    let bobX = (1 - this.ads) * Math.cos(this.bobPhase) * 0.022 * this.bobAmt * bobScale;
    const breathCamY = real && this.alive && motionOk
      ? clamp((1 - this.ads) * this.presentation.breath * lerp(FP_BREATH.camMin, FP_BREATH.camMax, ex), -FP_BREATH.camMax, FP_BREATH.camMax)
      : 0;
    let px = b.x + this.leanX, py = b.y + eye + this.stepLag - this.landDip * (1 - this.ads) + bobY + breathCamY, pz = b.z + this.leanZ;
    if (!this.alive) {
      const t = Math.min(1, this.deadT / 0.55);
      const e = t * t * (3 - 2 * t);
      py = b.y + lerp(eye, 0.28, e);
      roll = lerp(roll, 1.15, e);
      pitch = lerp(pitch, 0.25, e);
      bobX = 0;
    }
    const sh = this.shake * (1 - this.ads) * motionShakeMul(settings);
    if (sh > 0.001) {
      pitch += Math.sin(this.shakeT * 61) * 0.012 * sh + Math.sin(this.shakeT * 37) * 0.008 * sh;
      yaw += Math.sin(this.shakeT * 53 + 1.3) * 0.012 * sh;
      roll += Math.sin(this.shakeT * 43 + 2.1) * 0.01 * sh;
    }
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    px += cy * bobX; pz += -sy * bobX;
    py = this._clearEye(px, py, pz);
    camera.position.set(px, py, pz);
    camera.rotation.set(pitch, yaw, roll, 'YXZ');
    const target = fovForMagnification(1 + (this.zoom - 1) * this.ads, settings.fov) + this.sprintFov * 4 + this.slide * SLIDE.fovKick;
    this.fov = target;
    if (Math.abs(camera.fov - this.fov) > 0.01) { camera.fov = this.fov; camera.updateProjectionMatrix(); }
  }

  // lean amount and vault phase packed into one small integer for the network (src/move_net.js). The state
  // messages of src/net_states.js carry it as the optional field mv.
  moveCode() { return encodeMove(this.lean, this.vaultPhase, this.vaulter.active ? this.vaulter.state.kind : ''); }

  // side: -1 the round passed on the left .. 1 on the right (the gun and head flinch away; the aim does not)
  nearMiss(closeness, side = 0) {
    const ars = this.game.arsenal;
    ars?.feel?.flinch?.(side, closeness * FEEL_FLINCH.miss, ars.ads);
    this.addRecoil(C.passPunch * closeness, 0);
    this.passStress = Math.min(1, this.passStress + H.passStep * closeness);
  }

  // soft: a small repeated hit (flame tick) that should not flinch the view much
  damage(amount, fromX, fromZ, silent, soft, zone = 'body', leg = false) {
    if (!this.alive || this.game.state !== 'live' || teamHeld(this.game)) return; // practice or the start countdown
    if (this.coopTaken) amount *= this.coopTaken; // Co-op Survival: softer waves on the easier levels (mode_coop.js)
    if (this.game.mode === 'duel') amount *= underdogOf(this.game).me; // a duel's underdog shield (src/duel_underdog.js)
    this.hp -= amount;
    this.lastHurt = this.game.time;
    this.shake = Math.min(2.5, this.shake + (soft ? 0.06 : 0.5) + amount * 0.02);
    const dx = fromX - this.body.x, dz = fromZ - this.body.z;
    const dist = Math.hypot(dx, dz);
    const side = dist > 0 ? (dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw)) / dist : 0;
    const kick = hitResponse(this, amount, zone, leg, soft);
    this.addRecoil(H.hurtPitch * kick, side * H.hurtSide * kick);
    const ars = this.game.arsenal;
    ars?.feel?.flinch?.(side, Math.min(FEEL_FLINCH.max, amount / FEEL_FLINCH.full) * (soft ? FEEL_FLINCH.soft : 1), ars.ads);
    if (!silent) this.game.audio.hurt();
    this.game.onPlayerHurt(amount, fromX, fromZ);
    if (this.hp > 0) return;
    const g = this.game;
    this.hp = 0; this.alive = false; this.deadT = 0;
    g.deathReport = captureDeath(g, fromX, fromZ); // the death card's "who and from where" (src/hud_death.js)
    g.onPlayerDeath();
    // a combatant this client owns died: the mode decides (team play: tell everyone, respawn later)
    const c = g.roster && g.roster.local;
    if (c && g.onOwnedDeath) g.onOwnedDeath(c, g.lastHurtInfo || { by: 0, weapon: 'gun', head: false, lethal: false });
  }
};
