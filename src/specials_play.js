// Runtime for the three specials. Reducers stay pure; this file owns slots, draws, hits and net fields.
// Poses ride `st` (sg / sd / ss). Adjudication rides `hit`. No new relay message.
// The effects themselves live in src/specials_play_{grapple,drone,shrink,net,view,fx}.js. Every method here
// is a thin delegation, because the game, the HUD painter, the bots and the tests reach for these names.
import * as THREE from 'three';
import { createGrapple } from './special_grapple.js';
import { createDrone } from './special_drone.js';
import { createStock, stockFull } from './drone_stock.js';
import { droneTune } from './drone_rules.js';
import { createDroneAlertHud } from './drone_alert_hud.js';
import { droneNote } from './drone_alerts.js';
import { droneHitFeedback } from './drone_down.js';
import { comfortProfile } from './camera_comfort.js';
import { DRONE_COMFORT } from './config_drone_sortie.js';
import { createShrink } from './special_shrink.js';
import { WeaponState } from './weapon_state.js';
import { allowSpecials, fallSafe as guardUp, isSpecial } from './specials_logic.js';
import { createDroneWorld } from './drone_world.js';
import { createSpecialsDraw } from './specials_draw.js';
import { createSpecialsHud } from './specials_hud.js';
import { shrinkHeld, thinkSpecials } from './bot_specials.js';
import {
  ONE, aimBot, applyFactors, eyeBot, floorBelow, keepPose, muzzleOf, noteBeam, pointOf, popFx, teamOf, tone,
} from './specials_play_fx.js';
import {
  applyRopeDv, botGrapple, fillGrapple, hookHit, hooked, moveYank, playRopeTones, pullRope, remoteYanks, vaultHint, yank,
} from './specials_play_grapple.js';
import { droneEvents, droneHum, markTarget, splash, stepDrone } from './specials_play_drone.js';
import { beamFrom, pingBeam, roomFor, stepShrink } from './specials_play_shrink.js';
import {
  dealtMul, divingNear, dronePose, hurtDrone, netFields, onNetHit, readState, sendHit, splashOkFromLastPose,
} from './specials_play_net.js';
import { alignMuzzle, hideAll, scales, stepFrame, touch } from './specials_play_view.js';
import { acceptDrop, bombHit, tagBomb } from './dronebomb_play.js';

function recRope() { return { on: false, taut: false, len: 0, a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 0 } }; }
function recBeam() { return { on: false, phase: 0, a: { x: 0, y: 0, z: 0 }, b: { x: 0, y: 0, z: 0 } }; }
function recDrone() { return { on: false, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, team: 0, bomb: false }; }

export class Specials {
  constructor(game) {
    this.g = game;
    this.slots = new Map();
    this.remote = new Map();
    this._poses = new Map();
    this._yanked = new Map();
    this._did = new Set();
    this._beam = new Set();
    this._beamAt = new Map();
    this._phit = {};
    this._v = new THREE.Vector3();
    this._hitPt = new THREE.Vector3();
    this._aim = { x: 0, y: 0, z: -1 };
    this._eye = { x: 0, y: 0, z: 0 };
    this._pilot = { x: 0, y: 0, z: 0 };
    this._pos = { x: 0, y: 0, z: 0 };
    this._vel = { x: 0, y: 0, z: 0 };
    this._origin = { x: 0, y: 0, z: 0 };
    this._tgt = { id: 0, ally: true, x: 0, y: 0, z: 0, dist: 0 };
    this.ropeDv = { x: 0, y: 0, z: 0 };
    this._near = false;
    this._pendingDmg = 0;
    this._lookYaw = 0;
    this._lookPitch = 0;
    this._ropes = Array.from({ length: 8 }, recRope);
    this._beams = Array.from({ length: 8 }, recBeam);
    this._drones = Array.from({ length: 6 }, recDrone);
    this._view = { ropes: this._ropes, beams: this._beams, drones: this._drones, static: 0, marks: [] };
    this._fpRope = -1; this._fpBeam = -1;
    this._markTmp = [];
    this._markPool = [];
    this._hudInfo = {grapple:{hint:''},marks:this._markTmp};
    this.stock = createStock(() => stockFull(droneTune(this.g).drone.perMatch)); // drones per match of this page's player and bots (src/drone_stock.js)
    this._gin = {};
    this._din = {};
    this._sin = { roomToGrow: null };
    this.draw = game.scene ? createSpecialsDraw(game.scene) : null;
    this.hud = createSpecialsHud(typeof document !== 'undefined' ? document : null);
    this.alert = createDroneAlertHud(typeof document !== 'undefined' ? document : null); // the sorties' warning line
    this._comfort = {};
    if (game.roster) game.roster.specials = this;
    this._ray = (ox, oy, oz, dx, dy, dz, max, hit) => game.physics.raycast(ox, oy, oz, dx, dy, dz, max, hit);
    this._world = createDroneWorld(game);
    this._sweep = this._world.sweep;
    this._unstick = this._world.unstick;
  }

