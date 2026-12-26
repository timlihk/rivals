// AI aiming and shooting: a damped-spring view that lags and overshoots, aim error that grows with
// target speed / own movement / incoming fire, lead for travelling bullets, range-sized bursts with
// recoil climb, and real bullets through game.ballistics. Never fires at what it cannot see, except the
// hardest level's short suppressive bursts through thin cover. It aims at its focus (bot.foe) and never
// fires through a teammate or an explosive at one (bot_team.js laneClear).
import { STAIR } from './config_move.js';
import { onFlight } from './stair_motion.js';
import { length2, length3 } from './bot_math.js';
import { watchDrone, hookLook, hookReady } from './bot_specials.js';
import { huntAim, huntFire, huntEngaged } from './bot_dronehunt.js';
import * as THREE from 'three';
import { AI as A, BALLISTICS, NOISE, PLAYER, angleDiff, clamp, gauss, rand } from './config.js';
import { leadPoint, springAxis, aimSigma, burstSize, burstPause, fireTolerance, recoilFatigue, semiCadence, aimPunch } from './bot_aim_math.js';
import { BOT_HOOKS, BOT_TUNING, canPenetrateCover } from './bot_hooks.js';
import { reload } from './bot_arms.js';
import { botCanFire, botSpecialShot, updateBotSpin } from './bot_special.js';
import { botFire, sendsFor } from './net_bot.js';
import { roundAimPoint } from './config_ballistics.js';
import { laneClear } from './bot_team.js';
import { isMarksman } from './bot_post.js';
import { RecoilState } from './recoil.js';
import { HANDLING as H } from './config_handling.js';
import { WEAPON_OPTICS } from './aim_controls.js';
import { adsTimeMul, getSight } from './aim_optics.js';
import { LEAN_MOVE } from './move_lean.js';
import { raiseRemaining, landingSettle, recoilScale, shotSpread } from './handling.js';
import { tracerRound } from './gun_rules.js';
import { rulesOf } from './rules.js';
import { botDmgMul, botRealSway } from './bot_rules.js';

const DEG = Math.PI / 180;
const _e = new THREE.Vector3(), _c = new THREE.Vector3(), _h = new THREE.Vector3(), _t = new THREE.Vector3();
const _a = new THREE.Vector3(), _m = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3();
// a standing bot does not keep facing a wall this close (m) for longer than `after` s (0: off, as before 2026-12-26)
export const WALL_STARE = Object.freeze({ dist: 1.5, after: 1.2, speed: 0.3, every: 0.34, rays: 8, far: 14 });
const HOOK_SNAP_MIN = 0.002; // rad: the hook fires once the view is this close, whatever the turn budget
const _w = new THREE.Vector3(), _f = new THREE.Vector3(), _lp = { x: 0, y: 0, z: 0 }, _hit = {}, _pn = { dy: 0, dp: 0 };

export class Gunner {
  constructor(bot) {
    this.bot = bot;
    this.pattern = new RecoilState();
    this.kick = { pitch: 0, yaw: 0 };
    this.spreadInput = {};
    this._look = { y: 0, p: 0 };
    this.reloadCue = cue => bot.game.audio[cue](bot);
    this.pump = () => bot.game.audio.pump(bot);
    this.bolt = () => bot.game.audio.bolt(bot);
    this.round = { origin: _e, dir: _d, def: null, owner: 0, muzzle: _m, dmgMul: 1, tracer: true };
    this.effect = { id: 0, weapon: '', muzzle: _m, dir: _a, vx: 0, vz: 0 };
    this.ys = { a: 0, v: 0 }; this.ps = { a: 0, v: 0 };
    this.reset();
  }

