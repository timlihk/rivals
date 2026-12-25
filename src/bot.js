import { packRest, restOwner } from './corpse_rest.js';
// The AI opponent: body, model and the per-frame order. Perception lives in bot_senses.js (one track per
// enemy, the focus picked by bot_target.js), goals in bot_brain.js (evaluators in bot_eval.js), aiming and
// shooting in bot_aim.js, weapon handling in bot_arms.js, movement in bot_move.js, teammate rules in
// bot_team.js / bot_roles.js, the model's level of detail in bot_lod.js, hit volumes in bot_hitbox.js.
// role / lane / leader: follow or hold in team play (bot_roles.js).
// A puppet (a remote human, or the host's AI seen from another client) is a Bot with remote = true (_remote):
// none of the AI runs there, it is drawn from its own snapshot buffer (snaps, net_interp.js) and damage is
// sent to its owner. id / team / name: its combatant (src/combatants.js); foe: the entity it fights;
// protectedUntil: spawn protection (game.time s; the owner refuses hits until then).
import { applyReload } from './net_reload.js';
import { landingLoss } from './landing.js';
import { hitResponse } from './combat_response.js';
import { stepBotFrag } from './bot_arms.js';
import { length2 } from './bot_math.js';
import { botGaitClips } from './bot_pose.js';
import { flyScout, groundScout } from './bot_drone.js';
import { followHeight, followHeightInto } from './ground_follow.js';
import { AI, DIFFICULTY, NET, PLAYER, damp, lerp, rand } from './config.js';
import { onFlight, posedBase, stairHipDrop } from './stair_motion.js';
import { MV } from './config_move.js';
import { NEUTRAL_MOVE, sampleMove } from './move_net.js';
import { LEAN_MOVE } from './move_lean.js';
import { gripSurface } from './soldier_traverse.js';
import { SnapBuffer } from './net_interp.js';
import { buildSoldier } from './soldier.js';
import { WeaponState } from './weapons.js';
import { Senses } from './bot_senses.js';
import { Brain } from './bot_brain.js';
import { Gunner } from './bot_aim.js';
import { initBotSlide, resetBotSlide, remoteSlide } from './bot_slide.js';
import { BOT_GUNS, initBotSpecial, resetBotSpecial, startGun, updateFoeGun, updateRemoteGun, stopFoeGun } from './bot_special.js';
import { raycastSoldier } from './bot_hitbox.js';
import { noteHit, deathInfo, deathDir, remoteHp, handling } from './soldier_glue.js';
import { moveBot, unstick, footsteps, recover, setPath, pumpPath } from './bot_move.js';
import { fallbackFoe, yieldWay } from './bot_team.js';
import { noteSpawn } from './bot_search.js';
import { animDt } from './bot_lod.js';
import { AI_TEAM } from './config_bot_team.js';
import { wadeQuery, stepWadeWake } from './wade.js';
import { huntUpdate, huntHear, huntHurt } from './bot_dronehunt.js';

const clock = () => performance.now();
const _remoteWade = { depth: 0, kind: 'none', surfaceY: 0, mul: 1 };

