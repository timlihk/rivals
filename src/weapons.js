// Player weapons: state, first-person view models, animation, firing.
import * as THREE from 'three';
import { WEAPONS, RULES, AIM, NOISE, PRIMARIES, clamp } from './config.js';
import { buildViewModels, poseHolder, animateParts, startWarm } from './viewmodel.js';
import { motionShakeMul } from './access_motion.js';
import { createShoulderFollow, resetShoulderFollow } from './viewmodel_feel.js';
import { markReloadStart, resetReloadVisMap } from './viewmodel_reload.js';
import { uGearWet } from './viewmodel_wet.js';
import { FP_VIEW } from './viewmodel_config.js';
import { MuzzleFlash, ejectBrass } from './viewmodel_fx.js';
import { WeaponState } from './weapon_state.js';
import { RecoilState } from './recoil.js';
import { FeelState } from './recoil_feel.js';
import { GUNS, LOW_MAG, RECOIL_RETURN } from './config_gunfeel.js';
import { tracerRound, castThis } from './gun_rules.js';
import { initSpecial, resetSpecial, updateSpecial, canFireSpecial, fireFlame, fireProjectile } from './weapons_special.js';
import { fireArc } from './weapons_gadgets.js';
import { reloadEvents, sniperCycle } from './weapon_timelines.js';
import { WeaponOptics, zoomDirection } from './aim_controls.js';
import { adsTimeMul } from './aim_optics.js';
import { AimPicture } from './aim_picture.js';
import { nextGunHidden } from './scope_overlay_math.js';
import { roundAimPoint } from './config_ballistics.js';
import { HANDLING as H } from './config_handling.js';
import { advanceSwap } from './item_swap.js';
import { raiseRemaining, recoilScale, shotSpread } from './handling.js';
import { updateFrag } from './frag_control.js';
import { rulesOf, reflectFF } from './rules.js';
import { realSwayShot } from './aim_sway.js';
import { SLIDE } from './config_move.js';
import { quickSlot } from './slot_hold.js';
import { teamHeld } from './team_countdown.js';

export { WeaponState };

const _h = new THREE.Vector3();
const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3();
const _hit = {};
const _fly = { dx: 0, dy: 0, dz: 0, speed: 900, energy: 1, kind: 'beam', calibre: 'beam', owner: 0 };
const _rk = { pitch: 0, yaw: 0 };
const _shot = { origin: null, dir: null, def: null, owner: 0, muzzle: null, shot: 0, tracer: false };
const _fxo = { pos: null, vel: null, life: 0, size0: 0, size1: 0, color: null, additive: true, map: null, tile: undefined };
const BEAM_CORE = new THREE.Color(1.3, 2.2, 6.0);
const BEAM_HALO = new THREE.Color(0.25, 0.45, 1.6);
const BEAM_ION = new THREE.Color(0.5, 1.1, 3.2);
const BEAM_SPARK = new THREE.Color(1.6, 2.6, 6);
const KNIFE_RAYS = [[0, 0], [0.09, 0], [-0.09, 0], [0, 0.08], [0, -0.08]];
const r2 = (v) => Math.round(v * 100) / 100;
const v2 = (v) => [r2(v.x), r2(v.y), r2(v.z)];

