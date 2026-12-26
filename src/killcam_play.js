// The kill replay, owned by Game as game.killcam (src/main.js):
//   tick(dt)              every frame: records while a team match runs (src/killcam_record.js), grows the
//                         stand-ins (src/killcam_cast.js), steps a playing replay (effects, skip, its end)
//   begin(k, respawnAt)   the local player died (src/mode_tdm_life.js _tdmDied; k the 'kill' { v, s, w }):
//                         plays when the settings, the host and the mode allow and it fits before respawnAt
//   applyCamera(cam, dt)  render: the killer's view at the replay time, the stand-ins posed; false when idle
//   restore()             after the frame's draw: live soldiers shown again, stand-ins hidden
//   stop()                ends it (skip, respawn, weapon picker, round or match end, leaving the match)
// The duel (KILLCAM.duel): a round lost to a kill shows a short replay inside the round end
//   duelDeath(info)       the local player was killed: s the round end would grow by for the replay (0: none)
//   duelBegin()           the round ended as lost with that growth granted: the replay plays; any key or tap skips
//   duelDrop()            it is not shown after all
// The live game never pauses: everything else keeps running and scoring underneath.
import { KILLCAM } from './config_killcam.js';
import { KillcamRecorder } from './killcam_record.js';
import { KillcamCast } from './killcam_cast.js';
import { buildSoldier } from './soldier.js';
import { botGaitClips } from './bot_pose.js';
import { KillcamHud } from './killcam_hud.js';
import { KillcamFx } from './killcam_fx.js';
import { KillcamQuiet } from './killcam_quiet.js';
import { KillcamMarks } from './killcam_marks.js';
import { KillcamFlags } from './killcam_flags.js';
import { closeUpSpot } from './killcam_shot.js';
import { isReducedMotionSetting } from './access_motion.js';
import { poseAt, slotOf, oldestT, lastSeenIn, itemsAt, evField, EVF, EV_SHOT, POSE, F_ALIVE, F_DRONE, F_FLAG } from './killcam_ring.js';
import { killcamOn, duelReplayOn, planDuelReplay, clipDuel, planReplay, clipLead, replayClock, lookAngles, aimMix, lockWeight, shotWeight, replayFov, framedFov, zoomWeight, cutWeight, zoomFov, weaponName } from './killcam_plan.js';
import { deathKind } from './death_report.js';
import { formatKey } from './keybind_text.js';
import { WEAPONS, RULES } from './config.js';
import { t } from './menu_text.js';
import { weaponName as weaponText } from './text_data.js';
import { faceOf } from './soldier_look.js';
import { KIT } from './soldier_look_config.js';

// Who a recorded combatant is to look at: the face and kit of its live soldier, or (the local player, who has no
// body of its own) the face every other page gives that id.
export function manOf(roster, id) {
  const c = roster && roster.get ? roster.get(id) : null, st = c && c.ent && c.ent.model && c.ent.model.state;
  return st && Number.isInteger(st.face) ? { face: st.face, kind: KIT.kinds[st.kind] || null } : { face: faceOf(id), kind: null };
}

const MATCH_STATES = new Set(['countdown', 'live']), DUEL_STATES = new Set(['countdown', 'live', 'roundEnd']);
// one replay stand-in: a soldier from the shared materials, as the bots (src/killcam_cast.js)
const standIn = (mm) => buildSoldier(mm, { team: -1, gaitClips: botGaitClips });
const pose = () => Object.fromEntries(POSE.map((k) => [k, 0]));
// the caption's weapon in the page's language (src/text_data.js); a frag's kills carry the id 'grenade'
const shownWeapon = (id) => (id === 'grenade' ? t('kcFrag') : typeof id === 'string' && Object.hasOwn(WEAPONS, id) ? weaponText(WEAPONS[id]) : weaponName(id));