export class Bot {
  // o: { id, team } (combatant id, team 0 blue / 1 red / -1 none); the roster sets them (hits.js)
  constructor(game, o = {}) {
    this.game = game;
    this.id = o.id || 0;
    this.team = Number.isInteger(o.team) ? o.team : -1;
    this.groundView = {};
    this.remote = false;   // a remote human's puppet: driven by their state messages, damage goes to them
    this.life = 0;         // life counter: +1 at every spawn (a puppet takes its owner's from 'st' l)
    this.name = o.name || '';
    this.protectedUntil = 0;
    this.snaps = new SnapBuffer(NET, game.netSync && game.netSync.frames); this.view = {}; this.hasView = false; // a puppet's snapshots
    this.body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0.34, h: 1.8, onGround: false };
    this.yaw = 0; this.pitch = 0;
    this.hp = 100; this.alive = true; this.stunT = 0;
    this.diff = DIFFICULTY.normal;
    this.weapons = {};
    for (const id of BOT_GUNS) this.weapons[id] = new WeaponState(id);
    this.weaponTimers = Object.values(this.weapons);
    this.current = 'ar';
    this.crouching = false; this.crouchT = 0;
    applyReload(this);
    this.senses = new Senses(this);
    this.brain = new Brain(this);
    this.gun = new Gunner(this);
    this.pieces = [];
    this.model = null;
    this.target = null; this.lastHit = null; this.snap = true;
    this._newModel();
    initBotSpecial(this);
    initBotSlide(this);
    this.reset(0, 0, 0, 0);
  }

  _newModel() {
    if (this.model) this.game.scene.remove(this.model.root);
    this.model = buildSoldier(this.game.MM, { team: this.team, gaitClips: botGaitClips });
    // team look: the soldier's per-instance team tint (setTeam when a pooled Bot changes team)
    this.model.root.scale.setScalar(0.95);
    this.game.scene.add(this.model.root);
    // hit volumes are bone-attached boxes with their bounding boxes already padded by the model
  }

  reset(x, y, z, yaw, diff) {
    if (this.model.dead) this.model.revive();
    const b = this.body;
    b.x = x; b.y = y; b.z = z; b.vx = b.vy = b.vz = 0; b.onGround = false; b.h = PLAYER.height;
    this.yaw = yaw; this.pitch = 0;
    this.hp = 100; this.alive = true; this.stunT = 0; this.life++;
    if (diff) this.diff = diff;
    for (const k of Object.keys(this.weapons)) this.weapons[k].reset();
    resetBotSpecial(this);
    this.current = startGun(this); this.model.setGun(this.current);
    this.heldFrag = null; this.hurtSlow = this.passStress = this.concussion = 0;
    this.wadeKind = 'none'; this._wadeDist = 0;
    this.grenades = this.diff.grenades;
    this.nadeCd = rand(3, 7);
    this.path = null; this.pi = 0; this.pathWant = null;
    this.yieldT = rand(0, 1 / AI_TEAM.yieldHz); this.animAcc = 0;
    this.switchCd = 0;
    this.crouching = false; this.crouchT = 0; this.crouchEase = null; this.realSway = null; this.lean = 0; this.leanOff = { x: 0, y: 0, z: 0 };
    this.movePose = { lean: 0, kind: '', vaultPhase: 0, grip: {}, tuck: 0, plant: 0, swing: 0 };
    this.lastMoveCode = NEUTRAL_MOVE; this.moveBlended = false;
    applyReload(this);
    resetBotSlide(this);
    this.senses.reset(); this.brain.reset(); this.gun.reset();
    if (this.moveView) this.moveView.world = null;
    this.escapeUntil = 0; this.vaultState = null; this.vaultReadyAt = 0;
    this.stuckT = 0; this.stuckN = 0; this.sx = x; this.sz = z;
    this.stuckLongT = 0; this.sx3 = x; this.sz3 = z; this.badDest = null; this.badDestUntil = 0;
    this.stepDist = 0; b.stair = b.support = null; b.gradeX = b.gradeZ = 0;
    this.flinch = 0; this.recoil = 0;
    this.spawnT = this.game.time || 0; // when this life started (bot_roles.js push, bot_search.js)
    this.target = null; this.snap = true;
    this.model.update(0, 0, 0, yaw, 0, true);
    followHeight(this.groundView, y, false, 0);
    // both ends of this round, for searching when nothing has been seen or heard (bot_search.js)
    noteSpawn(this, x, z);
    this.model.root.position.set(x, y, z);
    this.model.root.updateMatrixWorld(true);
  }

  // the combatant this one fights: its focus (senses.focusId, chosen by bot_target.js pickFocus), else the
  // nearest living enemy (bot_team.js fallbackFoe); null when it has no enemy at all
  get foe() {
    const S = this.senses;
    if (S.focusId && S.focus.ent) return S.focus.ent;
    const c = fallbackFoe(this);
    return c ? c.ent : null;
  }
  get foeId() {
    const S = this.senses;
    if (S.focusId) return S.focusId;
    const c = fallbackFoe(this);
    return c ? c.id : 0;
  }

  // team look of a pooled soldier (0 blue, 1 red, -1 none)
  setTeam(team) { this.team = team; if (this.model.setTeam) this.model.setTeam(team); }

  eye(out) {
    const o = this.leanOff;
    return out.set(this.body.x + (o ? o.x : 0), posedBase(this) + lerp(AI.eyeStand, AI.eyeCrouch, this.crouchT) * (this.shrinkEye || 1) + (o ? o.y : 0), this.body.z + (o ? o.z : 0));
  }
  chest(out) { return out.set(this.body.x + this.leanOff.x * LEAN_MOVE.chestShare, posedBase(this) + lerp(1.2, 0.8, this.crouchT), this.body.z + this.leanOff.z * LEAN_MOVE.chestShare); }
  head(out) { return this.eye(out).setY(out.y + 0.05); }
  isBackTo(player) {
    const dx = player.body.x - this.body.x, dz = player.body.z - this.body.z;
    const d = length2(dx, dz) || 1;
    return (-Math.sin(this.yaw) * dx - Math.cos(this.yaw) * dz) / d > 0.25;
  }

  // Ray vs the soldier's bone-attached hit volumes. Returns { t, zone, point } or null.
  raycast(ox, oy, oz, dx, dy, dz, maxT, out) { return raycastSoldier(this, ox, oy, oz, dx, dy, dz, maxT, out); }

  // shooterId: the combatant that fired (the local player when absent)
  damage(amount, zone, point, weaponId, lethal, shooterId, leg, pressure, source, q) {
    if (!this.alive) return;
    noteHit(this, amount, zone, point, weaponId, shooterId); // directional hit reaction; remembered for the death
    if (this.remote) {
      // the other player owns their own health: tell them what landed and let their state messages confirm it
      const g = this.game, s = shooterId === undefined ? g.myId : shooterId, sc = g.roster.get(s);
      const pb = source || (sc && sc.ent ? sc.ent.body : g.player.body);
      this.flinch = 1;
      this.lastHit = { weapon: weaponId, head: zone === 'head' || !!lethal, lethal: !!lethal };
      // vt: the moment of their life this avatar shows (server time, net_sync.js renderTs), r: round;
      // they refuse stale hits (net_sync.js acceptHit). v / s / l: victim, shooter, victim's life (team play)
      g.net.send({ t: 'hit', q, v: this.id, s, l: this.life, dmg: Math.round(amount * 10) / 10, w: weaponId, limb: zone === 'limb' || undefined, leg: leg || undefined, pressure, head: zone === 'head', lethal: !!lethal, x: Math.round(pb.x * 10) / 10, z: Math.round(pb.z * 10) / 10, vt: g.netSync.renderTs(this), r: g.mode === 'duel' ? g.round : undefined });
      return;
    }
    if (this.coopTaken) amount *= this.coopTaken; // Co-op Survival: a tough leader, soft first waves (mode_coop.js)
    this.hp -= amount;
    this.flinch = 1;
    hitResponse(this, amount, zone, leg, false);
    this.senses.hurt(shooterId);
    huntHurt(this, shooterId, weaponId); // a round from a drone: look up, cover from above
    if (this.hp > 0) return;
    this.die(weaponId, lethal, this._pushFrom(shooterId));
    // a combatant this client owns died: the mode decides (team play: tell everyone, respawn later)
    const c = this.game.roster.get(this.id);
    if (!this.game.mp && this.game.mode === 'duel' && (weaponId === 'fall' || shooterId === this.id))
      this.game.endRound('player', { weapon:weaponId });
    if (c && this.game.onOwnedDeath) this.game.onOwnedDeath(c, { by: shooterId || 0, weapon: weaponId, head: zone === 'head' || !!lethal, lethal: !!lethal });
  }

  // the direction a body falls when shooter (id) killed it: away from them (null: away from its foe)
  _pushFrom(shooterId) {
    const c = shooterId ? this.game.roster.get(shooterId) : null, b = this.body;
    return c && c.ent && c.ent !== this ? { x: b.x - c.ent.body.x, z: b.z - c.ent.body.z } : null;
  }

  // a puppet's owner respawned it (a new life in its state): stand up where the state says, no blending
  revive(d) {
    if (this.model.dead) this.model.revive();
    const b = this.body;
    followHeight(this.groundView, d.y, false, 0);
    b.x = d.x; b.y = d.y; b.z = d.z; b.vx = b.vy = b.vz = 0;
    this.yaw = d.yaw; this.pitch = d.pitch || 0;
    this.alive = true; this.hp = d.hp; this.flinch = 0; this.recoil = 0; this.snap = true;
    this.lastMoveCode = -1; this.movePose.kind = '';
    applyReload(this);
    this.game.netSync.resetPuppet(this, true); // same sender: its link estimate stays
  }

  // The body collapses away from the shooter (or along `dir`, a world XZ push) and stays down until reset.
  die(weaponId, lethal, dir) {
    this.alive = false; this.hp = 0;
    const b = this.body, f = this.foe, pl = f ? f.body : null;
    const push = deathDir(this, dir || (pl ? { x: b.x - pl.x, z: b.z - pl.z } : { x: Math.sin(this.yaw), z: Math.cos(this.yaw) }));
    this.model.root.updateMatrixWorld(true);
    this.model.die(push, this._corpseEnv(), deathInfo(this, weaponId));
    stopFoeGun(this);
    groundScout(this);
    this.path = null; this.pathWant = null;
  }

  // Floor / wall probes the collapsing body uses to land on the floor and avoid folding into walls.
  _corpseEnv() {
    const phys = this.game.physics;
    if (this._env?.physics === phys) return this._env;
    const hit = {};
    this._env = {
      physics: phys, contacts: this.game.fx?.contacts,
      onRest: (rd, p, q) => {
        const g = this.game;
        if (!g.tdm?.online || !g.net.open || restOwner(this.id,g.net.hostId,g.net.roster) !== g.net.me) return;
        g.net.send({t:'rest', m:g.tdm.id, v:this.id, l:this.life, pose:packRest(rd.pos,p,q)});
      },
      floorAt: (x, y, z) => (phys.raycast(x, y + 0.7, z, 0, -1, 0, 4, hit) ? y + 0.7 - hit.t : -Infinity),
      clear: (x, y, z, dx, dz, max) => {
        const l = length2(dx, dz) || 1;
        return phys.raycast(x, y, z, dx / l, 0, dz / l, max, hit) ? hit.t : max;
      },
      // the map's boxes within r of a point (the ragdoll collides with them)
      solidsNear: (x, y, z, r, out) => {
        out.length = 0;
        for (const c of phys.solids) if (c.maxX > x - r && c.minX < x + r && c.maxY > y - r && c.minY < y + r && c.maxZ > z - r && c.minZ < z + r) out.push(c);
        return out;
      },
    };
    return this._env;
  }

  _ragdoll(dt) {
    const t = animDt(this, dt, this._lod());
    if (t < 0) return;
    const t0 = clock();
    this.model.updateDead(t);
    this._animMs(t0);
  }

  _lod() { const sq = this.game.squad; return sq && sq.lod; }
  _animMs(t0) { const sq = this.game.squad; if (sq && sq.addAnim) sq.addAnim(clock() - t0); }

  // the soldier's model: position, pose (every other frame when far and out of view, bot_lod.js), flinch
  _pose(dt, crouch) {
    const m = this.model, b = this.body;
    const view = this.groundView, phys = this.game.physics;
    // The probes below read the step height from the physics scratch (config_move MV): passing it as an
    // argument costs a heap number on every bot, every frame.
    if (phys) phys.mv[MV.STEP] = PLAYER.stepHeight;
    if (this.remote && b.onGround && phys?.supportBelowStep)
      phys.setSupport(view, phys.supportBelowStep(b), b);
    const target = b.onGround && phys?.viewTargetStep ? phys.viewTargetStep(b, this.remote ? view : b) : b.y;
    const flight = b.onGround ? (this.remote ? view.stair : b.stair) : null;
    view.stair = flight;
    this.movePose.stair = onFlight(flight, b.x, b.z) && !this.sliding ? flight : null;
    view.feet = b.y; view.dt = dt; view.target = target;
    // the frame a vault or a mantle ends, the support under the capsule is still the one it left: following it
    // pulled the model a hand's width into the ledge for a few frames (move.kind is last frame's here)
    followHeightInto(view, b.onGround && !this.movePose.kind);
    m.root.position.set(b.x, view.y, b.z);
    const t = animDt(this, dt, this._lod());
    const t0 = clock();
    if (t < 0) {
      // Carry the last sampled pose with the moving capsule between animation ticks (hit volumes read
      // the bone matrices before the next render). Counted as animation time.
      m.root.rotation.y = this.yaw;
      m.root.updateMatrixWorld(true);
      this._animMs(t0);
      return;
    }
    handling(this); // shots, reload and throws as others see them (soldier_glue.js)
    const move = this.movePose;
    move.stairDrop = flight && !this.sliding ? stairHipDrop(flight, b, view.y-target, m.root.scale.x) : 0;
    if (!this.remote) {
      const vault = this.vaultState;
      if (vault?.active && !move.kind)
        gripSurface(this.game.physics.solids, b, this.yaw, vault.phase, vault.kind, move.grip);
      move.kind = vault?.active ? vault.kind : '';
      move.vaultPhase = vault?.active ? vault.phase : 0;
    }
    move.lean = this.lean;
    if (move.lean) {
      const ai = !this.remote || this.game.roster?.get(this.id)?.kind === 'bot';
      move.eyeHeight = lerp(ai ? AI.eyeStand : PLAYER.eye, ai ? AI.eyeCrouch : PLAYER.crouchEye, this.crouchT) * (this.shrinkEye || 1);
    }
    m.update(t, b.vx, b.vz, this.yaw, this.pitch, b.onGround, crouch, this.slide || 0, move);
    m.torso.rotation.x -= this.recoil * 0.05; // hits: model.hit (directional), not a fixed flinch
    m.root.updateMatrixWorld(true);
    this._animMs(t0);
  }

  // ------------------------------------------------------------------ remote human
  // the state comes already interpolated from their snapshots, a little in the past (net_sync.js)
  _remote(dt) {
    const g = this.game, b = this.body, t = g.netSync.frame(this);
    this.target = t;
    this.flinch = damp(this.flinch, 0, 8, dt);
    this.recoil = damp(this.recoil, 0, 14, dt);
    if (t) {
      const prevX = b.x, prevZ = b.z, hadPos = !this.snap;
      b.x = t.x; b.y = t.y; b.z = t.z; this.yaw = t.yaw; this.pitch = t.pitch; this.snap = false;
      b.vx = t.vx; b.vz = t.vz; b.onGround = !!t.g;
      if (hadPos && b.onGround) {
        const w = wadeQuery(g.fx?.water, g.mapKey, g.weather?.grid, b.x, b.y, b.z, _remoteWade);
        this.wadeKind = w.kind;
        stepWadeWake(this, length2(b.x - prevX, b.z - prevZ), b.vx, b.vz, w, g.fx);
      } else { this.wadeKind = 'none'; }
      if (t.w !== this.current && this.model.guns[t.w]) { this.current = t.w; this.model.setGun(t.w); }
      const code = t.mv ?? NEUTRAL_MOVE, move = this.movePose, previous = move.kind;
      if ((code !== this.lastMoveCode || t.mvMix || this.moveBlended) && sampleMove(code, t.mvNext, t.mvMix, move)) {
        this.moveBlended = !!t.mvMix;
        this.lean = move.lean;
        if (move.kind && previous !== move.kind)
          gripSurface(g.physics.solids, b, this.yaw, move.vaultPhase, move.kind, move.grip);
        this.lastMoveCode = code;
      }
      if (this.lean || this.leanOff.x || this.leanOff.z) {
        const side = LEAN_MOVE.dist * this.lean;
        this.leanOff.x = Math.cos(this.yaw) * side; this.leanOff.z = -Math.sin(this.yaw) * side;
        this.leanOff.y = -LEAN_MOVE.drop * Math.abs(this.lean);
      }
      remoteHp(this, t.hp);
    }
    applyReload(this, t?.rl);
    const crouch = remoteSlide(this, dt, t ? t.fx | 0 : 0);
    this._pose(dt, crouch);
    b.stair = this.groundView.stair;
    footsteps(this, dt);
    updateRemoteGun(this, dt, t ? t.fx | 0 : 0);
  }

  // ------------------------------------------------------------------ brain
  // Senses -> goal choice (bot_brain.js) -> movement; aim and fire (bot_aim.js). Not used for a puppet.
  update(dt) {
    const b = this.body;
    if (!this.alive) { this._ragdoll(dt); return; }
    if (this.remote) { this._remote(dt); return; }
    if (this.switchCd > 0) this.switchCd -= dt;
    if (this.nadeCd > 0) this.nadeCd -= dt;
    this.flinch = damp(this.flinch, 0, 8, dt);
    this.recoil = damp(this.recoil, 0, 14, dt);

    this.senses.update(dt);
    huntUpdate(this, dt); // enemy drones: seen, heard, engaged (src/bot_dronehunt.js)
    if (this.piloting) {
      flyScout(this, dt);
      b.vx = b.vz = 0;
      b.vy -= PLAYER.gravity * dt;
      this.game.physics.mv[MV.DT] = dt; this.game.physics.mv[MV.STEP] = PLAYER.stepHeight;
      this.game.physics.moveScratch(b);
      this.crouching = true; b.h = PLAYER.crouchHeight;
      this.crouchT = damp(this.crouchT, 1, AI.crouchRate, dt);
      this._pose(dt, this.crouchT);
      return;
    }
    stepBotFrag(this);
    this.hurtSlow = Math.max(0, this.hurtSlow - dt);
    this.passStress = Math.max(0, this.passStress - dt);
    this.brain.update(dt);
    pumpPath(this);
    if ((this.yieldT -= dt) <= 0) { this.yieldT = 1 / AI_TEAM.yieldHz; yieldWay(this); }
    this.gun.aim(dt);
    if (this.game.specials) this.game.specials.botThink(this, dt);
    this.gun.fire(dt);
    b.landSpeed = 0;
    moveBot(this, dt);
    if (b.landSpeed && this.game.state === 'live') {
      const damage = landingLoss(this.game, b);
      if (damage) this.damage(damage, 'limb', null, 'fall', false, 0, true);
      if (!this.alive) return;
    }
    if (this.stunT > 0) { this.stunT = Math.max(0, this.stunT - dt); b.vx = 0; b.vz = 0; }
    unstick(this, dt);
    footsteps(this, dt);
    if (!Number.isFinite(b.x + b.y + b.z + this.yaw + this.pitch)) recover(this);
    this._pose(dt, this.crouchT);
    updateFoeGun(this, dt);
  }

  // srcId: who made the sound (game.noise); the senses ignore its own and its teammates' sounds
  hear(x, y, z, loudness, srcId) {
    if (!this.alive || this.remote) return;
    huntHear(this, x, y, z, srcId); // a drone's gun gives the drone away
    this.senses.hear(x, y, z, loudness, srcId);
  }

  // Structured audio event hook (AUDIO worker integration): { kind, x, y, z, loudness?, srcId? }
  onAudioEvent(ev) {
    return this.alive && !this.remote ? this.senses.onAudioEvent(ev) : false;
  }

  // a path to a nav node (queued a frame or more on the large maps: bot_move.js); true when there is one
  _setPath(node) { return setPath(this, node); }
};
