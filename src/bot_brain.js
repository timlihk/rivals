// AI decision making: explicit goals (patrol, investigate, hunt, engage, cover, peek, retreat) chosen by
// the evaluators in bot_eval.js a few times a second, each steering the bot through the nav grid.
// Everything it knows about the opponent comes from bot.senses (vision cone, hearing, being shot): the focus
// track's memory. In team play destinations keep clear of teammates (bot_team.js spacing), patrols follow the
// bot's role (bot_roles.js), and think() runs only when the squad grants it (at most 2 per frame in all).
import { length2, length3 } from './bot_math.js';
import * as THREE from 'three';
import { AI as A, PLAYER, angleDiff, rand } from './config.js';
import { chooseGoal } from './bot_eval.js';
import { wantedWeapon, switchTo, reload, throwGrenade } from './bot_arms.js';
import { jitterXZ } from './bot_perception.js';
import { approach, approachNode, fightGun, fightRange } from './bot_approach.js';
import { spacing, fragSafe, reloadingMate, mateFighting, calloutCover } from './bot_team.js';
import { nearbyHazard } from './bot_escape.js';
import { regroup } from './companion.js';
import { pickPatrol } from './bot_roles.js';
import { searching } from './bot_search.js';
import { MARKSMAN, SEARCH } from './config_bot_team.js';
import { isMarksman, postDecision, findPost, findShift, findNearPost, anglePost } from './bot_post.js';
import { BOT_HOOKS, BOT_TUNING, decideBotLean, stepBotLean, coverFragilityPenalty } from './bot_hooks.js';
const _e = new THREE.Vector3(), _cv = { node: null, low: false }, _j = { x: 0, z: 0 }, _hit = {};

const GOAL_METHOD = { patrol:'_patrol', engage:'_engage', cover:'_cover', peek:'_peek',
  retreat:'_retreat', investigate:'_investigate', hunt:'_hunt' };

export class Brain {
  constructor(bot) {
    this.bot = bot;
    this.ctx = {
      visible: false, spotted: false, memValid: false, memSeen: false, memAge: 99, memConf: 0, memReached: false,
      sinceSeen: 99, sinceHurt: 99, hpFrac: 1, reloading: false, ammoFrac: 1, suppression: 0, inCover: false,
      huntLeft: 0, retreated: false, far: false, exposedT: 0, burstsDone: 0, underUnseenFire: false,
    };
    this.scores = {};
    this.reset();
  }

  reset() {
    this.flanking = false;
    this.goal = 'patrol'; this.goalT = 0; this.thinkT = rand(0.1, 0.4);
    this.dest = null; this.waiting = false; this.pauseT = 0; this.repathT = 0;
    this.huntUntil = 0; this.retreated = false; this.peekGiveUp = -1e9;
    this.coverNode = null; this.coverLow = false; this.coverNone = false; this.coverCheckT = 0;
    this.engageT = 0; this.hold = false; this.closing = false; this.crouchRoll = Math.random();
    this.crouch = false; this.speed = 0; this.look = 'path'; this.scanYaw = 0;
    this.exposedT = 0; this.burstsDone = 0; this.peekSide = Math.random() < 0.5 ? 1 : -1;
    this.scanT = 0; this.scanSide = Math.random() < 0.5 ? 1 : -1; // the next glance off the path
    this.stepSide = this.peekSide;
    // marksman: the angle it is holding, the shots fired from it, and whether it is moving to the next one
    this.post = null; this.postShots = 0; this.relocating = false;
    this._postOut = { node: null, low: false }; this._coverOut = { node: null, low: false };
    this.wasInCover = false; this.wantLean = 0;
    this.investigateX = 0; this.investigateZ = 0; this.hearPauseUntil = -Infinity; this.flankDone = false;
    this.unblocking = false; this.unblockUntil = 0;
    this.fresh = this.bot.game.mode !== 'duel'; // team play, just spawned: the first patrol leg starts at once
    this.openingMove = this.fresh && (this.bot.game.time || 0) < SEARCH.openingWindow;
  }

  get D() { return this.bot.diff; }
  arrived() { const b = this.bot; return !b.pathWant && (!b.path || b.pi >= b.path.length); }

