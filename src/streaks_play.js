// Runtime of the kill-streak rewards. One instance per arena (src/main.js), stepped every frame.
// The host keeps the state (src/streaks_host.js) and sends it as { t: 'ks', m, d } (src/streaks_wire.js): on every
// change, every STREAK_NET.every s, and every STREAK_NET.live s while a sentry is up, so a late joiner has it within
// a second. Players ask with { t: 'ku', k, ... }. Every client draws the state (src/streaks_view.js,
// src/streaks_strike_play.js) and runs its own player's key, preview and crate take (src/streaks_local.js).
// The rewards run in the team modes only (Team Deathmatch, Hold), never in practice, and only with the room switch on
// (rules field 'ks', default by preset: src/streaks_rules.js streaksOn). Everything goes at the end of the match,
// with a new match, and with its owner when the owner leaves.
import { RULES } from './config.js';
import { NET, NET_LIMITS as L } from './config_net.js';
import { takeBudget } from './net_rate.js';
import { STREAK_NET as N, STREAK_WEAPONS, SENTRY } from './config_streaks.js';
import { streaksOn, rowOf } from './streaks_rules.js';
import { encodeKs } from './streaks_wire.js';
import { hostKill, hostStep, request } from './streaks_host.js';
import { botsThink } from './streaks_bots.js';
import { localFrame, send } from './streaks_local.js';
import { createStreakModels } from './streaks_models.js';
import { createStreakView } from './streaks_view.js';
import { createStrikeFx } from './streaks_strike_play.js';
import { createStreakHud, hudModel } from './streaks_hud.js';
import { hitPlausible, inDanger, lastShellAt } from './streaks_strike.js';
import { rayTurret as rayOne } from './streaks_turret.js';
import { ageCrate } from './streaks_crate.js';
import { st } from './streaks_hud.js';
import { shortKey } from './keybind_text.js';

// team modes with rewards; a flag carrier may use them too (only specials are barred to a carrier: the design notes)
const TEAM_MODES = new Set(['tdm', 'hold', 'ctf', 'coop']);
const emptyState = () => ({ rows: {}, seq: 0, turrets: [], crates: [], strikes: [] });
const SEND_MIN = 0.05; // s: changes closer together than this share one snapshot

export class Streaks {
  constructor(game) {
    this.g = game;
    this.models = createStreakModels(game.scene);
    this.view = createStreakView(game, this.models);
    this.strikeFx = createStrikeFx(game, this.view.rings);
    this.hud = createStreakHud(typeof document !== 'undefined' ? document : null);
    this.grenades0 = RULES.grenades;
    if (game.roster) game.roster.streaks = this;
    this._reset(null);
  }

  _reset(matchId) {
    this.S = emptyState();
    this.matchId = matchId; this.nextId = 0; this.dirty = false; this.netT = 0; this.sentT = 0; this.seenQ = -1;
    this.mode = null; this.holdFire = false; this.bad = ''; this.prevRow = null; this.prevMine = null;
    this.lastReq = new Map(); this.reqBudget = new Map(); this.hurtBudget = new Map(); this.botMemo = new Map(); this.taken = new Set(); this.takeAt = new Map();
    this.ksBudget = new Map(); // the host's snapshot rate (one entry: the host)
  }

  // the reward meshes, parked out of sight until used: the match warm-up draws them once behind the veil
  // (src/match_draw.js) so their programs are linked and checked there, not at the first strike in play
  drawRoots() { return [this.models.root]; }

  // the rewards run in this match right now (not during the start countdown: everyone is held at the spawn)
  active() {
    const g = this.g, T = g.tdm;
    return !!T && !T.over && !T.practice && !T.counting && TEAM_MODES.has(g.mode) && g.state === 'live' && streaksOn(T.rules);
  }
  now() { return this.g._tdmNow ? this.g._tdmNow() : this.g.time * 1000; }
  // a request of this client's player: decided at once on the host, else sent to it
  use(q) { return send(this, q); }
  blocksFire() { return !!this.mode || (this.holdFire && !!this.g.input?.btn?.[0]); }

  // everything goes (nothing to do when nothing runs: this is called every frame outside a match)
  clear() {
    if (this.matchId === null) return;
    this._reset(null);
    this.view.hideAll(); this.strikeFx.reset(); this.hud.hide(); this._touch(false);
  }

  // a death in a team match (src/mode_tdm_score.js _tdmKillEvent, on every client once per victim and life)
  onKill(k) { if (this.g.isHost && this.active()) hostKill(this, k); }

  step(dt) {
    if (!this.active()) { this.clear(); return; }
    const g = this.g;
    if (this.matchId !== g.tdm.id) { this.clear(); this._reset(g.tdm.id); }
    const now = this.now();
    if (g.isHost) { hostStep(this, dt, now); botsThink(this, dt, now); this._sendTick(dt); }
    else this.S = { ...this.S, crates: this.S.crates.map((c) => ageCrate(c, dt)) };
    this.strikeFx.frame(this.S, now, dt);
    this.view.sync(this.S, dt);
    localFrame(this);
    this._mine();
    this._draw(now);
  }

