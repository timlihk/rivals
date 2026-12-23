// Hold mode (capture points) as a team mode next to 'tdm'. Mixed into Game after the Team
// Deathmatch parts, which it reuses rather than copies: roster, teams, spawns, respawns, spectating, the feed,
// the scoreboard, the end flow and the lobby are all mode_tdm*.js / lobby_*.js. This file is the rules seam:
//   host     a fixed-step dom_rules.step over every living combatant (players and bots), the pooled events
//            read in the same tick, `{ t:'dom', d }` snapshots at HOLD.wireHz and at once on an event, kills
//            counted (never scored), the match ended by the rules' verdict
//   client   the host's snapshots decoded and drawn; it never steps, scores or decides a winner
//   teamStart({ mode: 'hold' }) is the entry, so the lobby's Start, a late join and a rematch all come here
// Everything the surface needs (score bar, clock, point badges, world markers) reads the same state.
import { HOLD } from './config_hold.js';
import { DOM } from './dom_config.js';
import { TdmLifePart } from './mode_tdm_life.js';
import { holdWaveAt } from './hold_wave.js';
import { MAPS } from './maps.js';
import { respawnDelay } from './rules.js';
import { TdmPart } from './mode_tdm.js';
import { TdmScorePart } from './mode_tdm_score.js';
import { TdmHudPart } from './mode_tdm_hud.js';
import { TdmEndPart } from './mode_tdm_end.js';
import { createState, step, noteKill, anchors, normRules as normDom, PHASE } from './dom_rules.js';
import { domSnapshot, domState, domPayload } from './dom_wire.js';
import { assignHoldBots, installHoldGoal } from './dom_bot_goal.js';
import { holdPlacement, pointTriples } from './hold_points.js';
import { holdSpawn } from './hold_spawn.js';
import { HoldView } from './hold_view.js';
import { createHoldBoard, holdBoardRow } from './hud_hold.js';
import { applyKill, mvp } from './tdm_rules.js';
import { statsById } from './match_stats.js';
import { t } from './menu_text.js';

export const HOLD_CAPABLE_MAPS = new Set(['port', 'town', 'hkcentral', 'oceanpark', 'school', 'peak']);

export class HoldPart {
  // ---------------------------------------------------------------- start / stop
  // called by teamStart (mode_tdm.js) once the roster and the match object exist; false when the map cannot
  // host the mode (the host is the only one who places points, so only it can refuse)
  _holdBegin(o = {}, remote = false) {
    const host = !!this.isHost;
    const pts = host ? this._holdPlace() : this._holdRemotePoints(o.pts);
    if (!pts) {
      if (host) { this.hud.toast(t('hold.notHere'), 4000); this.teamStop(); }
      return false;
    }
    const dur = Math.max(DOM.durationMin, Math.round((this.tdm.dur || DOM.duration * 1000) / 1000));
    const limit = Number.isInteger(o.limit) && o.limit > 0 ? o.limit : (this.tdm.rules && this.tdm.rules.limit);
    const rules = normDom({ limit, dur });
    const D = {
      host, rules, pts, bad: 0, sendT: 1, acc: 0, assignT: 0, board: createHoldBoard(),
      st: host ? createState({ points: pts, rules }) : (domState(o.dom, { points: pts, rules }) || createState({ points: pts, rules })),
      inputs: [], buf: null,
    };
    this.dom = D;
    if (!this._holdView) this._holdView = new HoldView(this);
    installHoldGoal();
    this._holdView.sync(D.st, 0);
    return true;
  }

  // does this map offer Hold? (placePoints on the loaded arena, or static known support before arena build)
  _holdOffers(key) {
    const m = MAPS[key];
    if (!m) return false;
    if (this.mapKey !== key || !this.physics || !this.nav) return HOLD_CAPABLE_MAPS.has(key);
    const p = holdPlacement(m, this.physics, this.nav);
    return !!(p && p.ok);
  }

  // one predicate object for lobby_state.js (it never builds a new one per applySet)
  _holdMapFnOnce() {
    return this._holdFn || (this._holdFn = (key) => this._holdOffers(key));
  }

  // the three points of this map (placePoints, cached per map); null when the map does not offer Hold
  _holdPlace() {
    const p = holdPlacement(this.map, this.physics, this.nav);
    return p && p.ok ? pointTriples(p.points) : null;
  }

  // a guest's points come from the host's 'start' (three [x, y, z]); a wire-invalid list is placed locally
  _holdRemotePoints(list) {
    const out = [];
    for (let i = 0; i < DOM.points; i++) {
      const p = list && list[i];
      const x = Array.isArray(p) ? p[0] : NaN, y = Array.isArray(p) ? p[1] : NaN, z = Array.isArray(p) ? p[2] : NaN;
      if (![x, y, z].every((v) => Number.isFinite(v) && Math.abs(v) <= 1e4)) return this._holdPlace();
      out.push([x, y, z]);
    }
    return out;
  }