  reset() {
    const bot = this.bot;
    this.pattern.reset(); this.readyIn = 0; this.landSettle = 0; this.lastShot = -Infinity;
    this.sightWeapon = null; this.ads = 0;
    this.ys.a = bot.yaw; this.ys.v = 0; this.ps.a = 0; this.ps.v = 0;
    this.errY = 0; this.errP = 0; this.errYT = 0; this.errPT = 0; this.errT = 0;
    this.burstLeft = 0; this.burstShot = 0; this.pauseT = 0;
    this.nextFlinch = -Infinity; this.unseenUntil = -Infinity; this.react = 9; this.settleT = 0; this.shots = 0; this.headBias = 0.1; this.blockedAt = 0;
    this.missSide = 1; this.suppT = 0; this.suppLeft = 0;
    this.onTarget = false; this.scanT = 0; this.tracking = false;
    this.losT = 0; this.headOnly = false; // torso behind cover, head showing: shoot what can be seen
    this.emptyWaitT = 0; this.lookProbeT = 0; this.openYaw = bot.yaw; this.hasOpenYaw = false; this.wallT = 0; this.wallProbeT = 0; this.wallNear = false; this.wallYaw = undefined;
  }

  // a target was noticed: start the reaction clock and the settling of the aim
  onSpot(recent) {
    const D = this.bot.diff;
    this.react = D.reaction * rand(0.85, 1.25) * (recent ? 0.6 : 1);
    if (this.bot.game.time < this.unseenUntil) this.react = Math.max(this.react, D.unseenReact ?? D.reaction);
    this.settleT = 0; this.suppLeft = 0;
    if (!recent) this.shots = 0;
    // ROOKIE (headBias 0) aims squarely at torso so recoil doesn't accidentally headshot a new player
    this.headBias = D.headBias <= 0 ? 0 : (Math.random() < D.headBias ? rand(0.75, 1) : rand(0.05, 0.25));
    this.missSide = Math.random() < 0.5 ? -1 : 1;
    this.burstLeft = 0; this.pauseT = 0;
  }

  // aim punch when hit: briefly disturbs pitch/yaw velocity like a real player flinching
  onHurt(unseen = false) {
    const D = this.bot.diff;
    const now = this.bot.game.time;
    if (now >= this.nextFlinch) {
      this.react = Math.max(this.react, D.flinchPause);
      this.settleT = 0; // reacquire the interrupted sight picture before the next burst
      this.nextFlinch = now + BOT_TUNING.flinchRecovery;
    }
    if (unseen) {
      this.react = Math.max(this.react, D.unseenReact ?? D.reaction);
      this.unseenUntil = Math.max(this.unseenUntil, now + (D.unseenPenaltyTime ?? 1.2));
    }
    aimPunch(D.punchDeg ?? BOT_TUNING.punchDeg[D.label] ?? 1.6, D.recoilCtrl, Math.random, _pn);
    this.ps.v += _pn.dp;
    this.ys.v += _pn.dy;
    this.errT = 0;
  }