  _sendTick(dt) {
    const g = this.g;
    this.netT += dt; this.sentT += dt;
    if (!g.mp || !g.net) { this.dirty = false; return; }
    const every = this.S.turrets.length ? N.live : N.every;
    if (!((this.dirty && this.sentT >= SEND_MIN) || this.netT >= every)) return;
    this.netT = 0; this.sentT = 0; this.dirty = false;
    this.S = { ...this.S, seq: this.S.seq + 1 };
    g.net.send({ t: 'ks', m: g.tdm.id, d: encodeKs(this.S), ts: Math.round(g.net.serverNow()) });
  }

  // the host's snapshot (checked: src/net_validate.js), or a player's request on the host
  onNet(d, f) {
    const g = this.g;
    if (!this.active()) return;
    const now = g.net?.serverNow ? g.net.serverNow() : g.time * 1000;
    if (d.t === 'ku') { if (g.isHost && f !== g.myId && d.ts >= now - NET.hitWindow) request(this, f, d); return; } // a stale ask is dropped
    if (d.t !== 'ks' || g.isHost || d.m !== g.tdm.id || d.d.q <= this.seenQ) return;
    if (!takeBudget(this.ksBudget, f, now, 1, L.ksRate, L.ksBurst)) return;
    if (this.matchId !== g.tdm.id) { this.clear(); this._reset(g.tdm.id); }
    this.seenQ = d.d.q;
    const rows = Object.fromEntries(d.d.p.map((r) => [r.id, { n: r.n, t3: r.t3, t5: r.t5 }]));
    this.S = { rows, seq: d.d.q, turrets: d.d.t, crates: d.d.c, strikes: d.d.a };
  }

  // a victim's check of a remote 'hit' of a reward (src/net_game.js): the reward must exist and be able to reach
  hitOk(d) {
    if (d.w === STREAK_WEAPONS.strike) {
      const v = this.g.roster.get(d.v)?.ent?.body, now = this.now();
      return !!v && this.S.strikes.some((s) => s.owner === d.s && hitPlausible(s, v.x, v.z, now));
    }
    if (d.w === STREAK_WEAPONS.sentry) return this.S.turrets.some((s) => s.owner === d.s);
    return true;
  }

  // the nearest hostile sentry on a ray (src/combatants.js rayHit): { t, owner } or null
  rayTurret(shooterId, ox, oy, oz, dx, dy, dz, maxT) {
    if (!this.S.turrets.length) return null;
    const team = this.g.roster.teamOf(shooterId);
    let best = null;
    for (const s of this.S.turrets) {
      if (s.team === team) continue;
      const t = rayOne(s, ox, oy, oz, dx, dy, dz, best ? best.t : maxT);
      if (t !== null) best = { t, owner: s.owner };
    }
    return best;
  }

  // damage to a sentry (a bullet through src/hits.js, a blast through src/blast.js): the host decides
  hurtTurret(ownerId, dmg, weapon, shooterId) {
    if (!this.active() || !(dmg > 0)) return;
    this.use({ k: 'hurt', o: ownerId, s: shooterId, dmg: Math.round(dmg * 10) / 10, w: weapon });
  }

  // an explosion this client owns (src/blast.js): enemy sentries inside it take its falloff damage
  blast(pos, o) {
    if (!this.active() || !this.S.turrets.length) return;
    const team = this.g.roster.teamOf(o.owner);
    for (const s of this.S.turrets) {
      if (s.team === team) continue;
      const d = Math.hypot(s.x - pos.x, s.y + SENTRY.sphereY - pos.y, s.z - pos.z);
      if (d < o.radius) this.hurtTurret(s.owner, o.dmg * (1 - d / o.radius), o.weapon || 'grenade', o.owner);
    }
  }

  onSentryGone(s, why) { if (s.owner === this.g.myId && why === 'broken') this.hud.note(st('sentryDown'), this.g.time); }

  // a client's own sentry vanished early: say so
  _mine() {
    const g = this.g, mine = this.S.turrets.find((s) => s.owner === g.myId) || null;
    if (!g.isHost && this.prevMine && !mine && this.prevMine.left > 1) this.hud.note(st('sentryDown'), g.time);
    this.prevMine = mine;
  }

  _warn(now) {
    const p = this.g.player, me = this.g.roster.local;
    if (!p?.alive || !me) return null;
    for (const s of this.S.strikes) {
      if (now < s.t0 || now >= lastShellAt(s) || !inDanger(s, p.body.x, p.body.z)) continue;
      return s.team === me.team ? 'ally' : 'enemy';
    }
    return null;
  }

  _draw(now) {
    const g = this.g, row = rowOf(this.S, g.myId);
    this.hud.draw(hudModel({ on: true, row, mode: this.mode, warn: this._warn(now), bad: this.mode ? this.bad : '', touch: !!g.touchMode, key: shortKey(g.keybinds?.streakUse || 'KeyT'), wave: g.coop?.st?.wave }), g.time);
    this._touch(!!(row.t3 || row.t5 || this.mode));
  }

  // the touch REWARD button exists while a reward is held (or out)
  _touch(on) {
    if (this.touchOn === on) return;
    this.touchOn = on;
    this.g.input?.setActionEnabled?.('streak', on);
  }
}