  // menu or match end (main.js calls it every frame there): the match is over, so every stock is full again
  hide() { hideAll(this); this.stock.reset(); }
  // ent (optional): a Capture the Flag carrier may not use a special (src/ctf_carrier.js)
  allowed(ent) {
    if (ent && ent.ctfCarrier) return false;
    const g = this.g;
    const rules = (g.tdm && g.tdm.rules) || (g.lobby && g.lobby.rules) || null;
    return allowSpecials(rules);
  }
  claims(id) { return isSpecial(id); }
  // a remote combatant's drone is up on this page (its last state carried a pose): it cannot take a flag
  remoteFlying(id) { const r = this.remote.get(id); return !!(r && r.sd); }
  fallSafe() {
    const s = this.slots.get(this._id(this.g.player));
    return !!(s && guardUp(s.grapple.fallGuard));
  }
  stats() { return this.draw ? this.draw.cost : { ropes: 0, drones: 0, beams: 0, segments: 0 }; }
  cheap() {
    const q = this.g.qualityLevel;
    return q === 'low' || q === 'tablet' || q === 'medium' || !!this.g.touchMode;
  }

  // a combatant left the room: drop its slot, remote state and last drone pose
  forget(id) {
    this.slots.delete(id); this.remote.delete(id); this._poses.delete(id); this.stock?.forget(id);
    // the drone grenade's per-shooter memo: a player who rejoins under the same id counts flights from 1 again
    if (this._bombs) this._bombs.delete(id);
    if (this._pendDrops) this._pendDrops.delete(id);
  }

  _id(ent) { return ent === this.g.player ? this.g.myId : ent.id; }

  slot(ent) {
    const id = this._id(ent);
    let s = this.slots.get(id);
    if (!s || s.life !== ent.life) {
      s = { life: ent.life, grapple: createGrapple(), drone: createDrone(droneTune(this.g)), shrink: createShrink(), beamUntil: 0, blastUntil:-1,blast:null,beamFrame: -1, beamTip: new THREE.Vector3(), factors: ONE };
      this.slots.set(id, s);
    }
    return s;
  }

  // ---- player frame (called from player.js) --------------------------------
  prePlayer(player, input, dt, settings) {
    const s = this.slot(player);
    if (player.stunT > 0) player.stunT = Math.max(0, player.stunT - dt);
    this._applyF(player, s.factors);
    if (!player.alive) {
      if (s.drone.phase !== 'idle') { this.stock.death(this._id(player), s.drone.phase); s.drone = createDrone(droneTune(this.g)); } // killed at the controls: lost
      player.pilotLocked = false;
      if (input.setFlyMode) input.setFlyMode(false);
      return;
    }
    if (s.drone.phase !== 'idle' || s.drone.cooldown>0 || s.drone.marks.length || (this.g.arsenal && this.g.arsenal.current === 'drone')) this._stepDrone(player, s, input, dt, settings);
    player.pilotLocked = s.drone.phase !== 'idle';
  }

  pull(player, input, dt) { pullRope(this, player, input, dt); }
  applyRope(player) { applyRopeDv(this, player); }
  afterVault(player) { vaultHint(this, player); }

  // ---- after the squad (beams, draw, touch labels) -------------------------
  step(dt) { stepFrame(this, dt); }

  feedActive() {
    const phase=this.slots.get(this.g.myId)?.drone.phase;
    return phase==='flying'||phase==='diving';
  }

  applyCamera(cam, settings) {
    const p = this.g.player;
    const s = p && this.slots.get(this._id(p));
    if (this._holdCam || !s || (s.drone.phase!=='flying' && s.drone.phase!=='diving')) return false;
    const c = s.drone.cam;
    cam.position.set(c.x, c.y, c.z);
    // a sortie banks and widens the view with speed, as much as the player's Camera movement setting allows
    const k = droneTune(this.g).warn ? DRONE_COMFORT[comfortProfile(settings, !!this.g.touchMode, this._comfort).id] : null;
    cam.rotation.set(c.pitch, c.yaw, (c.roll || 0) * (k ? k.roll : 1), 'YXZ');
    const fov = (settings.fov || 80) + (c.fov || 0) * (k ? k.fov : 1);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    return true;
  }