  // ------------------------------------------------------------------ aim
  aim(dt) {
    const bot = this.bot, S = bot.senses, D = bot.diff, now = bot.game.time;
    if (this.react > 0) this.react -= dt;
    this.settleT += dt;
    this.tracking = false;
    let wantY = bot.yaw, wantP = 0, w = D.aimW * 0.55, zeta = 0.9;
    bot.eye(_e);
    if (!S.visible) this.blockedAt = 0;
    const hook = hookLook(bot, now, _e, this._look); // turning to a ledge to hook (src/bot_specials.js)
    if (hook) { wantY = hook.y; wantP = hook.p; w = D.aimW; zeta = 1; }
    else if (S.visible) {
      this._sightCheck(dt);
      this._targetPoint(_t);
      this._error(dt);
      wantY = Math.atan2(-(_t.x - _e.x), -(_t.z - _e.z)) + this.errY;
      wantP = Math.atan2(_t.y - _e.y, length2(_t.x - _e.x, _t.z - _e.z)) + this.errP;
      w = D.aimW; zeta = D.aimZeta; this.tracking = true;
    } else if (huntAim(bot, dt, _e, this._look)) {
      // an enemy drone (src/bot_dronehunt.js): on it with its own error, or the eyes toward its sound
      wantY = this._look.y; wantP = this._look.p; w = D.aimW; zeta = D.aimZeta;
    } else if (this._suppressing(now) || (S.spotted && S.mem.valid && S.mem.sinceSeen(now) < (BOT_HOOKS.alertRealism ? (D.holdAimTime ?? 1.8) : 1.2))) {
      // keep the gun on where the opponent went (a little ahead of it)
      const m = S.mem, k = Math.min(A.lkpLeadMax, m.sinceSeen(now)) * A.lkpLeadScale;
      _t.set(m.x + m.vx * k, m.y + 1.2, m.z + m.vz * k);
      wantY = Math.atan2(-(_t.x - _e.x), -(_t.z - _e.z));
      wantP = Math.atan2(_t.y - _e.y, length2(_t.x - _e.x, _t.z - _e.z));
      w = D.aimW * 0.8; zeta = D.aimZeta;
    } else {
      const look = this._idleLook(now, dt);
      if (look) { wantY = look.y; wantP = look.p; }
    }
    if (this.pattern.index > 0) w /= 1 + recoilFatigue(this.pattern.index - 1, D.recoilCtrl, BOT_TUNING.recoilFatigue);
    this.ys.a = bot.yaw; this.ps.a = bot.pitch;
    const turn = D.turn * DEG * (bot.turnMul || 1); // chilled by the freeze ray: slower to turn
    springAxis(this.ys, angleDiff(bot.yaw, wantY), w, zeta, turn, dt);
    springAxis(this.ps, wantP - bot.pitch, w, zeta, turn, dt);
    const y0 = bot.yaw, p0 = bot.pitch;
    bot.yaw = this.ys.a;
    bot.pitch = clamp(this.ps.a, -1.2, 1.2);
    this.wantY = wantY; this.wantP = wantP;
    // The hook's last sliver comes out of what this frame's turn has left, so the view never turns faster than
    // the level's limit (until 2026-12-26 it was a full frame's turn on top: 249 deg/s for a 200 deg/s bot, fault B9).
    if (hook) hookReady(bot, wantY, wantP, Math.max(turn * dt - Math.max(Math.abs(angleDiff(y0, bot.yaw)), Math.abs(bot.pitch - p0)), HOOK_SNAP_MIN));
  }

  // Is the torso behind cover while the head shows over it (a parapet, a wall, the lip of a terrace)?
  // A player shoots the head that is showing; without this the bot keeps aiming at a torso it cannot hit
  // and the fight never resolves. One extra sight line, a few times a second.
  _sightCheck(dt) {
    const bot = this.bot, tr = bot.senses.focus, phys = bot.game.physics;
    if (!phys || !phys.losVec) { this.headOnly = false; return; }
    if ((this.losT -= dt) > 0) return;
    this.losT = BOT_TUNING.sightCheckT;
    bot.eye(_e);
    _c.x = tr.chestX; _c.y = tr.chestY; _c.z = tr.chestZ;
    _h.x = tr.headX; _h.y = tr.headY; _h.z = tr.headZ;
    this.headOnly = !phys.losVec(_e, _c) && phys.losVec(_e, _h);
  }

  // chest-to-head point on the opponent plus lead for bullet flight time (as perceived, not exact)
  _targetPoint(out) {
    const bot = this.bot, tr = bot.senses.focus, m = tr.mem, D = bot.diff;
    if (watchDrone(bot,out)) return out;
    if (bot.current==='shrink') return out.set(tr.chestX,tr.chestY,tr.chestZ);
    out.set(tr.chestX, tr.chestY, tr.chestZ);
    // A steady opponent can be lined up higher after a clean sight picture.
    // Motion and suppression keep the point closer to the torso.
    const settled = clamp((this.settleT - D.sightTime) / A.settleTau, 0, 1);
    const steady = settled / (1 + length2(m.vx, m.vz) + bot.senses.suppression);
    const high = this.headOnly ? 1 : this.headBias + (1 - this.headBias) * D.steadyBias * steady;
    out.lerp(_h.set(tr.headX, tr.headY, tr.headZ), high);
    if (D.headBias <= 0 && !this.headOnly) out.y -= 0.14; // ROOKIE aims center-of-mass (rare accidental headshots on beginners); a head over a wall is the only target there is
    const def = bot.weapons[bot.current].def;
    const dist = length2(out.x - _e.x, out.z - _e.z);
    leadPoint(_lp, out.x, out.y, out.z, m.vx, m.vz, dist, def, D.lead, BALLISTICS.gravity);
    return out.set(_lp.x, _lp.y, _lp.z);
  }

