// AI perception: a forward vision cone with distance-limited noticing, hearing through game.noise, the
// feel of being shot or of bullets passing close (suppression). One Track per enemy (bot_tracks.js), each
// with its own noticing and Memory; the bot fights one of them, the focus (pickFocus, bot_target.js).
// The fields the brain reads (mem, visible, inSight, spotted, notice, dist, angle, lostT, fightT, spotT) are
// those of the focus track, or of an empty track when there is none. Enemies' true positions are only read
// through these senses. Vision: one track every frame (the focus, else the next in turn), the others in
// turn at AI_TEAM.visionHz in total, two line-of-sight rays each.
//   tracks: Map<id, Track>   focusId: the focus combatant's id (0 none)   focus: its Track
//   hear(x, y, z, loud, srcId)   hurt(byId)   inform(id, x, y, z, conf, err) (callouts, seek hints)
import { smokeBlocks } from './bot_smoke.js';
import { length2, length3 } from './bot_math.js';
import * as THREE from 'three';
import { AI as A, NOISE, angleDiff } from './config.js';
import { AI_TEAM } from './config_bot_team.js';
import { Track, syncTracks, ageTrack } from './bot_tracks.js';
import { pickFocus } from './bot_target.js';
import { noticeTime, noticeStep, occludedAudibility, soundErrorRadius, jitterXZ, lightNoticeMul, unseenHitEstimate } from './bot_perception.js';
import { BOT_HOOKS, BOT_TUNING } from './bot_hooks.js';
import { callout, mateFighting } from './bot_team.js';

const DEG = 180 / Math.PI, RAD = Math.PI / 180;
const _e = new THREE.Vector3(), _c = new THREE.Vector3(), _h = new THREE.Vector3(), _far = new THREE.Vector3();
const smokeDir = new THREE.Vector3();
// distance to the sight target for smokeBlocks (it takes no double argument, so the call allocates nothing)
const _smokeRay = { end: 0 };
const _j = { x: 0, z: 0, err: 0 };
const AUDIO_KIND_LOUD = { gunshot: NOISE.gunshot, step: NOISE.walkStep, walkStep: NOISE.walkStep, sprintStep: NOISE.sprintStep, reload: NOISE.reload, land: NOISE.land, slide: NOISE.slide, knife: NOISE.knife, blast: NOISE.gunshot * 1.3 };


function sightLine(game, point) {
  if (!game.physics.losVec(_e, point)) return false;
  if (!game.fx?.particles?.normal) return true;
  const sx = point.x - _e.x, sy = point.y - _e.y, sz = point.z - _e.z;
  const distance = length3(sx, sy, sz), k = distance ? 1 / distance : 0;
  smokeDir.x = sx * k; smokeDir.y = sy * k; smokeDir.z = sz * k;
  _smokeRay.end = distance;
  return !smokeBlocks(game, _e, smokeDir, _smokeRay);
}

export class Senses {
  constructor(bot) {
    this.bot = bot;
    this.tracks = new Map();
    this._none = new Track(0);
    this._list = [];
    this._fs = { since: 0 };
    this.reset();
  }

  reset() {
    for (const tr of this.tracks.values()) tr.clear();
    this._none.clear();
    this.focus = this._none; this.focusId = 0;
    this._fs.since = 0; this._pickT = 0; this._refocus = true;
    this._rosterRef = null; this._rr = 0; this._rrAcc = 0; this._prim = 0;
    this.alertT = -1e9;     // game time of the last sound / hit
    this.heardT = -1e9;     // game time of the last recognized sound
    this.hurtT = -1e9;      // game time it was last hurt (by anyone)
    this.unseenHitT = -1e9; // game time hit from an unseen direction
    this.unseenYaw = 0;     // approximate bearing toward unseen fire
    this.suppression = 0;
    this.look = false;      // a point to glance at (a sound, a flicker in the corner of the eye)
    this.lookX = 0; this.lookZ = 0; this.lookAtT = 0; this.lookUntil = 0;
    this.ownNadeT = -1e9;
    this._visionT = (this.bot.id % 7) / (7 * BOT_TUNING.lowVisionHz);
    this.passT = -Infinity;
  }