  update(dt) {
    this.goalT += dt; this.repathT -= dt; this.pauseT -= dt; this.engageT -= dt; this.coverCheckT -= dt;
    if (this.bot.senses.visible && !this.ctx.inCover) this.exposedT += dt;
    else this.exposedT = Math.max(0, this.exposedT - dt * 1.5);
    stepBotLean(this.bot, this.wantLean, dt, this.bot.leanOff);
    this.thinkT -= dt;
    if (this.bot.game.time < this.bot.escapeUntil) return;
    if (this.thinkT <= 0) {
      const sq = this.bot.game.squad;
      if (sq && sq.grantThink && !sq.grantThink()) return; // over the frame's budget: ask again next frame
      this.think();
      this.thinkT = rand(0.8, 1.25) / (A.thinkHz * this.D.think);
    }
  }

  think() {
    if (nearbyHazard(this.bot)) return;
    const ctx = this._context();
    const committed = ctx.travelling && (this.goal === 'cover' || this.goal === 'retreat');
    const next = committed ? this.goal : chooseGoal(ctx, this.D, this.goal, this.scores);
    if (next !== this.goal) this._enter(next);
    this[GOAL_METHOD[this.goal]]();
    this._weapons();
    this._grenade();
  }

  _context() {
    const bot = this.bot, S = bot.senses, m = S.mem, now = bot.game.time, c = this.ctx, st = bot.weapons[bot.current];
    c.visible = S.visible; c.spotted = S.spotted;
    c.memValid = m.valid; c.memSeen = m.seen || m.sinceSeen(now) < 6; c.memAge = m.age(now);
    c.memConf = m.confidence(now, A); c.memReached = m.reached;
    c.sinceSeen = m.sinceSeen(now); c.sinceVisible = now - S.focus.fightT; c.sinceHurt = now - S.hurtT;
    c.hpFrac = bot.hp / PLAYER.hp;
    c.reloading = st.reloading;
    c.ammoFrac = st.def.melee ? 1 : st.ammo / st.def.mag;
    c.suppression = S.suppression;
    c.inCover = false;
    if (m.valid && !S.visible) {
      bot.chest(_e);
      c.inCover = !bot.game.physics.los(m.x, m.y + 1.5, m.z, _e.x, _e.y, _e.z) && now - this.peekGiveUp > 8;
    }
    c.huntLeft = this.huntUntil - now;
    // A single near miss on a visible lane need not interrupt a trained
    // shooter's opening burst. Actual hits, sustained suppression and
    // rounds from unseen angles still prompt an immediate cover decision.
    const returningFire = !this.D.simple && S.visible && bot.gun.burstLeft > 0 &&
      this.burstsDone === 0 && S.suppression < A.suppressCover;
    c.underFire = c.sinceHurt < BOT_TUNING.dangerTime ||
      (!returningFire && now - S.passT < BOT_TUNING.dangerTime);
    c.travelling = !this.arrived() && this.goalT < BOT_TUNING.coverCommit;
    c.retreated = this.retreated;
    c.far = this.D.advance > 0 && m.valid && length2(m.x - bot.body.x, m.z - bot.body.z) > fightRange(fightGun(bot), bot) * A.approachFar + 3;
    c.exposedT = this.exposedT;
    c.burstsDone = this.burstsDone;
    c.underUnseenFire = !S.visible && (now - S.unseenHitT < A.unseenFireWindow);
    // React immediately if destructible cover broke or enemy flanked current cover
    if (this.goal === 'cover' && this.wasInCover && !c.inCover) { this.coverCheckT = 0; this.coverNode = null; }
    this.wasInCover = c.inCover;
    return c;
  }

  _enter(goal) {
    this.flanking = false;
    this.goal = goal; this.goalT = 0;
    this.dest = null; this.waiting = false; this.hold = false; this.closing = false; this.engageT = 0;
    this.coverNode = null; this.coverNone = false; this.wantLean = 0;
    this.post = null; this.postShots = 0; this.relocating = false; this.unblocking = false;
    if (goal === 'retreat') this.retreated = true;
    if (goal === 'patrol' || goal === 'investigate') this.retreated = false;
    if (goal === 'cover' || goal === 'retreat') { this.exposedT = 0; this.burstsDone = 0; }
    if (goal === 'engage') this.burstsDone = 0;
    if (goal === 'peek') this.peekSide = -this.peekSide;
    if (goal !== 'cover' && goal !== 'peek') this.crouch = false;
    if (goal === 'investigate') {
      this.investigateX = 0; this.investigateZ = 0; this.flankDone = false;
      const m = this.bot.senses.mem;
      this.hearPauseUntil = (BOT_HOOKS.alertRealism && !m.seen && m.valid) ? this.bot.game.time + (this.D.hearTurnPause ?? 0.35) : -Infinity;
    } else this.hearPauseUntil = -Infinity;
    if (goal !== 'patrol') this.openingMove = false;
    this.crouchRoll = Math.random();
    this.bot.pathWant = this.bot.path = null;
  }