  // slowly wandering aim error, refreshed a few times a second
  _error(dt) {
    const bot = this.bot, S = bot.senses, D = bot.diff, m = S.mem, b = bot.body;
    this.errT -= dt;
    if (this.errT <= 0) {
      this.errT = rand(0.18, 0.38);
      const dist = Math.max(1, S.dist);
      const lat = Math.abs(m.vx * Math.cos(bot.yaw) - m.vz * Math.sin(bot.yaw));
      const def = bot.weapons[bot.current].def;
      const scoped = def.scope && this.settleT > 0.6 ? A.scopedErr : 1;
      const effDist = def.scope ? dist * 0.4 : dist;
      const ambush = bot.game.time < this.unseenUntil ? (D.unseenErrMul ?? 1.45) : 1;
      const sig = aimSigma(D, A, lat / dist, length2(b.vx, b.vz), this.settleT, Math.max(S.suppression, bot.passStress || 0), effDist, this.burstShot, BOT_TUNING) * scoped * ambush;
      this.errYT = gauss() * sig;
      this.errPT = gauss() * sig * (D.headBias <= 0 ? 0.42 : 0.6);
    }
    const k = 1 - Math.exp(-6 * dt);
    this.errY += (this.errYT - this.errY) * k;
    this.errP += (this.errPT - this.errP) * k;
  }

  // where to look with no target: a sound, remembered position, open-angle scan, or pre-aiming corners
  _idleLook(now, dt) {
    const bot = this.bot, S = bot.senses, b = bot.body, mode = bot.brain.look, out = this._look;
    let tx, tz, ty = b.y + 1.4;
    if (S.look && now >= S.lookAtT && now < S.lookUntil) { tx = S.lookX; tz = S.lookZ; }
    else if (mode === 'mem' && S.mem.valid) { tx = S.mem.x; tz = S.mem.z; ty = S.mem.y + 1.3; }
    else if (mode === 'scan') {
      this._probeOpen(dt, bot.brain.scanYaw);
      this.scanT += dt;
      const base = this.hasOpenYaw ? this.openYaw : bot.brain.scanYaw;
      out.y = base + Math.sin(this.scanT * 0.9) * 0.85; out.p = 0;
      return out;
    } else {
      // Pre-aim around the next corner when approaching a path bend; else look toward open sightline
      let baseYaw = null;
      if (bot.path && bot.pi < bot.path.length) {
        const wp = bot.path[bot.pi];
        const dWp = length2(wp.x - b.x, wp.z - b.z);
        const nxt = dWp < 3.5 && bot.pi + 1 < bot.path.length ? bot.path[bot.pi + 1] : wp;
        if (length2(nxt.x - b.x, nxt.z - b.z) > 0.5) baseYaw = Math.atan2(-(nxt.x - b.x), -(nxt.z - b.z));
      } else if (length2(b.vx, b.vz) > 0.6) {
        baseYaw = Math.atan2(-b.vx, -b.vz);
      }
      if (baseYaw === null) return null;
      const f = b.stair;
      if (onFlight(f, b.x, b.z)) {
        out.y = baseYaw;
        out.p = Math.atan(f.grade * (-Math.sin(baseYaw)*f.dx-Math.cos(baseYaw)*f.dz)) * STAIR.pathPitch;
        return out;
      }
      this._probeOpen(dt, baseYaw);
      out.y = this.hasOpenYaw ? this.openYaw : baseYaw;
      out.p = 0;
      return out;
    }
    out.y = Math.atan2(-(tx - b.x), -(tz - b.z));
    out.p = clamp(Math.atan2(ty - (b.y + 1.5), length2(tx - b.x, tz - b.z)), -0.4, 0.4);
    return this._offWall(dt, out);
  }