  // the focus track's state (what the brain, the aim and the evaluators read)
  get mem() { return this.focus.mem; }
  get visible() { return this.focus.visible; }
  get inSight() { return this.focus.inSight; }
  get spotted() { return this.focus.spotted; }
  get notice() { return this.focus.notice; }
  get dist() { return this.focus.dist; }
  get angle() { return this.focus.angle; }
  get lostT() { return this.focus.lostT; }
  get fightT() { return this.focus.fightT; }
  get spotT() { return this.focus.spotT; }

  get now() { return this.bot.game.time; }

  update(dt) {
    const now = this.bot.game.time;
    this._sync();
    const L = this._list;
    for (let i = 0; i < L.length; i++) {
      const tr = L[i];
      if (ageTrack(tr) && tr === this.focus) this._refocus = true;
      if (now >= tr.soundDue) {
        tr.soundDue = Infinity;
        if (!tr.visible && tr.mem.seenT < tr.soundTime) {
          tr.mem.sense(tr.soundX, tr.soundY, tr.soundZ, now, false, tr.soundConf, tr.soundErr, A);
          this.alertT = now; this.heardT = now; this._refocus = true;
          const hold = BOT_HOOKS.alertRealism ? (this.bot.diff.hearLookHold ?? A.unseenLookHold) : A.unseenLookHold;
          if (tr.soundLook && !this.focus.visible) this.glance(tr.soundX, tr.soundZ, 0, hold);
        }
      }
      if (!tr.visible) tr.mem.decay(now, A);
    }
    this._choose(dt, now);
    const game = this.bot.game;
    const hz = game.qualityLevel === 'low' ? BOT_TUNING.lowVisionHz :
      game.qualityLevel === 'tablet' && game.tdm ? AI_TEAM.mobileVisionHz : 0;
    this._visionT -= dt;
    if (!hz || this._visionT <= 0) {
      this._visionT = hz ? this._visionT + (1 + Math.floor(-this._visionT * hz)) / hz : 0;
      this._vision(dt, now, hz);
    }
    this.suppression = Math.max(0, this.suppression - A.suppressDecay * dt);
  }

  // one track per enemy in the roster (rebuilt only when the roster changes)
  _sync() {
    const R = this.bot.game.roster;
    if (!R || R.list === this._rosterRef) return;
    this._rosterRef = R.list;
    syncTracks(this.tracks, R, this.bot.id);
    this._list.length = 0;
    for (const tr of this.tracks.values()) this._list.push(tr);
    if (this.focusId && !this.tracks.has(this.focusId)) this._setFocus(0);
  }

  // target choice a few times a second, at once when the focus died, is lost, or something hurt the bot
  _choose(dt, now) {
    this._pickT -= dt;
    const f = this.focus, lost = this.focusId !== 0 && !f.visible && !f.mem.valid; // isLost, without the decay maths
    if (!lost && !this._refocus && this._pickT > 0) return;
    this._pickT = 1 / AI_TEAM.focusHz; this._refocus = false;
    const b = this.bot.body, L = this._list;
    for (let i = 0; i < L.length; i++) {
      const tr = L[i], m = tr.mem;
      tr.support = tr.visible && mateFighting(this.bot, tr.id) ? BOT_TUNING.focusSupport : 0;
      tr.conf = m.confidence(now, A);
      tr.hp = tr.visible && tr.ent ? tr.ent.hp : 100;
      if (!tr.visible && m.valid) {
        const dx = m.x - b.x, dz = m.z - b.z;
        tr.dist = length2(dx, dz);
        tr.angle = Math.abs(angleDiff(this.bot.yaw, Math.atan2(-dx, -dz))) * DEG;
      }
    }
    const r = pickFocus(L, this.focusId, now, this._fs, undefined, this._fs);
    if (r.id !== this.focusId) this._setFocus(r.id);
  }