const DEG = Math.PI / 180;
export class Arsenal {
  constructor(game) {
    this.game = game;
    const M = game.MM;
    this.root = new THREE.Group();
    game.vmScene.add(this.root);
    // view models + arms (viewmodel.js), muzzle flash and its light (viewmodel_fx.js)
    this.models = buildViewModels(M, this.root, !!game._deferHandFits);
    this.muzzleFlash = new MuzzleFlash(game);
    this.cycleT = 0;
    game.vmCamera.fov = FP_VIEW.aim; // independent of the world FOV setting; the hip view of a long gun is wider (viewmodel.js)
    game.vmCamera.updateProjectionMatrix();

    this.states = {};
    for (const id of Object.keys(WEAPONS)) this.states[id] = new WeaponState(id);
    this._stateIds = Object.keys(this.states);
    this.slots = ['ar', 'revolver', 'knife'];
    this.current = 'ar'; this.last = 'revolver'; this.pending = null;
    this.switchT = 0; this.switchDir = 0;
    this.ads = 0;
    this.kick = 0; this.kickRot = 0; this.kickRoll = 0;
    this.swayX = 0; this.swayY = 0;
    this.shoulderFollow = createShoulderFollow();
    this._bodyFx = { x: 0, y: 0, z: 0, elbowY: 0 };
    this.reloadVis = Object.create(null);
    this.gearWet = 0; uGearWet.value = 0;
    this.readyIn = 0;
    this.fireQueued = 0;
    this.throwLock = 0; this.throwT = 0;
    this.grenades = RULES.grenades;
    this.tl = { name: null, t: 0, dur: 1, ev: 0 };
    this.reloadIdx = 0; this.reloadEv = [];
    this.reloadCue = cue => { game.audio[cue](); this.feel.nudge(cue, this.ads); };
    this.cylAngle = 0; this.cylTarget = 0;
    this.scopeOn = false;
    this.optic = new WeaponOptics();
    this._adsMag = -1; this._adsMul = 1; // adsTimeMul cache: only the zoom step in use changes it
    this.picture = new AimPicture(game.renderer);
    this.spreadInput = {};
    this.lastShot = Object.create(null);
    this.shots = 0; this.hits = 0; this.heads = 0; this.dealt = 0;
    this.recoil = new RecoilState();
    this.feel = new FeelState(); // visual recoil springs: camera punch + gun kick (src/recoil_feel.js)
    initSpecial(this);
    this._show(this.current);
    startWarm(this); // shader programs / textures of every view model, off the main thread (viewmodel_warm.js)
  }

  // an unknown id (stale saved setting, bad ?param) falls back to the carbine instead of breaking the round
  setLoadout(primary) { this.slots = [this.loadoutOf(primary), 'revolver', 'knife']; }

  // the primary a choice really gives: the weapon cards name this one, not a saved special the match has off
  loadoutOf(primary) {
    const sp = this.game.specials;
    const banned = !!(sp && sp.claims(primary) && !sp.allowed());
    return this.models[primary] && PRIMARIES.includes(primary) && !banned ? primary : 'ar';
  }

  reset() {
    for (let i = 0; i < this._stateIds.length; i++) this.states[this._stateIds[i]].reset();
    this.grenades = RULES.grenades;
    this.current = this.slots[0]; this.last = this.slots[1]; this.pending = null;
    this.switchT = 1; this.switchDir = -1;
    this.ads = 0; this.kick = 0; this.kickRot = 0; this.kickRoll = 0; this.swayX = 0; this.swayY = 0;
    resetShoulderFollow(this.shoulderFollow);
    resetReloadVisMap(this.reloadVis);
    this.gearWet = 0; uGearWet.value = 0;
    this.fireQueued = 0; this.throwLock = 0;
    this.stepHold = null; // viewmodel_step.js: the weapon's step spring starts at rest after a respawn
    this.tl.name = null; this.heldFrag = null; this.throwT = 0;
    this.shots = 0; this.hits = 0; this.heads = 0; this.dealt = 0;
    this.lastShot = Object.create(null);
    this.readyIn = 0;
    this.recoil.reset(); this._viewP = undefined;
    this.feel.reset();
    resetSpecial(this);
    this._show(this.current);
  }

  _show(id) {
    this.peekAt = this.game.time;
    const inp = this.game.input;
    if (inp?.aimToggle && !inp.touch && inp.clearAdsToggle) inp.clearAdsToggle();
    this.optic.equip(id);
    this.picture.equip(this.optic, this.states[id].def, rulesOf(this.game));
    this.scopeOn = this.sightWindow = false;
    this.game.input?.setAimContext({ scoped: this.optic.sight.overlay, variableZoom: this.optic.sight.mags.length > 1 });
    for (const k of Object.keys(this.models)) this.models[k].holder.visible = false;
    this.models[id].holder.visible = true;
    this.muzzleFlash.attach(this.models[id]);
  }

  select(id) {
    if (!this.models[id]) return;
    if (id === this.current && !this.pending) return;
    if (id === this.current) { this.pending = null; this.switchDir = -1; return; }
    this.pending = id;
    this.switchDir = 1;
    this.states[this.current].cancelReload();
    const inp = this.game.input;
    if (inp?.aimToggle && !inp.touch && inp.clearAdsToggle) inp.clearAdsToggle();
  }