  _go(node) {
    if (!node || (node === this.bot.badDest && this.bot.game.time < this.bot.badDestUntil)) return false;
    this.dest = node;
    this.repathT = 0.3;
    return this.bot._setPath(node);
  }

  // ------------------------------------------------------------------ goals
  _patrol() {
    const bot = this.bot, alone = searching(bot);
    this.look = 'path';
    // With nothing seen or heard, the bot that has to find the fight itself covers ground faster than a
    // lane holder; how fast is its own level (D.speed) and how long it stops to listen is D.pause. On the
    // large maps a bot crossing 80-140 m to its lane jogs like a player getting into the fight instead of
    // walking the whole way, and only a lane holder that is actually holding walks.
    // The jog is for the large maps, where the other spawn area is 60-140 m away; on a 64 m map the fight
    // is a few seconds' walk away and a bot that sprints across it just walks past people.
    const holding = this._holdLane(), far = !!(bot.game.map && bot.game.map.large);
    if (this.openingMove && this.dest && this.arrived()) this.openingMove = false;
    const openRun = BOT_HOOKS.alertRealism && this.openingMove;
    this.speed = alone && far ? Math.min(PLAYER.sprint * SEARCH.paceCap, this.D.speed * SEARCH.pace)
      : (!holding || openRun) && far
        ? Math.min(PLAYER.sprint * SEARCH.laneCap, this.D.speed * SEARCH.lanePace)
        : Math.min(this.D.speed, PLAYER.walk) * 0.76;
    const reunion = regroup(bot);
    if (reunion && this._go(reunion)) {
      this.waiting = this.fresh = this.crouch = false;
      return;
    }
    if (!this.arrived()) { this.crouch = false; if (alone) this._lookOffPath(); return; }
    if (!this.waiting && !this.fresh) {
      // Lane holders pause longer and crouch to hold the angle
      const holdLane = this._holdLane();
      this.crouch = holdLane || isMarksman(bot); // a marksman waits at its angle behind cover, not in the open
      this._wait(holdLane ? rand(1.6, 3.2)
        : alone ? rand(SEARCH.listenPause[0], SEARCH.listenPause[1])
        : rand(0.6, 2.0));
      return;
    }
    if (this.pauseT > 0 && !this.fresh) return;
    const opening = this.openingMove;
    this.waiting = false; this.fresh = false; this.crouch = false;
    const useOpen = BOT_HOOKS.alertRealism && opening && !!(bot.game.map && bot.game.map.patrol && bot.game.map.patrol.openSpots);
    this._go((!bot.companion && !useOpen && isMarksman(bot) && anglePost(bot)) || pickPatrol(bot, opening));
  }

  // Walking the lanes with nothing in sight, a person glances into the doorways and side openings they pass
  // instead of staring down the path: alternate sides every couple of seconds (a doorway is what gives the
  // opponent away, and the eyes lead the gun).
  _lookOffPath() {
    const bot = this.bot, b = bot.body, S = bot.senses, now = bot.game.time;
    if (now < this.scanT) return;
    this.scanT = now + SEARCH.scanEvery * rand(0.8, 1.25);
    if (S.visible || S.mem.valid) return;
    const yaw = bot.yaw + this.scanSide * rand(0.6, 1.1);
    this.scanSide = -this.scanSide;
    S.glance(b.x - Math.sin(yaw) * SEARCH.scanReach, b.z - Math.cos(yaw) * SEARCH.scanReach, 0.05, SEARCH.scanHold);
  }

  // An anchor holds its angle while it has a lane to hold in team play, and alone it holds only for a while
  // after a fight: after that it has to go looking like everybody else, or the duel never ends.
  _holdLane() {
    const bot = this.bot, S = bot.senses;
    if (this.D.crouch <= 0.35) return false;
    if (bot.role === 'hold') return true;
    if (bot.style?.name !== 'anchor') return false;
    return bot.game.time - S.focus.fightT < SEARCH.anchorHold;
  }

  _wait(secs) {
    this.waiting = true; this.pauseT = secs * this.D.pause;
    this.look = 'scan'; this.scanYaw = this.bot.yaw;
  }