  _setFocus(id) {
    const was = this.focus, tr = id ? this.tracks.get(id) : null;
    this.focusId = tr ? id : 0;
    this.focus = tr || this._none;
    if (!tr) { this._none.clear(); return; }
    // a new target in view: aim afresh (quicker when it was already fighting another one)
    if (tr.visible) this.bot.gun.onSpot(tr.recent || (was.visible && was !== this._none));
  }

  // the primary track every frame (the focus, else each track in turn), the others in turn at visionHz
  _vision(dt, now, hz) {
    const L = this._list, n = L.length;
    if (!n) return;
    let prim = this.focus;
    if (prim === this._none) { this._prim = (this._prim + 1) % n; prim = L[this._prim]; }
    this._see(prim, prim.checkT < 0 ? dt : Math.min(0.5, now - prim.checkT), now);
    if (n < 2) { this._rrAcc = 0; return; }
    this._rrAcc = Math.min(n, this._rrAcc + (hz ? Math.max(dt,1/hz) : dt) * AI_TEAM.visionHz);
    while (this._rrAcc >= 1) {
      this._rrAcc -= 1;
      this._rr = (this._rr + 1) % n;
      const tr = L[this._rr];
      if (tr !== prim) this._see(tr, Math.min(0.5, now - tr.checkT), now);
    }
  }

  // one vision check of one track over the last dt s
  _see(tr, dt, now) {
    const bot = this.bot, D = bot.diff, p = tr.ent, phys = bot.game.physics;
    tr.inSight = false;
    if (p && p.alive) {
      bot.eye(_e); p.chest(_c);
      const dx = _c.x - _e.x, dz = _c.z - _e.z;
      const distance = length2(dx, dz);
      const angle = Math.abs(angleDiff(bot.yaw, Math.atan2(-dx, -dz))) * DEG;
      const pb = p.body, w = bot.game.weather, wx = w ? w.key : 'clear';
      const firing = (now - (tr.fireT ?? -1e9)) < BOT_TUNING.flashWindow || (p.recoil > 0.35);
      let inSun = tr._inSun !== false;
      if (wx === 'clear' && !firing && distance < A.viewRange && angle <= D.fovPeriph && now - (tr._shadeT || -9) > 0.5) {
        tr._shadeT = now;
        const sun = bot.game.lighting && bot.game.lighting.sunDir;
        if (sun) { _far.set(_c.x + sun.x * 60, _c.y + sun.y * 60, _c.z + sun.z * 60); inSun = phys.losVec(_c, _far); }
        else inSun = true;
        tr._inSun = inSun;
      }
      const lMul = lightNoticeMul(wx, inSun, firing, BOT_TUNING);
      const t = noticeTime(D, A, angle, w ? w.visDist(distance) : distance, now - tr.fightT < A.recentWindow,
        length2(pb.vx, pb.vz) > A.movingSpeed, p.crouching, now - this.alertT < A.alertWindow, lMul);
      if (t !== Infinity) {
        p.head(_h);
        tr.inSight = sightLine(bot.game, _h) || sightLine(bot.game, _c);
      }
      if (tr.inSight) { tr.dist = distance; tr.angle = angle; }
      tr.notice = noticeStep(tr.notice, dt, tr.inSight ? t : Infinity, A);
      // a half-noticed shape draws the eye toward it
      if (tr.inSight && !tr.spotted && tr.notice > A.glimpseNotice && !this.focus.visible) {
        this.glance(_c.x, _c.z, A.glimpseDelay, A.glimpseHold);
      }
    } else tr.notice = 0;
    if (tr.inSight && tr.notice >= 1 && !tr.spotted) this._spot(tr, now);
    tr.visible = tr.inSight && tr.spotted;
    if (tr.visible) {
      const pb = p.body;
      tr.chestX = _c.x; tr.chestY = _c.y; tr.chestZ = _c.z;
      tr.headX = _h.x; tr.headY = _h.y; tr.headZ = _h.z;
      tr.mem.sense(pb.x, pb.y, pb.z, now, true, 1, 0, A);
      const tau = D.velTau ?? BOT_TUNING.velTau[D.label] ?? 0.24;
      tr.mem.updateVelocity(pb.vx, pb.vz, tau, dt);
      tr.lostT = 0; tr.fightT = now;
    } else {
      tr.lostT += dt;
      const loseSight = BOT_HOOKS.alertRealism ? (D.loseSight ?? A.loseSight) : A.loseSight;
      if (tr.spotted && tr.lostT > loseSight) tr.spotted = false;
    }
    tr.checkT = now;
  }