export class Killcam {
  constructor(game, cfg = KILLCAM) {
    this.g = game; this.cfg = cfg;
    this.rec = new KillcamRecorder(game, cfg);
    this.cast = new KillcamCast(game, standIn);
    this.hud = new KillcamHud(() => this.stop(), () => this.skip());
    this.quiet = new KillcamQuiet(game);
    this.fx = new KillcamFx(game, this.rec, this.quiet, cfg);
    this.marks = new KillcamMarks(cfg);
    this.flags = new KillcamFlags();
    this._hideOne = (m) => this.cast.hideOne(m);
    this.play = null; this.posed = false; this.matchKey = null;
    this._k = pose(); this._v = pose(); this._a = pose();
    this._spot = { x: 0, y: 0, z: 0 }; this._chest = { x: 0, y: 0, z: 0 };
    this._los = (ax, ay, az, bx, by, bz) => game.physics.los(ax, ay, az, bx, by, bz);
    this._aim = { yaw: 0, pitch: 0 }; this._tgt = { yaw: 0, pitch: 0 }; this._best = { w: 0, yaw: 0, pitch: 0 };
    this.duelKey = null; this.pending = null; this._keys = false;
    this._any = (e) => { if (!e.repeat) this.skip(); }; // the duel's skip: any key, click or tap
  }

  get playing() { return !!this.play; }

  enabled() {
    const g = this.g, rules = (g.lobby && g.lobby.rules) || (g.tdm && g.tdm.rules);
    return killcamOn(g.settings, rules, g.mode, this.cfg);
  }

  tick(dt) {
    const g = this.g;
    if (g.mode === 'duel' && this.cfg.duel === true) { this._tickDuel(dt); return; }
    if (!MATCH_STATES.has(g.state) || !g.tdm || !g.roster) { if (this.play) this.stop(); return; }
    if (g.tdm.id !== this.matchKey) { this.matchKey = g.tdm.id; this.rec.reset(); }
    if (!this.enabled()) { if (this.play) this.stop(); return; }
    this.rec.attach(g.fx);
    this.quiet.install(g.fx, g.trails);
    this.rec.tick();
    this.cast.grow(Math.min(this.cfg.slots, g.roster.list.length));
    if (this.play) this._step(dt);
  }

  // the duel's frame: the history is one round's (the players are moved to their spawns between rounds)
  _tickDuel(dt) {
    const g = this.g;
    if (!DUEL_STATES.has(g.state) || !g.roster || !duelReplayOn(g.settings, this.cfg)) { this.duelKey = this.pending = null; if (this.play) this.stop(); return; }
    if (g.round !== this.duelKey) { this.duelKey = g.round; this.pending = null; if (this.play) this.stop(); this.rec.reset(); }
    this.rec.attach(g.fx);
    this.quiet.install(g.fx, g.trails);
    this.rec.tick();
    this.cast.grow(Math.min(this.cfg.slots, g.roster.list.length));
    if (this.play) this._step(dt);
  }

  // the kill as recorded on this page: null when there is nothing to show (no killer, one this client never drew)
  _kill(k) {
    const g = this.g;
    if (!k || this.cfg.noReplayWeapons.includes(k.w)) return null;
    const victim = g.roster.localId, info = g.lastHurtInfo || {};
    const kind = deathKind({ weapon: k.w, by: k.s, self: !!info.self }, victim);
    const R = this.rec.ring, t0 = g.time, ks = slotOf(R, k.s), vs = slotOf(R, victim);
    if (ks < 0 || vs < 0 || lastSeenIn(R, ks) < t0 - 1) return null;
    return { kind, victim, t0, ks, vs, have: t0 - oldestT(R) };
  }

  begin(k, respawnAt) {
    const g = this.g, cfg = this.cfg;
    if (this.play) this.stop();
    if (!k || g.state !== 'live' || (g.tdm && g.tdm.over) || !this.enabled()) return false;
    const r = this._kill(k);
    const plan = r && clipLead(planReplay({ on: true, mode: g.mode, kind: r.kind, killer: k.s, victim: r.victim, wait: respawnAt - r.t0 }, cfg), r.have, cfg);
    return plan ? this._start(k, r, plan, false) : false;
  }