  _investigate() {
    const bot = this.bot, b = bot.body, m = bot.senses.mem, nav = bot.game.nav, now = bot.game.time;
    const d = length2(m.x - b.x, m.z - b.z);
    this.crouch = false;
    if (!m.seen && now < this.hearPauseUntil) {
      const want = Math.atan2(-(m.x - b.x), -(m.z - b.z));
      if (Math.abs(angleDiff(bot.yaw, want)) > A.hearTurnDoneDeg * Math.PI / 180) {
        this.look = 'mem'; this.speed = 0; bot.path = null; this.dest = null; return;
      }
      this.hearPauseUntil = -Infinity;
    }
    this.look = d < A.investigateLookDist ? 'mem' : 'path';
    this.speed = this.D.speed * (d < A.investigateSlowDist ? A.investigateSlowMul : A.investigateMoveMul);
    if (!BOT_HOOKS.alertRealism) {
      if (!this.dest || length2(this.dest.x - m.x, this.dest.z - m.z) > 1.5 || (this.arrived() && d > 2)) {
        if (this.repathT > 0 || (this.flanking && !this.arrived())) return;
        const flank = this.D.flank > 0.25 && d > 10 && (bot.style?.name === 'flanker' || mateFighting(bot, bot.senses.focusId)) ? this._flankSpot(m) : null;
        this.flanking = !!flank;
        const ok = this._go(flank || nav.nodeAt(m.x, m.y, m.z, 4));
        if (!ok) this._reached();
        return;
      }
      if (d < 1.8 || (this.arrived() && length2(this.dest.x - b.x, this.dest.z - b.z) < 1.6)) this._reached();
      return;
    }
    if (this.flanking && this.arrived()) { this.flanking = false; this.flankDone = true; this.dest = null; }
    if (!this.dest || length2(m.x - this.investigateX, m.z - this.investigateZ) > A.investigateRepathDist) {
      if (this.repathT > 0 || (this.flanking && !this.arrived())) return;
      // Flank via a side lane when a teammate is already engaging this target from the front
      const flank = !this.flankDone && this.D.flank > 0.25 && d > 10 && (bot.style?.name === 'flanker' || mateFighting(bot, bot.senses.focusId)) ? this._flankSpot(m) : null;
      this.flanking = !!flank;
      const ok = this._go(flank || nav.nodeAt(m.x, m.y, m.z, 4));
      if (ok) { this.investigateX = m.x; this.investigateZ = m.z; }
      else this._reached();
      return;
    }
    if (!this.flanking && (d < A.investigateArrive || (this.arrived() && this.dest))) this._reached();
  }

  _reached() {
    const m = this.bot.senses.mem;
    m.reached = true;
    this.huntUntil = this.bot.game.time + this.D.huntTime;
  }

  _hunt() {
    const bot = this.bot, m = bot.senses.mem, nav = bot.game.nav;
    this.crouch = false; this.speed = this.D.speed * A.huntSpeedMul;
    if (bot.game.time > this.huntUntil) { m.forget(); return; }
    if (!this.arrived()) { this.look = 'path'; return; }
    if (!this.waiting) { this._wait(rand(A.huntPause[0], A.huntPause[1])); return; }
    if (this.pauseT > 0) return;
    this.waiting = false; this.look = 'path';
    this._go(nav.randomNear(m.x, m.y, m.z, A.huntRadius[0], A.huntRadius[1]));
  }

  _engage() {
    const bot = this.bot, S = bot.senses, m = S.mem, b = bot.body, nav = bot.game.nav;
    if (S.visible) {
      if (isMarksman(bot)) return this._post(); // the long gun holds an angle instead of brawling
      if (this._unblock()) return;
      this.speed = this.D.speed * (this.closing ? 0.95 : this.D.fightPace);
      if ((this.hold && this.ctx.underFire) || this.engageT <= 0 || (this.arrived() && !this.hold)) this._position();
      const opening = !this.D.simple && bot.gun.react <= 0 && bot.gun.settleT < this.D.openingBrace;
      this.crouch = (this.hold || opening) && S.dist > BOT_TUNING.braceRange && this.crouchRoll < this.D.crouch;
      return;
    }
    // spotted but out of sight for a moment: flank around if suppressed/teammate fighting, else re-peek
    this.crouch = false; this.hold = false; this.look = 'mem';
    this.speed = this.D.speed * 0.82;
    if (this.repathT > 0 || !(this.arrived() || !this.dest)) return;
    const tryFlank = this.D.flank > 0.25 && (mateFighting(bot, S.focusId) || bot.game.time - this.peekGiveUp < 10 || Math.random() < this.D.flank * 0.35);
    const dest = (tryFlank && this._flankSpot(m)) || nav.findPeek(b.x, b.y, b.z, m.x, m.y + 1.2, m.z, 4, A.eyeStand) || nav.nodeAt(m.x, m.y, m.z, 4);
    this._go(dest);
  }