  reload() {
    const st = this.states[this.current];
    if (this.switchDir !== 0 || this.tl.name === 'slash') return;
    const startStage = st.magStage;
    if (!st.startReload()) return;
    markReloadStart(this.reloadVis, st.id, startStage);
    const inp = this.game.input;
    if (inp?.aimToggle && !inp.touch && inp.clearAdsToggle) inp.clearAdsToggle();
    const pb = this.game.player.body;
    this.game.noise(pb.x, pb.y, pb.z, NOISE.reload, this.game.myId);
    this.reloadEv = reloadEvents(this, st.id);
    this.reloadIdx = 0;
  }

  // cone half-angle in degrees: hip fire, movement and jumping are much worse than a still, aimed shot
  spread(player) {
    if (rulesOf(this.game).aim) return 0; // realistic: no cone, the muzzle's own motion is the error (aim_sway.js)
    const f = this.spreadInput;
    f.ads = this.ads; f.speed = player.speed; f.stance = player.crouching ? 'crouch' : 'stand';
    f.grounded = player.body.onGround && !player.sliding;
    f.sinceLastShot = this.game.time - (this.lastShot[this.current] ?? -Infinity);
    return shotSpread(this.states[this.current], f, player.sliding, player.landSettle, player.spreadMul) + (player.passStress || 0) * H.landSpread;
  }

  _recoilMul(player) {
    return recoilScale(this.ads, player.speed, player.crouching, player.body.onGround);
  }

  // one shot's view recoil: the pattern moves the real aim, plus a small aim punch; on top, the visual
  // springs (camera punch, gun setback / rise / roll) that never touch the aim
  _applyRecoil(player, d) {
    const mul = this._recoilMul(player);
    const cls = this.feel.kick(d.id, mul, this.ads, Math.random);
    if (cls) player.shake = Math.min(2, player.shake + cls.shake * (1 - this.ads * 0.4));
    if (!d.recoil) return;
    this.recoil.kick(d.recoil, mul, Math.random, _rk);
    player.addViewRecoil(_rk.pitch, _rk.yaw);
    player.addRecoil(_rk.pitch * AIM.punch, _rk.yaw * AIM.punch);
  }

  // visual-only camera punch, applied to the rendered camera after the player placed it (main.js render);
  // player.pitch / yaw, aimDir and everything sent over the network are untouched
  applyFeel(camera) {
    const f = this.feel, D = DEG;
    const head = f.hHead ? f.hHead.x : 0; // the flinch
    if (Math.abs(f.camP.x) + Math.abs(f.camY.x) + Math.abs(f.camR.x) + Math.abs(head) < 1e-5) return;
    const sh = motionShakeMul(this.game?.settings);
    const visual = (1 - this.ads) * sh;
    camera.rotation.x += f.camP.x * D * visual;
    camera.rotation.y += f.camY.x * D * visual;
    camera.rotation.z += (f.camR.x + head) * D * sh;
    camera.updateMatrixWorld();
  }

  muzzleWorld(out) {
    const m = this.models[this.current];
    m.group.updateWorldMatrix(true, false);
    out.copy(m.muzzle).applyMatrix4(m.group.matrixWorld);
    out.project(this.game.vmCamera);
    out.z = 0.5;
    out.unproject(this.game.camera);
    const cam = this.game.camera.position;
    _q.subVectors(out, cam).normalize();
    return out.copy(cam).addScaledVector(_q, 0.9);
  }

  _startTl(name, dur, ev) {
    this.tl.name = name; this.tl.t = 0; this.tl.dur = dur; this.tl.ev = 0; this.tl.events = ev || [];
  }