  duelDeath(info) {
    const g = this.g, cfg = this.cfg;
    this.pending = null;
    if (g.mode !== 'duel' || !info || !duelReplayOn(g.settings, cfg) || this.duelKey !== g.round) return 0;
    const k = { s: info.by > 0 ? info.by : g.bot ? g.bot.id : 0, w: info.weapon };
    const r = this._kill(k);
    const plan = r && clipDuel(planDuelReplay({ on: true, kind: r.kind, killer: k.s, victim: r.victim, roundEnd: RULES.roundEnd }, cfg), r.have, RULES.roundEnd, cfg);
    if (!plan || !(plan.extra > 0)) return 0; // a replay that needs no extra time has no place in today's round end either: left out
    this.pending = { k, r, plan };
    return plan.extra;
  }

  duelBegin() {
    const p = this.pending;
    this.pending = null;
    if (this.play) this.stop();
    if (!p || this.g.state !== 'roundEnd' || this.duelKey !== this.g.round) return false;
    return this._start(p.k, p.r, p.plan, true);
  }

  duelDrop() { this.pending = null; }

  // r: the kill (_kill), plan: fitted and cut to the history; duel: inside a duel's round end
  _start(k, r, plan, duel) {
    const g = this.g, cfg = this.cfg, R = this.rec.ring, { t0, ks, vs } = r;
    const drone = cfg.droneWeapons.includes(k.w);
    const P = { t0, plan, duel, elapsed: 0, last: -plan.lead, ks, vs, drone, killer: k.s, fell: false, fov: g.settings.fov, wide: g.settings.fov, tight: g.settings.fov,
      cam: { x: 0, y: 0, z: 0 }, base: { yaw: 0, pitch: 0 }, actors: this._actors(ks, vs, drone, t0 - plan.lead) };
    const tk = Math.min(t0, R.t[R.head]); // the newest sample can be a frame older than the hit
    const dist = this._killerView(P, tk) && poseAt(R, vs, tk, this._v) ? Math.hypot(this._v.x - P.cam.x, this._v.y + cfg.chestUp - P.cam.y, this._v.z - P.cam.z) : null;
    P.fov = P.wide = replayFov(g.settings.fov, dist, cfg);
    P.tight = Math.min(P.wide, framedFov(g.settings.fov, dist, cfg));
    this._closeUp(P, dist);
    this.play = P;
    this.cast.attach();
    this.quiet.begin();
    const names = g.tdm && g.tdm.names, who = (names && names.get(k.s)) || null, c = g.roster.get(k.s);
    const killerName = who ? who.n : c ? c.name : '';
    this.hud.show({ name: killerName, weapon: shownWeapon(k.w), dist, touch: !!(g.input && g.input.touch), any: duel, key: formatKey((g.keybinds && g.keybinds.jump) || 'Space') });
    this.marks.show(this.hud.el, killerName);
    if (duel) this._listen(true);
    return true;
  }

  _listen(on) {
    if (on === this._keys || typeof window === 'undefined') return;
    this._keys = on;
    for (const ev of ['keydown', 'pointerdown']) window[on ? 'addEventListener' : 'removeEventListener'](ev, this._any, true);
  }

  // the close-up: a long shot cuts to a camera on the shot line that sees the victim (src/killcam_shot.js);
  // reduced motion cuts instead of zooming; otherwise the zoom from the killer's eye
  _closeUp(P, dist) {
    const g = this.g, cfg = this.cfg, v = this._v, ch = this._chest;
    P.spot = null; P.at = false;
    P.cut = isReducedMotionSetting(g.settings);
    if (dist === null || P.fromDrone || !g.physics || typeof g.physics.los !== 'function') return;
    ch.x = v.x; ch.y = v.y + cfg.chestUp; ch.z = v.z;
    if (!closeUpSpot(P.cam, ch, this._los, cfg, this._spot)) return;
    P.spot = { x: this._spot.x, y: this._spot.y, z: this._spot.z };
    P.cut = true;
    P.tight = framedFov(g.settings.fov, Math.hypot(ch.x - P.spot.x, ch.y - P.spot.y, ch.z - P.spot.z), cfg);
  }