  // Standing with a wall in the face (the remembered place or a noise lies behind it): after WALL_STARE.after s
  // the bot looks along the longest view around it instead (fault B12: 5 to 6 s facing a wall 1.5 m away).
  _offWall(dt, out) {
    const bot = this.bot, b = bot.body, phys = bot.game.physics, W = WALL_STARE;
    if (!W.after || !phys || !phys.raycast || length2(b.vx || 0, b.vz || 0) > W.speed) { this.wallT = 0; return out; }
    if ((this.wallProbeT = (this.wallProbeT || 0) - dt) <= 0) {
      this.wallProbeT = W.every;
      const ey = b.y + 1.5;
      this.wallNear = !!phys.raycast(b.x, ey, b.z, -Math.sin(out.y), 0, -Math.cos(out.y), W.dist, _hit);
      if (this.wallNear && (this.wallT || 0) >= W.after) {
        let best = -1;
        for (let i = 0; i < W.rays; i++) {
          const y = out.y + (i / W.rays) * Math.PI * 2;
          const d = phys.raycast(b.x, ey, b.z, -Math.sin(y), 0, -Math.cos(y), W.far, _hit) ? _hit.t : W.far;
          if (d > best) { best = d; this.wallYaw = y; }
        }
      }
    }
    this.wallT = this.wallNear ? (this.wallT || 0) + dt : 0;
    if (this.wallT > W.after && this.wallYaw !== undefined) { out.y = this.wallYaw; out.p = 0; }
    return out;
  }

  // 3-ray open-sightline probe (~3 Hz) so bots look down corridors/doorways rather than at nearby walls
  _probeOpen(dt, refYaw) {
    if ((this.lookProbeT -= dt) > 0) return;
    this.lookProbeT = 0.34;
    const phys = this.bot.game.physics;
    if (!phys || !phys.raycast) { this.hasOpenYaw = false; return; }
    const b = this.bot.body, ey = b.y + 1.5;
    let bestY = refYaw, bestScore = -1;
    for (let i = 0; i < 3; i++) {
      const off = i === 0 ? 0 : i === 1 ? 0.65 : -0.65;
      const y = refYaw + off;
      const dist = phys.raycast(b.x, ey, b.z, -Math.sin(y), 0, -Math.cos(y), 14, _hit) ? _hit.t : 14;
      // Prefer forward unless forward is blocked by a close wall (< 3.5 m)
      const score = dist + (i === 0 && dist > 3.5 ? 5 : 0);
      if (score > bestScore) { bestScore = score; bestY = y; }
    }
    this.openYaw = bestY;
    this.hasOpenYaw = true;
  }