  // ---------------------------------------------------------------- per-frame
  update(dt, input, player, canAct) {
    const st = this.states[this.current], d = st.def, A = this.game.audio;
    const ids = this._stateIds;
    for (let i = 0; i < ids.length; i++) if (ids[i] !== this.current) this.states[ids[i]].update(dt);
    if (st.reloading) this.peekAt = this.game.time; // the realistic ammo counter shows while reloading and just after
    st.update(dt, d.chamber || d.shellReload ? this.reloadCue : undefined);
    this.readyIn = raiseRemaining(this.readyIn, d.id, player.sprinting, dt);

    if (input.slotPicking) canAct = false; // the touch slot row is open: no fire, no aim (src/touch_slot_picker.js)
    const practising = canAct && teamHeld(this.game); // practice or the team start countdown: no fire, no frag
    if (practising) canAct = false;
    updateFrag(this, input, player, canAct && !player.vaulter?.active);
    canAct = canAct && !this.heldFrag?.holder;
    if (canAct) {
      if (input.hit('Digit1')) this.select(this.slots[0]);
      if (input.hit('Digit2')) this.select(this.slots[1]);
      if (input.hit('Digit3')) this.select(this.slots[2]);
      if (input.hit('KeyX') || input.hit('swap')) this.select(quickSlot(this.current, this.pending, this.last));
      if (input.btn[2] && !d.noAds) {
        const dir = zoomDirection(input);
        if (dir) this.optic.adjust(dir);
      }
      if (input.wheel !== 0 && !input.btn[2] && this.ads === 0) {
        const i = this.slots.indexOf(this.pending || this.current);
        this.select(this.slots[(i + (input.wheel > 0 ? 1 : this.slots.length - 1)) % this.slots.length]);
      }
      if (input.hit('KeyR')) { this.peekAt = this.game.time; this.reload(); } // also the realistic ammo check
    }

    // switching
    const swapping = this.switchDir;
    if (swapping && advanceSwap(this, dt)) { this.recoil.handoff(); this._show(this.current); A.swap(); }
    if (swapping < 0 && !this.switchDir) this.feel.nudge?.('raised');
    // sprinting interrupts a reload; part of the recoil climb drifts back by itself
    if (st.reloading && player.sprinting) { st.cancelReload(); this.reloadIdx = this.reloadEv.length; }
    // `aim`: rules where the muzzle's own motion is the error (realistic) keep the weapon's partial return
    this.recoil.back = rulesOf(this.game).aim ? null : RECOIL_RETURN;
    if (this._viewP !== undefined) this.recoil.compensate((player.pitch - this._viewP) / DEG, (player.yaw - this._viewY) / DEG);
    this.recoil.update(dt, _rk);
    if (_rk.pitch !== 0 || _rk.yaw !== 0) player.addViewRecoil(-_rk.pitch, -_rk.yaw);
    player.scoped = this.optic.sight.overlay;
    if ((st.reloading || player.sprinting) && input.aimToggle && input.adsOn && !input.touch && input.clearAdsToggle) input.clearAdsToggle();
    const busy = this.switchDir !== 0 || st.reloading || this.tl.name === 'slash' || this.throwT > 0;
    // remote charges use alt-fire to detonate instead of aiming
    const wantAds = (canAct || practising) && input.btn[2] && !busy && !player.sprinting && !d.noAds && !d.melee;
    // a magnified sight is slower to bring up: the base adsTime is the sight's 1x time (OPTICS.zoom)
    const mag = this.optic.target;
    if (mag !== this._adsMag) { this._adsMag = mag; this._adsMul = adsTimeMul(mag); }
    const adsT = this.optic.sight.adsTime * this._adsMul * (d.adsMul || 1); // adsMul: a lighter rifle on the same sight
    this.ads = clamp(this.ads + (wantAds ? 1 : -1) * dt / adsT * (wantAds && player.sliding ? SLIDE.adsSlow : 1), 0, 1);
    player.ads = this.ads;
    player.zoom = this.optic.update(dt);
    updateSpecial(this, dt, input, player, canAct, busy);

    // fire input (semi-auto gets a small buffer so fast clicks are not dropped)
    if (this.fireQueued > 0) this.fireQueued -= dt;
    if (canAct) {
      if (input.btnPressed[0]) {
        this.fireQueued = H.tapBuffer + this.readyIn;
        if (this.readyIn > 0) player.sprintBlock = this.fireQueued + dt;
      } else if (d.auto && input.btn[0]) this.fireQueued = Math.max(this.fireQueued, 0.03);
    }
    if (this.fireQueued > 0 && canAct) {
      if (this.tryFire(player)) this.fireQueued = d.auto ? 0.03 : 0;
    }
    if (canAct && !d.melee && !st.readyRound && !st.reloading && !player.sprinting && this.switchDir === 0 && st.cooldown <= 0) this.reload();

    // reload events
    if (st.reloading) {
      const f = st.reloadT / st.reloadDur;
      while (this.reloadIdx < this.reloadEv.length && f >= this.reloadEv[this.reloadIdx][0]) { this.reloadEv[this.reloadIdx][1](); this.reloadIdx++; }
    }
    // post-fire timeline
    const tl = this.tl;
    if (tl.name) {
      tl.t += dt;
      while (tl.events && tl.ev < tl.events.length && tl.t >= tl.events[tl.ev][0]) { tl.events[tl.ev][1](); tl.ev++; }
      if (tl.t >= tl.dur) tl.name = null;
    }
    if (this.throwLock > 0) this.throwLock -= dt;
    if (this.throwT > 0) this.throwT = Math.max(0, this.throwT - dt / 0.5);

    this.scopeOn = this.optic.sight.overlay && nextGunHidden(this.ads, this.scopeOn);
    this.models[this.current].holder.visible = !this.scopeOn;
    this.feel.update(dt); // before the pose: the kick shows on the frame of the flash, not one later
    this._pose(dt, input, player);
    this._parts(dt, this.states[this.current]);

    this.muzzleFlash.update(dt);
    if (this.game.fx.shots && this.game.fx.shots.hot(this.game.myId)) this.game.fx.shots.follow(this.game.myId, this.muzzleWorld(_p));
    this._viewP = player.pitch; this._viewY = player.yaw; // what differs next frame is the player's own turn
  }