  // In sight but no shot for blockedShot s (the bot_aim.js trigger found something between the muzzle and the
  // point it aims at: the lip of a terrace, a parapet, the rim of a hole): walk to a spot with an open line to
  // the opponent's chest, or up to their level. Every level does this; a Rookie used to side-step in place for
  // minutes, watching a standing player it could not hit.
  _unblock() {
    const bot = this.bot, b = bot.body, m = bot.senses.mem, nav = bot.game.nav, now = bot.game.time;
    if (this.unblocking && !this.arrived() && now < this.unblockUntil) return true;
    this.unblocking = false;
    if (!bot.gun.blockedAt || now - bot.gun.blockedAt < BOT_TUNING.blockedShot || !nav) return false;
    const n = nav.findPeek(b.x, b.y, b.z, m.x, m.y + 1.0, m.z, BOT_TUNING.unblockReach, A.eyeStand) || approachNode(bot, m, fightRange(fightGun(bot), bot), true);
    bot.gun.blockedAt = now; // one try at a time
    if (!n || !this._go(n)) return false;
    this.unblocking = true; this.unblockUntil = now + BOT_TUNING.unblockTime;
    this.hold = false; this.closing = true; this.crouch = false; this.speed = this.D.speed * 0.95; this.engageT = BOT_TUNING.unblockTime;
    return true;
  }

  // Pick a walkable flank waypoint 10-18 m perpendicular to the bot-to-enemy line (uses another lane)
  _flankSpot(m) {
    const bot = this.bot, b = bot.body, nav = bot.game.nav;
    const dx = m.x - b.x, dz = m.z - b.z, len = length2(dx, dz);
    if (len < 6) return null;
    const px = -dz / len, pz = dx / len;
    const side = bot.patrolLane || this.peekSide || 1;
    const [r0, r1] = BOT_TUNING.flankDist;
    const P = bot.game.map && bot.game.map.patrol, maxStep = (P && P.stepClimb) || 3;
    for (let i = 0; i < 2; i++) {
      const s = i ? -side : side;
      const lat = rand(r0, r1) * s, fwd = rand(0.35, 0.7) * len;
      let gx = b.x + (dx / len) * fwd + px * lat, gz = b.z + (dz / len) * fwd + pz * lat;
      if (P && P.bounds) {
        gx = Math.max(P.bounds.minX, Math.min(P.bounds.maxX, gx));
        gz = Math.max(P.bounds.minZ, Math.min(P.bounds.maxZ, gz));
      }
      const n = nav.nodeAt(gx, b.y, gz, 3);
      if (n && nav.main[n.id] && Math.abs(n.h - b.y) < maxStep) return n;
    }
    return null;
  }