  // ------------------------------------------------------------------ fire
  fire(dt) {
    const bot = this.bot, g = bot.game, S = bot.senses, D = bot.diff, p = S.focus.ent;
    for (const state of bot.weaponTimers) state.update(dt, state.id === bot.current ? this.reloadCue : undefined);
    const st = bot.weapons[bot.current], d = st.def;
    const sprinting = !bot.sliding && bot.body.onGround && length2(bot.body.vx, bot.body.vz) > PLAYER.walk * (d.moveMul || 1) + H.sprintMargin;
    if (sprinting && st.reloading) st.cancelReload();
    this.readyIn = raiseRemaining(this.readyIn, d.id, sprinting, dt);
    this.landSettle = Math.max(landingSettle(bot.body.landSpeed || 0), this.landSettle - dt);
    if (bot.current !== this.sightWeapon) {
      this.sightWeapon = bot.current; this.ads = 0;
      const sight = getSight(WEAPON_OPTICS[bot.current]);
      this.adsTime = sight.adsTime * adsTimeMul(sight.mags[0]);
    }
    const aiming = ((S.visible && S.spotted) || huntEngaged(bot)) && !sprinting && !d.noAds && !d.melee &&
      !bot.vaultState?.active && bot.switchCd <= 0 && !st.reloading;
    this.ads = clamp(this.ads + (aiming ? dt : -dt) / this.adsTime, 0, 1);
    this.pattern.update(dt, this.kick);
    bot.pitch = clamp(bot.pitch - this.kick.pitch * DEG, -1.2, 1.2);
    bot.yaw -= this.kick.yaw * DEG;
    if (bot.heldFrag?.holder || this.readyIn > 0 || bot.stunT > 0 || bot.vaultState?.active) return;
    if (bot.game.specials && bot.game.specials.botFire(bot, dt)) return;
    updateBotSpin(bot, dt, S.visible || huntEngaged(bot) || this.suppLeft > 0 || (S.spotted && S.mem.valid && S.mem.sinceSeen(g.time) < 1.5));
    if (this.pauseT > 0) this.pauseT -= dt;
    if (this.suppT > 0) this.suppT -= dt;
    if (st.reloading && st.readyRound && (st.magStage === 'ready' || d.shellReload) &&
        S.spotted && S.visible && this.react <= 0 && !bot.brain.ctx.inCover) st.cancelReload();
    if (bot.switchCd > 0 || st.reloading) { this.emptyWaitT = 0; return; }
    if (st.magStage === 'unchambered') { reload(bot); return; }
    if (!d.melee && st.ammo <= 0) {
      if (bot.brain.trySwitch()) { this.emptyWaitT = 0; return; }
      // VETERAN / ELITE: get behind cover before reloading when exposed to a visible enemy
      if (!D.simple && S.visible && !bot.brain.ctx.inCover && this.emptyWaitT < BOT_TUNING.coverCommit) {
        this.emptyWaitT += dt;
        if (bot.brain.goal !== 'cover' && bot.brain.goal !== 'retreat') bot.brain.thinkT = 0;
        return;
      }
      this.emptyWaitT = 0;
      reload(bot);
      return;
    }
    this.emptyWaitT = 0;
    if (st.cooldown > 0) return;
    if (!S.visible && huntFire(this, st, d)) return; // an enemy drone owns the trigger (src/bot_dronehunt.js)
    if (!p || !p.alive) return;
    if (S.visible && S.spotted) {
      if (this.react > 0 || (d.auto && !d.arc && this.burstLeft <= 0 && this.pauseT > 0)) return;
      if (d.melee) { this._stab(st, d); return; }
      this._aimedShot(st, d);
    } else if (!d.melee && !d.flame && !d.arc && !d.projectile && (!d.spinUp || bot.spin.ready) && this._suppressing(g.time)) this._suppressShot(st, d);
  }

  _aimedShot(st, d) {
    const bot = this.bot, S = bot.senses;
    bot.eye(_e);
    // on target when the view is close to where the bot wants it (its own error included)
    const dy = angleDiff(bot.yaw, this.wantY), dp = this.wantP - bot.pitch;
    if (d.scope && !d.auto && length2(bot.body.vx, bot.body.vz) > 1.2) return; // stop before taking a scoped shot
    const tol = fireTolerance(0.32, S.dist, d.pellets > 1 ? 1.5 : 0.25);
    if (length2(dy, dp) > tol) return;
    const cp = Math.cos(bot.pitch);
    _f.set(-Math.sin(bot.yaw) * cp, Math.sin(bot.pitch), -Math.cos(bot.yaw) * cp);
    // in sight, the gun on it, and something between the muzzle and the point it wants to hit: noted, so the
    // brain moves to where the shot is open (bot_brain.js _unblock) instead of side-stepping there for minutes
    if (!bot.game.physics.los(_e.x,_e.y,_e.z,_t.x,_t.y,_t.z)) { if (!this.blockedAt) this.blockedAt = bot.game.time; return; }
    this.blockedAt = 0;
    if (!botCanFire(bot, d, S.dist, _e, _f) || !laneClear(bot, _e, _f, S.dist, d)) return;
    if (d.auto && !d.arc) {
      if (this.burstLeft <= 0) {
        if (this.pauseT > 0) return;
        this.burstLeft = Math.round(burstSize(S.dist, d, bot.diff, Math.random) * (d.spinUp ? A.minigunBurst : 1));
        this.burstShot = 0;
      }
    } else this.burstShot = 0;
    // A marksman does not throw the nervous first shot away: a long gun is fired only when the picture is
    // settled, which is what its post and its two-shot angle are for.
    const unseenAmbush = bot.game.time < this.unseenUntil;
    const returnedFire = !unseenAmbush && !bot.diff.simple && bot.senses.hurtT >= bot.spawnT && bot.senses.hurtT >= bot.game.time - this.settleT;
    const nervous = !returnedFire && this.shots < bot.diff.missFirst && !(d.scope && isMarksman(bot) && this.settleT > bot.diff.sightTime);
    this._shoot(st, d, nervous);
  }