  // one stand-in per combatant recorded since `from`, the killer left out when we look through their eyes
  _actors(ks, vs, drone, from) {
    const R = this.rec.ring, out = [];
    for (let s = 0; s < R.slots && out.length < this.cast.list.length; s++) {
      if (!R.ids[s] || (s === ks && !drone) || lastSeenIn(R, s) < from) continue;
      out.push({ slot: s, team: this.g.roster.teamOf(R.ids[s]), look: manOf(this.g.roster, R.ids[s]), victim: s === vs, killer: s === ks, aliveT: -Infinity, fell: false });
    }
    return out;
  }

  // the killer's eye (or drone) and heading at time t into P.cam / P.base; false when not recorded then
  _killerView(P, t) {
    const k = this._k;
    if (!poseAt(this.rec.ring, P.ks, t, k)) return false;
    const fromDrone = !!(P.drone && (k.flags & F_DRONE));
    P.fromDrone = fromDrone;
    P.cam.x = fromDrone ? k.dx : k.ex; P.cam.y = fromDrone ? k.dy : k.ey; P.cam.z = fromDrone ? k.dz : k.ez;
    P.base.yaw = fromDrone ? k.dyaw : k.yaw; P.base.pitch = fromDrone ? k.dpitch : k.pitch;
    return true;
  }

  _step(dt) {
    const g = this.g, P = this.play, d = g.tdm && g.tdm.dead, inp = g.input;
    P.elapsed += dt;
    if (P.duel) { // the round end is the host's clock: the replay only ever ends itself (a skip is local)
      if (g.state !== 'roundEnd' || P.elapsed >= P.plan.wall) { this.stop(); return; }
      this._replayFx(P);
      return;
    }
    const picking = d && d.hold && (d.hold.held || d.hold.deploy);
    // the jump action's default token: the input layer turns the player's bound jump key into it
    const skip = P.elapsed > this.cfg.skipGuard && inp && ((inp.hit && inp.hit('Space')) || inp.spectateNext);
    if (g.state !== 'live' || !d || g.player.alive || picking || skip || P.elapsed >= P.plan.wall) { this.stop(); return; }
    this._replayFx(P);
  }

  // the recorded shots, blasts and things in flight between the last frame's replay time and this one's
  _replayFx(P) {
    const g = this.g, tRel = replayClock(P.plan, P.elapsed), R = this.rec.ring;
    this.fx.events(R, P.t0 + P.last, P.t0 + tRel, P.killer, g.camera.position);
    this.fx.items(R, P.t0 + tRel, itemsAt);
    P.last = tRel;
  }

  applyCamera(cam, dt) {
    const P = this.play;
    if (!P) return false;
    // the match ended since the last tick (src/mode_tdm_end.js): its end screen is never drawn under a replay frame
    if (this.g.state !== (P.duel ? 'roundEnd' : 'live') || (this.g.tdm && this.g.tdm.over)) { this.stop(); return false; }
    const R = this.rec.ring, tRel = replayClock(P.plan, P.elapsed), t = P.t0 + tRel;
    this._killerView(P, t); // gone from the history: the last view holds
    const z = P.cut ? cutWeight(tRel, this.cfg) : zoomWeight(tRel, this.cfg);
    P.at = !!P.spot && z >= 1;
    if (P.at) { P.cam.x = P.spot.x; P.cam.y = P.spot.y; P.cam.z = P.spot.z; }
    const aim = this._steer(P, t, tRel);
    cam.position.set(P.cam.x, P.cam.y, P.cam.z);
    cam.rotation.set(aim.pitch, aim.yaw, 0, 'YXZ');
    P.fov = zoomFov(P.wide, P.tight, z);
    if (Math.abs(cam.fov - P.fov) > 0.01) { cam.fov = P.fov; cam.updateProjectionMatrix(); }
    this.cast.hideLive();
    if (P.duel) this._hideOne(this.g.arsenal && this.g.arsenal.root); // a duel leaves the fallen player's gun in view
    this.posed = true;
    this.flags.clear();
    for (let i = 0; i < P.actors.length; i++) this._actor(P, i, t, tRel, dt);
    const D = this.g.ctf;
    if (D) this.flags.place(this.g._ctfView, D.st, this._hideOne);
    this._mark(P, cam, t);
    return true;
  }