  _spot(tr, now) {
    tr.spotted = true; tr.spotT = now; tr.recent = now - tr.fightT < A.recentWindow;
    if (tr === this.focus) this.bot.gun.onSpot(tr.recent);
    else this._refocus = true;
    // Reconsider the patrol destination on contact. The squad still budgets
    // the decision and the gun still serves its own first-shot delay.
    if (!this.bot.diff.simple && this.bot.brain) this.bot.brain.thinkT = 0;
    callout(this.bot, tr);
  }

  // look toward (x, z) after `delay` s for `hold` s
  glance(x, z, delay, hold) {
    const now = this.now;
    if (this.look && now < this.lookUntil && now < this.lookAtT) return;
    this.look = true; this.lookX = x; this.lookZ = z;
    this.lookAtT = now + delay; this.lookUntil = now + delay + hold;
  }

  // Sound event (game.noise). Distance + wall occlusion attenuation; position known only roughly.
  hear(x, y, z, loudness, srcId) { // srcId: the source's combatant id
    const bot = this.bot, b = bot.body, now = this.now, R = bot.game.roster;
    if (srcId === bot.id || (R && R.get(srcId) && !R.hostile(srcId, bot.id, false))) return; // itself or a teammate
    if ((BOT_HOOKS.alertRealism ? srcId == null : true) && loudness === NOISE.bounce && now - this.ownNadeT < A.ownNadeIgnore) return;
    this._sync();
    const dist = length3(x - b.x, y - b.y, z - b.z);
    const far = bot.game.map && bot.game.map.large && loudness >= A.loudShot ? A.largeHearing : 1; // 120 m maps
    const hearMul = far * bot.diff.hearing * (bot.game.weather ? bot.game.weather.hearMul(loudness) : 1);
    if (dist >= loudness * hearMul) return;
    const phys = bot.game.physics;
    const occluded = dist > 1.5 && phys && phys.los ? !phys.los(b.x, b.y + 1.4, b.z, x, y + 1.1, z) : false;
    const s = occludedAudibility(loudness, dist, hearMul, occluded, A.loudShot, BOT_TUNING);
    if (s <= 0) return;
    const tr = this.tracks.get(srcId) || (srcId == null && this._list.length === 1 ? this._list[0] : null);
    if (!tr) return;
    const shot = loudness >= A.loudShot;
    if (shot) tr.fireT = now;
    if (tr.visible && now - tr.checkT < 1 / BOT_TUNING.lowVisionHz) return;
    const err = soundErrorRadius(loudness, dist, A) * (occluded ? BOT_TUNING.occlErrMul : 1);
    const due = now + bot.diff.reaction * (shot ? A.soundShotDelayMul : A.soundQuietDelayMul);
    // Latch the event at its source location. Repeated shots do not postpone recognition, and movement
    // during the delay does not move the report; a louder gunshot may preempt a queued quiet sound.
    const preempt = BOT_HOOKS.alertRealism && shot && !tr.soundShot && due < tr.soundDue;
    if (tr.soundDue !== Infinity && !preempt) return;
    ageTrack(tr);
    jitterXZ(_j, x, z, err, Math.random);
    tr.soundDue = due; tr.soundShot = shot;
    tr.soundTime = now; tr.soundX = _j.x; tr.soundY = y; tr.soundZ = _j.z;
    tr.soundConf = shot ? A.soundShotConf[0] + A.soundShotConf[1] * s : A.soundQuietConf[0] + A.soundQuietConf[1] * s;
    tr.soundErr = err; tr.soundLook = BOT_HOOKS.alertRealism ? true : (shot || s > 0.25);
  }