  _pose(dt, input, player) { poseHolder(this, dt, input, player); }

  _parts(dt, st) { animateParts(this, dt, st); }

  // ---------------------------------------------------------------- firing
  tryFire(player) {
    const st = this.states[this.current], d = st.def, g = this.game;
    if (this.heldFrag?.holder || this.readyIn > 0 || player.vaulter?.active || this.switchDir !== 0 || this.throwT > 0 || this.tl.name === 'slash') return false;
    if (st.reloading) {
      if (st.readyRound && (d.shellReload || (d.chamber && g.input.btnPressed[0]))) st.cancelReload();
      else return false;
    }
    // firing ends spawn protection; a special (drone, grapple, shrink) fires through src/specials_play.js
    if (g.specials && g.specials.claims(this.current)) { player.protectedUntil = 0; return true; }
    if (st.cooldown > 0 || !canFireSpecial(this, d)) return false;
    player.protectedUntil = 0;
    if (d.melee) return this._knife(player);
    // an empty trigger pull starts the reload (held or spammed fire must not keep resetting the dry-fire wait)
    if (!st.readyRound) { if (st.reserve > 0 || st.magStage === 'unchambered') this.reload(); else { g.audio.dryFire(); st.cooldown = 0.3; } return false; }

    st.ammo--;
    st.cooldown = d.interval;
    player.sprintBlock = H.shotSprintBlock;
    const origin = player.eyePos(_o), dir = player.aimDir(_d);
    const spread = this.spread(player) * Math.PI / 180;
    const A = rulesOf(g).aim;
    if (A && player.realSway) realSwayShot(A, player.realSway);
    this.lastShot[this.current] = g.time;
    this.shots++;
    g.noise(origin.x, origin.y, origin.z, d.noise || NOISE.gunshot, g.myId);
    if (d.flame) return fireFlame(this, player, st, d, origin, dir);
    if (d.arc) return fireArc(this, player, st, d, origin, dir);
    if (d.projectile) return fireProjectile(this, player, st, d, origin, dir, spread);
    const muzzle = this.muzzleWorld(_p);
    if (d.beam) this._fireBeam(st, d, origin, dir, spread, muzzle);
    else this._fireBullets(st, d, origin, dir, spread, muzzle);
    this._shotFeel(player, st, d, dir, muzzle);
    return true;
  }

  // random direction inside the spread cone around dir -> out
  _cone(dir, spread, out) {
    const ang = Math.random() * Math.PI * 2, rad = Math.sqrt(Math.random()) * Math.tan(spread);
    _r.set(-dir.z, 0, dir.x);
    if (_r.lengthSq() < 1e-6) _r.set(1, 0, 0);
    _r.normalize();
    _u.crossVectors(_r, dir);
    out.copy(dir).addScaledVector(_r, Math.cos(ang) * rad).addScaledVector(_u, Math.sin(ang) * rad);
    return out.normalize();
  }