  // dist: the target's distance (cadence and burst pause), the focus's unless a drone is the target
  _shoot(st, d, wide, dist = this.bot.senses.dist) {
    const bot = this.bot, g = bot.game, D = bot.diff, b = bot.body;
    st.ammo--;
    st.cooldown = d.auto ? d.interval : semiCadence(dist, d, D, Math.random);
    this.shots++;
    if (g.tdm) g._statShot(bot.id); // team end-screen accuracy (mode_tdm_stats.js)
    g._meOnBotShot?.(bot.id);
    bot.recoil = 1;
    bot.protectedUntil = 0; // firing ends spawn protection
    const cp = Math.cos(bot.pitch);
    _a.set(-Math.sin(bot.yaw) * cp, Math.sin(bot.pitch), -Math.cos(bot.yaw) * cp);
    if (wide) {
      // a nervous first shot: thrown well off to one side and high
      const off = rand(2.5, 4.5) * DEG * this.missSide;
      _a.applyAxisAngle(_u.set(0, 1, 0), off);
      _a.y += rand(0.02, 0.05); _a.normalize();
    }
    const f = this.spreadInput;
    f.speed = length2(b.vx, b.vz);
    f.ads = Math.min(this.ads, this.settleT / D.sightTime) * (f.speed < 2.5 ? 1 : 0.3);
    f.stance = bot.crouching ? 'crouch' : 'stand';
    f.grounded = b.onGround && !bot.sliding;
    f.sinceLastShot = g.time - this.lastShot;
    const real = rulesOf(g).aim; // realistic: no cone, the bot's muzzle sways as a player's does (bot_rules.js)
    if (real) botRealSway(bot, real, f, d, _a);
    const spread = real ? 0 : shotSpread(st, f, bot.sliding, this.landSettle, 1 + (LEAN_MOVE.spreadMul - 1) * Math.abs(bot.lean || 0)) * DEG;
    this.lastShot = g.time;
    const muzzle = bot.model.muzzleWorld(_m);
    const special = !!(d.flame || d.arc || d.projectile);
    if (special) botSpecialShot(bot, d, _e, this._cone(_d, _a, spread), muzzle);
    else {
      const ends = sendsFor(g, bot.id) ? [] : null; // online: the other clients draw the shot (net_bot.js)
      const round = this.round;
      round.def = d; round.owner = bot.id; round.muzzle = muzzle; round.dmgMul = botDmgMul(g, D);
      for (let i = 0; i < d.pellets; i++) {
        this._cone(_d, _a, i > 0 ? Math.max(spread, d.spreadAds * DEG) : spread);
        round.tracer = tracerRound(d, this.shots, i);
        g.ballistics.fire(round);
        if (ends) ends.push(roundAimPoint(_e, _d));
      }
      if (ends) botFire(bot, d, _e, ends);
    }
    // Full shared impulse. The tracking spring has to correct it on subsequent frames.
    const rc = d.recoil; this.burstShot++;
    if (rc) {
      const stance = recoilScale(f.ads, f.speed, bot.crouching, b.onGround);
      this.pattern.kick(rc, stance, Math.random, this.kick);
      bot.pitch = clamp(bot.pitch + this.kick.pitch * DEG, -1.2, 1.2);
      bot.yaw += this.kick.yaw * DEG;
    }
    if (d.auto && !d.arc && --this.burstLeft <= 0) {
      this.pauseT = burstPause(dist, D, Math.random) * (D.calmPause && bot.senses.hurtT < bot.spawnT ? D.calmPause : 1); // unhurt in this life: no hurry (DIFFICULTY.*.calmPause)
      if (bot.brain) bot.brain.burstsDone = (bot.brain.burstsDone || 0) + 1;
    }
    if (!special) { st.bloom = Math.min(d.bloomMax, st.bloom + d.bloom); this._effects(d, muzzle); }
    if (g.mode !== 'duel') g.noise(_e.x, _e.y, _e.z, d.noise || NOISE.gunshot, bot.id); // the enemy bots hear it
  }