  // Entry point for structured audio events (AUDIO worker hook): { kind, x, y, z, loudness?, srcId? }
  onAudioEvent(ev) {
    if (!BOT_HOOKS.audioEvents || !ev || !this.bot.alive || this.bot.remote) return false;
    const loud = Number.isFinite(ev.loudness) ? ev.loudness : (AUDIO_KIND_LOUD[ev.kind] || 0);
    if (!(loud > 0) || !Number.isFinite(ev.x) || !Number.isFinite(ev.z)) return false;
    this.hear(ev.x, Number.isFinite(ev.y) ? ev.y : this.bot.body.y, ev.z, loud, ev.srcId);
    return true;
  }

  // A hit: the bot feels roughly where it came from, flinches, and reacts with delay if unseen.
  hurt(byId) {
    const bot = this.bot, now = this.now;
    this.hurtT = now; this.alertT = now;
    this.suppression += A.suppressHit;
    this._sync();
    // Only a known attacker is blamed. With no id, no track is marked: a guess would arm SAVIOUR for an
    // uninvolved enemy. The flinch, the alert and the suppression still happen.
    const tr = byId == null ? null : this.tracks.get(byId);
    const unseen = BOT_HOOKS.alertRealism && !!(tr && !tr.visible);
    if (bot.gun && bot.gun.onHurt) bot.gun.onHurt(unseen);
    if (!tr) return;
    tr.hurtT = now; this._refocus = true;
    tr.notice = Math.max(tr.notice, A.hurtNotice);
    if (tr.visible || !tr.ent) return;
    const pb = tr.ent.body;
    const cone = (bot.diff.unseenConeDeg ?? BOT_TUNING.unseenConeDeg[bot.diff.label] ?? 20) * RAD;
    unseenHitEstimate(bot.body.x, bot.body.z, pb.x, pb.z, cone, Math.random, _j);
    tr.mem.sense(_j.x, bot.body.y, _j.z, now, false, A.unseenHitConf, _j.err, A);
    this.unseenHitT = now;
    this.unseenYaw = Math.atan2(-(_j.x - bot.body.x), -(_j.z - bot.body.z));
    if (bot.brain) bot.brain.thinkT = 0; // react immediately to fire from an unseen direction
    const turnDelay = BOT_HOOKS.alertRealism ? (bot.diff.unseenTurnDelay ?? bot.diff.reaction * 0.55) : bot.diff.reaction * 0.55;
    if (!this.focus.visible) this.glance(_j.x, _j.z, turnDelay, A.unseenLookHold);
  }

  // a teammate's callout or a seek hint: roughly where enemy `id` is (true if it was taken)
  inform(id, x, y, z, conf, err) {
    this._sync();
    const tr = this.tracks.get(id);
    if (!tr || tr.visible || !this.bot.alive) return false;
    jitterXZ(_j, x, z, err, Math.random);
    const took = tr.mem.sense(_j.x, y, _j.z, this.now, false, conf, err, A);
    this.alertT = this.now;
    return took;
  }

  // Called for a hostile swept segment, clipped at the first collision. One pass per round.
  nearMiss(x, y, z, dx, dy, dz, length, owner) {
    const bot = this.bot;
    bot.chest(_c);
    const rx = _c.x - x, ry = _c.y - y, rz = _c.z - z;
    const t = rx * dx + ry * dy + rz * dz;
    if (t < 0 || t > length) return false;
    const mx = rx - t * dx, my = ry - t * dy, mz = rz - t * dz;
    if (mx * mx + my * my + mz * mz > A.suppressRadius ** 2 ||
        !bot.game.physics.los(_c.x, _c.y, _c.z, x + t * dx, y + t * dy, z + t * dz)) return false;
    this.pressurePass(owner, dx, dz);
    return true;
  }

  pressurePass(owner, dx, dz) {
    const bot = this.bot;
    this.suppression = Math.min(1.2, this.suppression + A.suppressShot);
    this.alertT = this.passT = this.now;
    if (!this.visible && !this.mem.valid) {
      const b = bot.body;
      this.inform(owner, b.x - dx * BOT_TUNING.bearingRange, b.y, b.z - dz * BOT_TUNING.bearingRange, 0.4, A.hurtErr[0] * 4);
    }
  }
}