  // Replicate the launch line in the existing fire vectors. Each peer sweeps the same arc.
  _fireBullets(st, d, origin, dir, spread, muzzle) {
    const g = this.game, me = g.myId, mpEnds = g.mp ? [] : null;
    for (let i = 0; i < d.pellets; i++) {
      const pelletSpread = i > 0 ? Math.max(spread, d.spreadAds * Math.PI / 180) : spread; // realistic: the choke only
      const w = this._cone(dir, pelletSpread, _h);
      const tracer = tracerRound(d, this.shots, i);
      const shot = _shot;
      shot.origin = origin; shot.dir = w; shot.def = d; shot.owner = me; shot.muzzle = muzzle; shot.shot = this.shots; shot.tracer = tracer;
      g.ballistics.fire(shot);
      if (mpEnds) mpEnds.push(roundAimPoint(origin, w));
    }
    if (mpEnds) g.net.send({ t: 'fire', w: st.id, m: v2(origin), e: mpEnds, s: me });
  }

  // railgun: instant hitscan beam (unchanged behaviour)
  _fireBeam(st, d, origin, dir, spread, muzzle) {
    const g = this.game, w = this._cone(dir, spread, _h);
    let maxT = 400;
    const wh = g.physics.raycast(origin.x, origin.y, origin.z, w.x, w.y, w.z, maxT, _hit);
    if (wh) maxT = _hit.t;
    const reflect = reflectFF(g), R = g.roster;
    const bh = R.rayHit(g.myId, origin.x, origin.y, origin.z, w.x, w.y, w.z, maxT, R.ff || reflect);
    if (bh && reflect && !R.hostile(g.myId, bh.c.id, false)) {
      g.hit(g.myId, d.dmg, 'body', bh.point, st.id, g.myId, { reflected: true });
      _q.copy(bh.point);
    } else if (bh) {
      const dmg = d.dmg * (bh.zone === 'head' ? d.head : bh.zone === 'limb' ? d.limb : 1);
      this.hits++; if (bh.zone === 'head') this.heads++; this.dealt += dmg;
      g.fx.sparks(bh.point, _q.set(-w.x, 0.3, -w.z), bh.zone === 'head' ? 9 : 5);
      g.hit(bh.c.id, dmg, bh.zone, bh.point, st.id, g.myId);
      _q.copy(bh.point);
    } else if (wh) {
      _q.copy(origin).addScaledVector(w, _hit.t);
      _fly.dx = w.x; _fly.dy = w.y; _fly.dz = w.z; _fly.owner = g.myId;
      g.fx.impact(_q, _hit.nx, _hit.ny, _hit.nz, _hit.solid.surface, true, undefined, _fly);
      g.fx.sparks(_q, _r.set(_hit.nx, _hit.ny, _hit.nz), 14, BEAM_SPARK); g.fx.flash(_q, 0x8fb8ff, 160, 14, 0.18);
    } else _q.copy(origin).addScaledVector(w, 200);
    if (g.destruct) g.destruct.ray(g.myId, d, origin, w, bh ? bh.t : maxT, !bh && wh ? _hit.solid : null, _q); // glass / props on the beam
    this._beamFx(muzzle, _q);
    if (g.mp) g.net.send({ t: 'fire', w: st.id, m: v2(muzzle), e: [v2(_q)], s: g.myId });
  }