  // fighting position: preferred range for the weapon, line of sight, cover adjacency, teammate overwatch
  _position() {
    const bot = this.bot, b = bot.body, m = bot.senses.mem, D = this.D, g = bot.game, nav = g.nav;
    this.closing = false;
    if (approach(this)) return;
    if (D.flank >= 1 && !this.ctx.underFire && !bot.weapons[bot.current].reloading &&
        mateFighting(bot,bot.senses.focusId) && Math.random() < BOT_TUNING.flankChance) {
      const n = this._flankSpot(m);
      if (n && this._go(n)) { this.engageT = BOT_TUNING.coverCommit; this.hold = false; return; }
    }
    // Cover a nearby reloading teammate: hold firing lane near them rather than abandoning them
    const rm = reloadingMate(bot);
    if (rm && !this.ctx.underFire && bot.weapons[bot.current].ammo > 0) {
      calloutCover(bot, rm);
      this.engageT = 1.2;
      this.hold = length2(rm.x - b.x, rm.z - b.z) < 6;
      if (this.hold) { bot.path = null; this.dest = null; return; }
    }
    this.engageT = rand(0.9, 2.0) * (D.stepInterval ?? 1) / (0.5 + D.strafe);
    // a scoped rifle or a long shot means stopping to aim; never hold still in wide open right after being hit,
    // and never stand beyond the reach of the weapon in hand (an out-of-range bot walks into its range)
    const still = bot.weapons[bot.current].def.scope || bot.senses.dist > 30;
    const justHit = this.ctx.underFire;
    const tooFar = bot.senses.dist > fightRange(fightGun(bot), bot) * A.approachFar;
    this.hold = !justHit && !tooFar && Math.random() > D.strafe * (still ? 0.25 : 0.9);
    if (this.hold) { bot.path = null; this.dest = null; return; }
    const pref = fightRange(bot.current, bot), posStep = (g.map && g.map.patrol && g.map.patrol.stepClimb) || 2.8;
    const bx = b.x - m.x, bz = b.z - m.z, bl = length2(bx, bz) || 1;
    let best = null, bs = -Infinity;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + rand(-0.2, 0.2), r = i % 2 ? rand(1.8, 3.2) : rand(3.5, 6.5);
      const n = nav.nodeAt(b.x + Math.cos(a) * r, b.y, b.z + Math.sin(a) * r, 1);
      if (!n || Math.abs(n.h - b.y) > posStep || !nav.main[n.id]) continue;
      if (bot.badDest === n && g.time < bot.badDestUntil) continue;
      const nx = n.x - m.x, nz = n.z - m.z, dP = length2(nx, nz);
      let s = -Math.abs(dP - pref) * 0.3 - length2(n.x - b.x, n.z - b.z) * 0.15 + rand(0, 1.4) * D.strafe;
      const standLos = g.physics.los(n.x, n.h + A.eyeStand, n.z, m.x, m.y + 1.2, m.z);
      s += standLos ? 3 : -1;
      // Reward waist-high / crouch-cover firing positions so bots fight from cover instead of open ground
      if (standLos && D.cover > 0.4 && !g.physics.los(n.x, n.h + A.eyeCrouch, n.z, m.x, m.y + 1.2, m.z)) s += 2.4 * D.cover;
      const crossLane = (bx * nz - bz * nx) / bl;
      const lateral = Math.abs(crossLane);
      s += lateral / (dP || 1) * D.flank * 1.8;
      if (!this.ctx.inCover && standLos)
        s += D.lateralStep * Math.min(1, lateral / BOT_TUNING.lateralStepMax) *
          (D.stepInterval && crossLane * this.stepSide > 0 ? 2 : 1);
      if (dP < 2.5 && bot.current !== 'knife') s -= 3;
      s += spacing(bot, n.x, n.z);
      if (s > bs) { bs = s; best = n; }
    }
    if (this._go(best)) this.stepSide *= -1;
  }

  _cover() {
    const bot = this.bot, b = bot.body, m = bot.senses.mem, D = this.D, nav = bot.game.nav, st = bot.weapons[bot.current];
    this.look = 'mem';
    this.speed = Math.min(PLAYER.sprint * 0.95, D.speed * 1.3);
    const there = this.coverNode && this.arrived();
    const safeToReload = this.ctx.inCover || (there && this.coverNone) || this.goalT > BOT_TUNING.coverCommit;
    // Reload behind cover (avoid reloading out in the open while exposed to enemy fire)
    if (!st.def.melee && !st.reloading && safeToReload && (st.ammo === 0 || (there && st.ammo < st.def.mag * 0.6))) reload(bot);
    if (!this.coverNode || (there && this.coverCheckT <= 0 && !this.ctx.inCover)) {
      this.coverCheckT = 1;
      const r = A.coverRange * (0.45 + 0.55 * D.cover);
      const n = this._findCover(r, D.cover > 0.5 ? 24 : 10);
      if (n && n === this.coverNode && !this.ctx.underFire) return; // still the best spot: stay put
      this.crouch = false;
      if (n) { this.coverNode = n; this.coverLow = _cv.low; this._go(n); return; }
      // nothing hides it nearby: back off away from the threat and make itself small
      const dx = b.x - m.x, dz = b.z - m.z, dl = length2(dx, dz) || 1;
      this.coverNode = nav.randomNear(b.x + (dx / dl) * 5, b.y, b.z + (dz / dl) * 5, 0, 3) || nav.nodeAt(b.x, b.y, b.z, 1);
      this.coverLow = false; this.coverNone = true;
      this._go(this.coverNode);
      return;
    }
    if (there) this.crouch = this.coverLow || this.crouchRoll < D.crouch * (this.coverNone ? 0.5 : 1);
  }

  // a hiding spot from the remembered threat; prefers permanent cover over breakable props & clear of teammates
  _findCover(r, samples) {
    const bot = this.bot, g = bot.game, b = bot.body, m = bot.senses.mem, nav = g.nav;
    const n = nav.findCover(b.x, b.y, b.z, m.x, m.y + 1.5, m.z, r, A.eyeStand, A.eyeCrouch, _cv, samples);
    if (!n || n === this.coverNode) return n;
    const pen1 = spacing(bot, n.x, n.z) - coverFragilityPenalty(g, n.x, n.h + A.eyeCrouch, n.z, m.x, m.y + 1.5, m.z);
    if (pen1 >= 0 && !(bot.badDest === n && g.time < bot.badDestUntil)) return n;
    const low = _cv.low, n2 = nav.findCover(b.x, b.y, b.z, m.x, m.y + 1.5, m.z, r, A.eyeStand, A.eyeCrouch, _cv, samples);
    if (n2 && n2 !== n) {
      const pen2 = spacing(bot, n2.x, n2.z) - coverFragilityPenalty(g, n2.x, n2.h + A.eyeCrouch, n2.z, m.x, m.y + 1.5, m.z);
      if (pen2 > pen1) return n2;
    }
    _cv.low = low;
    return n;
  }

  _peek() {
    const bot = this.bot, b = bot.body, m = bot.senses.mem, nav = bot.game.nav;
    this.look = 'mem'; this.speed = this.D.speed * 0.6;
    if (this.goalT > 4.5) { this.peekGiveUp = bot.game.time; m.reached = false; return; }
    // Lean-around-cover hook (flag-gated in bot_hooks.js)
    const leanSide = decideBotLean(bot, m.x, m.y + 1.2, m.z);
    if (leanSide !== 0) { this.wantLean = leanSide; this.crouch = false; return; }
    this.wantLean = 0;
    if (bot.crouching && this.goalT < 0.1) { this.crouch = false; return; } // low cover: standing up is the peek
    this.crouch = false;
    if (this.dest || this.repathT > 0 || this.goalT < 0.45) return;
    const n = nav.findPeek(b.x, b.y, b.z, m.x, m.y + 1.2, m.z, 3.8, A.eyeStand);
    if (n) this._go(n);
  }

  _retreat() {
    const bot = this.bot, b = bot.body, m = bot.senses.mem, nav = bot.game.nav;
    this.look = 'path';
    this.speed = Math.min(PLAYER.sprint * 0.95, this.D.speed * 1.3);
    if (!this.dest) {
      const n = nav.findCover(b.x, b.y, b.z, m.x, m.y + 1.5, m.z, 18, A.eyeStand, A.eyeCrouch, _cv, 20);
      if (n) { this.coverLow = _cv.low; this._go(n); }
      else { this._go(nav.randomNear(b.x * 2 - m.x, b.y, b.z * 2 - m.z, 0, 6)); this.coverLow = true; }
      return;
    }
    if (this.arrived()) { this.crouch = true; this.look = 'mem'; reload(bot); }
  }

  // ------------------------------------------------------------------ the marksman's post (bot_post.js)
  // A long gun fights from an angle 25-40 m out with cover at hand; two shots from one angle, or being
  // pushed off it, send it to the next one. Rushed inside MARKSMAN.rushed m it backs off with the sidearm
  // (bot_arms.js) rather than duelling a rifle at close quarters.
  _post() {
    const bot = this.bot, S = bot.senses, M = MARKSMAN, st = bot.weapons[bot.current];
    this.look = 'mem';
    this.speed = this.D.speed * this.D.fightPace;
    const pushed = bot.game.time - S.hurtT < M.pushT || S.suppression >= A.suppressCover;
    const shots = bot.gun.shots - this.postShots;
    // a firing position: cover at hand and far enough to have a shot with a long gun
    const cover = this.coverAt();
    const move = postDecision(S.dist, cover, shots, pushed);
    if (move === 'hold') {
      bot.path = null; this.dest = null; this.hold = true; this.relocating = false;
      this.crouch = this._coverOut.low && st.reloading; // small behind cover while reloading, up to shoot
      this.engageT = 0.5;
      return;
    }
    if (move === 'yield') return this._giveWay();
    this.hold = false; this.crouch = false;
    // on its way to an angle: finish the move rather than picking a new one every think
    if (this.post && !this.arrived() && !pushed) { this.relocating = true; return; }
    if (this._repost()) { this.relocating = true; return; }
    // no angle left to take: shoot from where it stands rather than wander away from the fight
    this.hold = true; this.relocating = false; bot.path = null; this.dest = null;
  }

  // Cover within MARKSMAN.coverNear of where it stands: it never holds an angle out in the open.
  coverAt() {
    const bot = this.bot, b = bot.body, m = bot.senses.mem, nav = bot.game.nav, M = MARKSMAN;
    if (!nav) return false;
    return !!nav.findCover(b.x, b.y, b.z, m.x, m.y + 1.5, m.z, M.coverNear, A.eyeStand, A.eyeCrouch, this._coverOut, M.coverSamples);
  }

  _repost() {
    const bot = this.bot, M = MARKSMAN, m = bot.senses.mem;
    // first the next window along the same cover (two shots fired: stay in the fight), then a covered spot
    // nearby, and only then a fresh angle at post range
    const n = findShift(bot, m, this._postOut) || findNearPost(bot, m, this._postOut) ||
      findPost(bot, m, this.post, this._postOut);
    if (!n || !this._go(n)) return null;
    this.post = n; this.postShots = bot.gun.shots;
    this.engageT = M.commit;
    return n;
  }

  // Give ground along the line away from the threat, still facing (and shooting) at it.
  _giveWay() {
    const bot = this.bot, b = bot.body, m = bot.senses.mem, nav = bot.game.nav, M = MARKSMAN;
    this.look = 'mem'; this.crouch = false; this.hold = false; this.post = null; this.relocating = true;
    this.speed = Math.min(PLAYER.sprint * 0.9, this.D.speed * 1.2);
    if (this.dest && !this.arrived()) return;
    if (!nav) return;
    const dx = b.x - m.x, dz = b.z - m.z, dl = length2(dx, dz) || 1;
    const n = nav.randomNear(b.x + (dx / dl) * M.yieldStep, b.y, b.z + (dz / dl) * M.yieldStep, 0, 4, 6);
    if (n) this._go(n);
    this.engageT = 0.5;
  }

  // ------------------------------------------------------------------ weapons and grenades
  _weapons() {
    const bot = this.bot, S = bot.senses, m = S.mem, b = bot.body, now = bot.game.time;
    if (S.spotted || m.sinceSeen(now) < 3) {
      const dist = S.visible ? S.dist : length2(m.x - b.x, m.z - b.z);
      if (bot.gun.burstLeft <= 0) switchTo(bot, wantedWeapon(bot, dist));
      return;
    }
    const home = bot.forceGun || (bot.diff.simple ? 'ar' : bot.kit.mid), hw = bot.weapons[home];
    if (bot.current !== home && (hw.ammo > 0 || hw.reserve > 0)) { switchTo(bot, home); return; }
    const st = bot.weapons[bot.current];
    if (!st.def.melee && !st.reloading && st.ammo < st.def.mag * 0.6 && !m.valid) reload(bot);
  }

  // out of ammo mid-fight: switch to the sidearm if that is quicker than reloading (returns true if it did)
  trySwitch() {
    const bot = this.bot;
    if (!bot.senses.visible || bot.diff.simple) return false;
    return switchTo(bot, wantedWeapon(bot, bot.senses.dist));
  }

  // a frag at a remembered position when the opponent holds cover; never with exact knowledge
  _grenade() {
    const bot = this.bot, S = bot.senses, m = S.mem, b = bot.body, now = bot.game.time;
    if (bot.heldFrag?.holder || bot.grenades <= 0 || bot.nadeCd > 0 || S.visible || !m.valid) return;
    // it saw the opponent go behind cover a moment ago, and the latest sighting or sound is still fresh
    const since = m.sinceSeen(now), d = length2(m.x - b.x, m.z - b.z);
    if (since < 1.5 || since > 8 || m.age(now) > 4 || d < 8 || d > 26 || m.confidence(now, A) < 0.35 || Math.random() > 0.3) return;
    bot.eye(_e);
    if (bot.game.physics.los(_e.x, _e.y, _e.z, m.x, m.y + 1.2, m.z)) return;
    // Ensure throw arc starts clear of walls right in front of the bot (never bounce a frag off a doorframe)
    const tx = (m.x - b.x) / d, tz = (m.z - b.z) / d, ln = length3(tx, 0.38, tz);
    if (bot.game.physics.raycast(_e.x, _e.y, _e.z, tx / ln, 0.38 / ln, tz / ln, 2.4, _hit)) return;
    jitterXZ(_j, m.x, m.z, m.err + 1 + d * 0.05, Math.random);
    if (fragSafe(bot, _j.x, m.y, _j.z)) throwGrenade(bot, _j.x, _j.z);
  }
}