  // ---- bots ----------------------------------------------------------------
  botThink(bot, dt) { thinkSpecials(bot, dt); }

  botFire(bot, dt) {
    const id = bot.current;
    if (id === 'drone' && bot.piloting) return true;
    if (isSpecial(id) && !this.allowed(bot)) {
      bot.current = 'ar';
      if (bot.model && bot.model.setGun) bot.model.setGun('ar');
      return true;
    }
    const s = this.slot(bot);
    const rope = s.grapple.phase !== 'idle';
    if (id !== 'grapple' && id !== 'shrink' && !rope) return false;
    if (!bot.weapons[id] && isSpecial(id)) bot.weapons[id] = new WeaponState(id);
    if (id === 'grapple' || rope) this._botGrapple(bot, s, dt || 0);
    if (id === 'shrink' && shrinkHeld(bot)) this._beamFrom(bot, bot.id, (bot.game.time || 0) * 3);
    return id === 'grapple' || id === 'shrink';
  }

  // ---- damage and net ------------------------------------------------------
  dealtMul(shooterId) { return dealtMul(this, shooterId); }
  hurtDrone(pilotId, dmg, weapon = 'drone', shooterId) { hurtDrone(this, pilotId, dmg, weapon, shooterId); }
  droneNote(kind) { droneNote(this, kind); }
  droneHit(point, dmg) { droneHitFeedback(this.g, point, dmg); }
  splashOkFromLastPose(d) { return splashOkFromLastPose(this, d); }
  dronePose(id) { return dronePose(this, id); }
  // the drone of an enemy of `id` that dives within r metres of a body, or null (src/bot_escape.js)
  divingNear(id, body, r) { return divingNear(this, id, body, r); }
  onNetHit(d) { onNetHit(this, d); }
  netFields(ent, out) { return netFields(this, ent, out); }
  readState(ent, d) { readState(this, ent, d); }
  acceptDrop(d, s, retry) { return acceptDrop(this, d, s, retry); }
  bombCopy(n) { tagBomb(this, n, false); }
  bombHit(d) { return bombHit(this, d); }

  // ---- internals (one delegation per effect) -------------------------------
  _applyF(ent, f) { applyFactors(ent, f); }

  _stepDrone(player, s, input, dt, settings) { stepDrone(this, player, s, input, dt, settings); }
  _droneEvents(events, ownerId) { droneEvents(this, events, ownerId); }
  _splash(ownerId, at) { splash(this, ownerId, at); }
  _markTarget(pos, yaw, pitch, ownerId) { return markTarget(this, pos, yaw, pitch, ownerId); }
  _hum(player) { droneHum(this, player); }

  _fillGrapple(gin, ent, input, fire, blocked) { fillGrapple(this, gin, ent, input, fire, blocked); }
  _hookHit(ent) { return hookHit(this, ent); }
  _hooked(ent) { return hooked(this, ent); }
  _yank(shooter, shooterId, out) { yank(this, shooter, shooterId, out); }
  _moveYank(victim, shooter, dt) { moveYank(this, victim, shooter, dt); }
  _botGrapple(bot, s, dt) { botGrapple(this, bot, s, dt); }
  _remoteYanks(dt) { remoteYanks(this, dt); }
  _tones(events, body) { playRopeTones(this, events, body); }

  _stepShrink(ent, dt) { stepShrink(this, ent, dt); }
  _room(ent) { return roomFor(this, ent); }
  _beamFrom(ent, id, wobble) { beamFrom(this, ent, id, wobble); }
  _pingBeam(c, shooterId) { pingBeam(this, c, shooterId); }

  _send(c, dmg, weapon, shooterId, extra) { sendHit(this, c, dmg, weapon, shooterId, extra); }

  alignMuzzle() { alignMuzzle(this); }
  _touch(player) { touch(this, player); }
  _scales() { scales(this); }

  _muzzle(ent, out) { return muzzleOf(this, ent, out); }
  _pop(pos, blast, shrink) { popFx(this, pos, blast, shrink); }
  _noteBeam(ax, ay, az, bx, by, bz) { return noteBeam(this, ax, ay, az, bx, by, bz); }
  _tone(o) { tone(this, o); }
  _point(ent) { return pointOf(this, ent); }
  _floor(x, y, z) { return floorBelow(this, x, y, z); }
  _keepPose(id, pos) { keepPose(this, id, pos); }
  _team(id) { return teamOf(this, id); }
  _aimBot(ent) { return aimBot(this, ent); }
  _eyeBot(ent) { return eyeBot(this, ent); }
}