  // random direction inside a cone of half-angle `spread` around unit vector a
  _cone(out, a, spread) {
    const ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * Math.tan(spread);
    _w.set(-a.z, 0, a.x);
    if (_w.lengthSq() < 1e-6) _w.set(1, 0, 0);
    _w.normalize();
    _u.crossVectors(_w, a);
    out.copy(a).addScaledVector(_w, Math.cos(ang) * rad).addScaledVector(_u, Math.sin(ang) * rad).normalize();
    return out;
  }

  _effects(d, muzzle) {
    const g = this.bot.game, b = this.bot.body;
    const effect = this.effect;
    effect.id = this.bot.id; effect.weapon = d.id; effect.muzzle = muzzle; effect.vx = b.vx; effect.vz = b.vz;
    g.fx.shot(effect);
    g.audio.gunshot(d.id, g.distTo(b.x, b.z), g.panTo(b.x, b.z), muzzle);
    if (d.id === 'shotgun') g.later(0.15, this.pump);
    else if (d.id === 'sniper' || d.boltAction) g.later(0.2, this.bolt);
  }

  _stab(st, d) {
    const bot = this.bot, g = bot.game, p = bot.foe, b = bot.body;
    if (!p) return;
    const dist = length2(p.body.x - b.x, p.body.z - b.z);
    if (dist > d.range - 0.3 || Math.abs(angleDiff(bot.yaw, Math.atan2(-(p.body.x - b.x), -(p.body.z - b.z)))) > 0.6) return;
    bot.eye(_e); p.chest(_c);
    if (!g.physics.los(_e.x,_e.y,_e.z,_c.x,_c.y,_c.z)) return;
    st.cooldown = d.interval * 1.2;
    g.audio.swish(true);
    bot.recoil = 1;
    bot.protectedUntil = 0;
    botFire(bot, d, bot.eye(_e), null);
    g.hit(bot.foeId, d.dmg * botDmgMul(g, bot.diff), 'body', null, d.id, bot.id, { from: b });
  }

  // ------------------------------------------------------------------ suppressive fire (hardest level)
  // Short burst at a remembered position just behind thin cover (wood / metal sheet / rubber).
  _suppressing(now) {
    const bot = this.bot, S = bot.senses, D = bot.diff, m = S.mem;
    if (!D.suppressFire || S.visible || !m.valid || !m.seen) { this.suppLeft = 0; return false; }
    const since = m.sinceSeen(now);
    const d = bot.weapons[bot.current].def;
    if (since < 0.4 || since > 2.5 || d.melee || d.flame || d.arc || d.projectile || !d.pellets) { this.suppLeft = 0; return false; }
    if (this.suppLeft > 0) return true;
    if (this.suppT > 0) return false;
    if (!this._thinCover(m)) { this.suppT = 0.5; return false; }
    this.suppLeft = 3; this.suppT = rand(3, 5);
    return true;
  }

  _thinCover(m) {
    const bot = this.bot;
    bot.eye(_e);
    return canPenetrateCover(bot.game.physics, _e.x, _e.y, _e.z, m.x, m.y + 1.1, m.z, bot.weapons[bot.current].def);
  }

  _suppressShot(st, d) {
    const bot = this.bot;
    const dy = angleDiff(bot.yaw, this.wantY), dp = this.wantP - bot.pitch;
    if (length2(dy, dp) > 3 * DEG) return;
    bot.eye(_e);
    const m = bot.senses.mem, cp = Math.cos(bot.pitch);
    _f.set(-Math.sin(bot.yaw) * cp, Math.sin(bot.pitch), -Math.cos(bot.yaw) * cp);
    if (!laneClear(bot, _e, _f, length3(m.x - _e.x, m.y + 1.1 - _e.y, m.z - _e.z), d)) return;
    this.burstLeft = 0;
    const range = length3(m.x - _e.x, m.y + 1.1 - _e.y, m.z - _e.z);
    if (!canPenetrateCover(bot.game.physics, _e.x, _e.y, _e.z,
        _e.x + _f.x * range, _e.y + _f.y * range, _e.z + _f.z * range, d)) {
      this.suppLeft = 0; return;
    }
    this.suppLeft--;
    this._shoot(st, d, false);
    this.pauseT = 0;
  }
}