  // the extra fields of a Hold 'start' (mode_tdm.js): the three points, the score limit and the snapshot the
  // joiner starts from, so a late join draws the match as it stands instead of from zero
  _holdStartFields() {
    const D = this.dom;
    if (!D) return {};
    return { pts: D.pts.map((p) => [p[0], p[1], p[2]]), limit: D.rules.limit, dom: domSnapshot(D.st).d };
  }

  // the banner and the one-line brief, at the start of the countdown (mode_tdm.js _tdmBanner)
  _holdUi() {
    const D = this.dom, me = this.roster.local;
    if (!D) return;
    const mins = Math.round(D.rules.dur / 60);
    this.hud.banner(t('hold.title'), t('hold.brief', { n: D.rules.limit, mins, team: t(me && me.team === 1 ? 'team.red' : 'team.blue') }), '', 3);
  }

  // a kill in Hold: the same 'sc' rows as TDM (per-player K/D for the scoreboard) but the team score comes
  // from the rules, and a kill itself never scores
  _tdmScore(k) {
    if (this.mode !== 'hold') return TdmScorePart.prototype._tdmScore.call(this, k);
    const T = this.tdm, D = this.dom;
    if (!T || !D || !D.st || !this.isHost) return;
    const vTeam = this._tdmTeamOf(k.v), sTeam = this._tdmTeamOf(k.s);
    const next = applyKill(T.score, { v: k.v, s: k.s, l: k.l, vTeam, sTeam });
    if (next !== T.score) { T.score = next; this._meOnKill?.(k); this._tdmSendSc(); }
    noteKill(D.st, sTeam, vTeam);
    this._holdSend(0, true);
  }

  // the match's per-frame authority; TDM's own frame runs untouched in 'tdm'
  _tdmScoreFrame(dt) {
    if (this.mode !== 'hold') return TdmScorePart.prototype._tdmScoreFrame.call(this, dt);
    const D = this.dom;
    if (!D || !this.tdm || this.tdm.over || this.state !== 'live') return;
    if (D.host) this._holdHostTick(dt);
  }

  // ---------------------------------------------------------------- host rules tick
  _holdHostTick(dt) {
    const D = this.dom, st = D.st;
    D.acc = Math.min(D.acc + dt, HOLD.step * HOLD.maxSteps);
    let dirty = false;
    while (D.acc >= HOLD.step) {
      D.acc -= HOLD.step;
      this._holdInputs();
      step(st, D.inputs, HOLD.step);
      if (this._holdEvents(st)) dirty = true;
      if (st.phase === PHASE.over) break;
    }
    D.assignT -= dt;
    if (D.assignT <= 0) { D.assignT = 1 / HOLD.assignHz; assignHoldBots(this); }
    this._holdSend(dt, dirty);
  }

  // one entry per combatant, dead ones included (the rules only count the living): the array and its objects
  // are reused, so a steady tick allocates nothing
  _holdInputs() {
    const out = this.dom.inputs, away = this.net?.recovery?.away;
    let n = 0;
    for (const c of this.roster.list) {
      const e = c.ent;
      const p = out[n] || (out[n] = { id: 0, team: -1, alive: false, x: 0, z: 0 });
      p.id = c.id; p.team = c.team;
      // a remote player whose page is away (its seat held) stands frozen at its last position: it does not hold
      p.alive = !!(e && e.alive && !(e.remote && !c.seen) && !(e.remote && away?.has(c.owner)));
      p.x = e && e.body ? e.body.x : 0; p.z = e && e.body ? e.body.z : 0;
      n++;
    }
    out.length = n;
  }

  // a rules event dirties the snapshot so guests get it on this tick. The words themselves are a diff of
  // two snapshots (src/hold_view.js), which a guest can do too: the events are not on the wire.
  _holdEvents(st) {
    let any = false;
    for (let i = 0; i < st.evN; i++) {
      const e = st.ev[i];
      if (!e || !e.type) continue;
      any = true;
      if (e.type === 'win') this._holdEnd(st.win);
    }
    return any;
  }

  // the snapshot: at HOLD.wireHz, or at once when an event changed something (dirty)
  _holdSend(dt, dirty) {
    const D = this.dom;
    if (!D || !D.host || !D.st) return;
    D.sendT += dt;
    if (!dirty && D.sendT < 1 / HOLD.wireHz) return;
    D.sendT = 0;
    if (this.mp) this.net.send({ ...domSnapshot(D.st), ts: Math.round(this.net.serverNow()) });
  }

  // the rules' verdict is the only end: the host announces it and everyone leaves through _tdmEnd
  _holdEnd(win) {
    const T = this.tdm, D = this.dom;
    if (!T || !D || T.over || !this.isHost) return;
    if (win !== 0 && win !== 1) return;
    if (this.mp) {
      T.st = this._statRows();
      const mx = this._meExtraRows?.();
      T.mx = mx;
      this.net.send({ t: 'end', mode: 'hold', win, sc: this._tdmSnapshot(), st: T.st, ...(mx ? { mx } : {}) });
      this.net.flush();
    }
    this._tdmEnd(win);
  }