  // the recorded aim, pulled onto the killer's shots as they fire and onto the victim before the hit
  _steer(P, t, tRel) {
    const cfg = this.cfg, R = this.rec.ring, best = this._best, aim = this._aim;
    best.w = 0;
    for (let n = R.evCount - 1; n >= 0; n--) {
      const k = (R.evHead - n + R.nEvents * 2) % R.nEvents;
      if (evField(R, k, EVF.type) !== EV_SHOT || evField(R, k, EVF.owner) !== P.killer) continue;
      const w = shotWeight(t, evField(R, k, EVF.t), cfg);
      if (w > best.w && lookAngles(evField(R, k, EVF.dx), evField(R, k, EVF.dy), evField(R, k, EVF.dz), this._tgt)) {
        best.w = w; best.yaw = this._tgt.yaw; best.pitch = this._tgt.pitch;
      }
    }
    aimMix(P.base, best, best.w, aim);
    const v = this._v;
    if (poseAt(R, P.vs, Math.min(t, P.t0), v) && lookAngles(v.x - P.cam.x, v.y + cfg.chestUp - P.cam.y, v.z - P.cam.z, this._tgt)) {
      aimMix(aim, this._tgt, P.at ? 1 : lockWeight(tRel, cfg), aim); // a moved camera looks straight at the victim
    }
    return aim;
  }

  _actor(P, i, t, tRel, dt) {
    const a = P.actors[i], p = this._a, victim = a.victim, R = this.rec.ring;
    if (a.killer && !P.fromDrone && !P.at) return; // we are behind the killer's eyes: no body in front of the lens
    if (!poseAt(R, a.slot, victim ? Math.min(t, P.t0) : t, p)) return;
    let falls = victim && tRel >= 0;
    if (!victim) {
      if (p.flags & F_ALIVE) { a.aliveT = t; if (a.fell) { a.fell = false; this.cast.rise(this.cast.list[i]); } }
      // dead now: drawn where its recording last had it alive, falling there; dead since before the replay
      // began (never seen alive in it): no body, its live corpse lies elsewhere
      else if (a.aliveT === -Infinity || !poseAt(R, a.slot, a.aliveT, p)) return;
      else falls = true;
    }
    const m = this.cast.put(i, p, a.team, this.rec.gunIds[p.gun] || 'ar', dt, a.look);
    // a recorded flag carrier wears the flag; once it falls, the flag lies where it fell (as the rules dropped it)
    if (m && (p.flags & F_FLAG)) this.flags.carry(a.team, p, falls);
    const fell = victim ? P.fell : a.fell;
    if (falls && !fell && m) {
      if (victim) P.fell = true; else a.fell = true;
      const dx = p.x - P.cam.x, dz = p.z - P.cam.z, l = Math.hypot(dx, dz) || 1;
      this.cast.fall(m, dx / l, dz / l);
    }
  }

  // the markers over the world: the victim always, the shooter when it is in the picture (not our own eye)
  _mark(P, cam, t) {
    const R = this.rec.ring, v = this._v, k = this._k;
    if (!poseAt(R, P.vs, Math.min(t, P.t0), v)) { this.marks.hide(); return; }
    const shooter = (P.fromDrone || P.at) && poseAt(R, P.ks, t, k) ? k : null;
    this.marks.place(cam, v, P.fell, shooter);
  }

  // the skip from a touch anywhere on the replay (src/killcam_hud.js); the first skipGuard s ignore it.
  // Hook for the context button of feat/touchslot: it calls this too.
  skip() {
    if (this.play && this.play.elapsed > this.cfg.skipGuard) this.stop();
  }

  restore() {
    if (!this.posed) return;
    this.posed = false;
    this.cast.restore();
  }

  stop() {
    if (!this.play) return;
    this.play = null;
    this._listen(false);
    this.quiet.end();
    this.marks.hide();
    this.hud.hide();
    this.restore();
    this.cast.reset();
  }
}