  // recoil, bloom, gun kick, flash, smoke, sound, brass and the action animation
  _shotFeel(player, st, d, dir, muzzle) {
    const g = this.game;
    this._applyRecoil(player, d);
    st.bloom = Math.min(d.bloomMax, st.bloom + d.bloom);
    this.muzzleFlash.fire(d.id);
    this.cycleT = 0.06;
    g.fx.shot({ id: g.myId, weapon: d.id, muzzle, dir, firstPerson: true });
    g.audio.gunshot(d.id, 0, 0);
    // not in rules that hide the ammo counter: the click would tell what they keep from you
    if (d.auto && d.mag >= LOW_MAG.minMag && st.ammo < LOW_MAG.rounds && rulesOf(g).hud.ammo === 'always') g.audio.magLow?.(st.ammo);
    const m = this.models[d.id], gun = GUNS[d.id];
    if (m && gun && gun.when === 'shot' && gun.casing && castThis(gun, g.fx.quality)) ejectBrass(g, m, player, gun.casing, 1, d.id);
    if (d.id === 'shotgun') this._startTl('pump', 0.5, [[0.12, () => { g.audio.pump(); this.feel.nudge('pumpBack', this.ads); }], [GUNS.shotgun.cycleAt, () => ejectBrass(g, m, player, 'shell', 1, 'shotgun')], [0.3, () => this.feel.nudge('pumpHome', this.ads)]]);
    else if (d.id === 'sniper' || d.boltAction) sniperCycle(this, player, m, d.boltCasing);
    else if (d.id === 'revolver') { this.cylTarget += Math.PI / 3; this._startTl('hammer', 0.22); }
  }

  // railgun: a hard core, a soft halo and an ionised trail that hangs in the air
  _beamFx(from, to) {
    const fx = this.game.fx;
    fx.tracer(from, to, 0.032, 0.5, BEAM_CORE);
    fx.tracer(from, to, 0.085, 0.28, BEAM_HALO);
    const len = from.distanceTo(to), n = Math.min(40, Math.floor(len / 2.2));
    const q = _fxo;
    q.color = BEAM_ION; q.additive = true; q.map = fx.S.glow; q.size0 = 0.16; q.size1 = 0.03; q.tile = undefined;
    for (let i = 1; i <= n; i++) {
      _h.lerpVectors(from, to, i / (n + 1));
      _h.x += (Math.random() - 0.5) * 0.12; _h.y += (Math.random() - 0.5) * 0.12; _h.z += (Math.random() - 0.5) * 0.12;
      _r.set((Math.random() - 0.5) * 0.5, Math.random() * 0.4, (Math.random() - 0.5) * 0.5);
      q.pos = _h; q.vel = _r; q.life = 0.35 + Math.random() * 0.35;
      fx.spawn(q);
    }
  }

  _knife(player) {
    const st = this.states[this.current], d = st.def, g = this.game;
    st.cooldown = d.interval;
    this._startTl('slash', 0.34);
    g.audio.swish(false);
    g.noise(player.body.x, player.body.y, player.body.z, NOISE.knife, g.myId);
    const origin = player.eyePos(_o), dir = player.aimDir(_d);
    let best = null;
    for (let i = 0; i < KNIFE_RAYS.length; i++) {
      const ax = KNIFE_RAYS[i][0], ay = KNIFE_RAYS[i][1];
      _r.set(-dir.z, 0, dir.x).normalize();
      _u.crossVectors(_r, dir);
      const wx = dir.x + _r.x * ax + _u.x * ay, wy = dir.y + _r.y * ax + _u.y * ay, wz = dir.z + _r.z * ax + _u.z * ay;
      const il = 1 / Math.hypot(wx, wy, wz);
      let maxT = d.range;
      if (g.physics.raycast(origin.x, origin.y, origin.z, wx * il, wy * il, wz * il, maxT, _hit)) maxT = _hit.t;
      const bh = g.roster.rayHit(g.myId, origin.x, origin.y, origin.z, wx * il, wy * il, wz * il, maxT, g.roster.ff || reflectFF(g));
      if (bh && (!best || bh.t < best.t)) best = bh;
    }
    if (!best) return true;
    if (reflectFF(g) && !g.roster.hostile(g.myId, best.c.id, false)) { g.hit(g.myId, d.dmg, 'body', best.point, 'knife', g.myId, { reflected: true }); return true; }
    if (g.mp) g.net.send({ t: 'fire', w: 'knife', m: v2(g.camera.position), e: [], s: g.myId });
    const lethal = !!best.c.ent.isBackTo && best.c.ent.isBackTo(player);
    g.audio.swish(true);
    g.fx.sparks(best.point, _q.set(-dir.x, 0.4, -dir.z), 10);
    this.hits++; this.shots++;
    const dmg = lethal ? 999 : d.dmg;
    this.dealt += Math.min(100, dmg);
    g.hit(best.c.id, dmg, best.zone, best.point, 'knife', g.myId, { lethal });
    return true;
  }

};