  // ---------------------------------------------------------------- client side
  // a host snapshot (already checked by net_validate.js: host-only, 18 bytes, version, ranges)
  _domMsg(d) {
    const D = this.dom;
    if (!D || D.host) return;
    const st = domState(d.d, { points: D.pts, rules: D.rules });
    if (!st) { D.bad++; return; }
    D.st = st;
    if (st.phase === PHASE.over && this.tdm && !this.tdm.over) this._tdmEnd(st.win);
  }

  // unreadable snapshots (counted, never thrown); the wire check already dropped the malformed ones
  _holdBad(n = 1) { if (this.dom) this.dom.bad += n; }

  // the score bar takes the rules' score, the clock the rules' clock (TDM's frame draws the rest)
  _tdmHudFrame(dt) {
    if (this.mode !== 'hold') return TdmHudPart.prototype._tdmHudFrame.call(this, dt);
    TdmHudPart.prototype._tdmHudFrame.call(this, dt);
    const D = this.dom, t = this.hudTeam, me = this.roster.local;
    if (!D || !D.st || !t) return;
    const myTeam = me ? me.team : -1;
    t.setScore(D.st.score[0], D.st.score[1], myTeam);
    t.setClock(this._holdLeft());
    this._holdSurface(dt);
  }

  _holdLeft() {
    const D = this.dom;
    if (!D || !D.st) return 0;
    return Math.max(0, (D.st.rules.durUs - D.st.us) / 1e6);
  }

  // the rules state as plain data, for game.teamDebug() and tools/mp-test.mjs
  _holdDebug() {
    const D = this.dom;
    if (!D || !D.st) return null;
    const st = D.st;
    return {
      host: D.host, bad: D.bad, limit: D.rules.limit, dur: D.rules.dur, pts: D.pts.map((p) => [p[0], p[1], p[2]]),
      score: [...st.score], kills: [...st.kills], owner: [...st.owner], cap: [...st.cap], flip: [...st.flip],
      phase: st.phase, win: st.win, us: st.us, left: this._holdLeft(), snapshot: domPayload(st),
    };
  }

  // badges, the in-point bar and the world markers, every frame (DOM writes only when a value changes)
  _holdSurface(dt) {
    const D = this.dom;
    if (!D || !D.st || !this._holdView) return;
    this._holdView.sync(D.st, dt);
  }

  // Hold's end screen shows the points score. Captures, defends and time on point come from the local board.
  _tdmEndScreen() {
    if (this.mode !== 'hold' || !this.dom) return TdmEndPart.prototype._tdmEndScreen.call(this);
    const T = this.tdm, D = this.dom, me = this.roster.local, s = T.stats, by = statsById(this._statRows());
    const rows = this._tdmRows().map((r) => {
      const extra = by[r.id] ? by[r.id] : (r.me ? { dmg: s.dealt, heads: s.heads, acc: s.shots ? Math.min(1, s.hits / s.shots) : 0 } : null);
      const b = holdBoardRow(D.board, r.id);
      return extra ? { ...r, ...extra, cap: b.cap, def: b.def, time: b.time } : { ...r, cap: b.cap, def: b.def, time: b.time };
    });
    this.hudTeam.end({
      show: true, win: T.over.win, myTeam: me ? me.team : -1, score: D.st ? [...D.st.score] : [0, 0], rows,
      mvp: mvp(T.score), isHost: this.isHost,
      onRematch: () => this._tdmRematch(), onLobby: () => this._tdmBackToLobby(), onMenu: () => this.teamLeave(),
    });
  }

  // ---------------------------------------------------------------- respawns
  // A Hold bot waits for the wave. The local player, and every death outside Hold, keep the team timer.
  // later() takes a delay, so the absolute wave time is converted back to seconds from now.
  onOwnedDeath(c, info = {}) {
    if (this.mode !== 'hold' || !c || c.kind === 'local') {
      return TdmLifePart.prototype.onOwnedDeath.call(this, c, info);
    }
    const T = this.tdm;
    if (!T || !c.ent || this.state !== 'live') return;
    const k = { v: c.id, s: info.by || 0, w: info.weapon || 'gun', head: !!info.head, l: c.ent.life };
    if (this.mp) this.net.send({ t: 'kill', ...k });
    this._tdmKillEvent(k);
    const life = c.ent.life, id = T.id, now = Number.isFinite(this.time) ? this.time : 0;
    this.later(holdWaveAt(now, HOLD.wave, respawnDelay(this)) - now, () => this._tdmBotRespawn(c.id, life, id));
  }

  // A forward respawn may use an owned point as its anchor: the nearest owned point no
  // enemy is pushing, with no enemy close to it and none seeing it. Null keeps the normal spawn rule.
  _holdAnchorSpawn(c) {
    const D = this.dom;
    if (!D || !D.st || !c || !c.ent || !c.ent.body) return null;
    const list = anchors(D.st, c.team);
    if (!list.length) return null;
    return holdSpawn(list, c.ent.body, this._tdmSides(c), this._tdmLos(), this.nav);
  }

  // ---------------------------------------------------------------- bookkeeping
  // the last match's Hold state and surface are forgotten with every other team-match view
  _tdmClear() {
    this.dom = null;
    if (this._holdView) this._holdView.hide();
    TdmPart.prototype._tdmClear.call(this);
  }
}
