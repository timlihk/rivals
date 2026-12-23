// Team Deathmatch authority: every client shows each kill in its feed at once; the
// host alone scores it (tdm_rules.applyKill, idempotent per victim and life), broadcasts 'sc' on every change
// and every TEAM.scEvery s, and decides the end ('end' { mode: 'tdm', win, sc, st }; st: the per-player stats of
// mode_tdm_stats.js). Clients take the score only from 'sc' (merge) and end on the host's 'end'; as a safety
// they end TDM_SAFETY s after their clock reached zero with no 'end'. The clock: t0 + dur - server time
// (offline: the game clock, so pausing stops it).
// Mid-match roster changes ('ros', from the host) and the leavers seen in the relay roster are applied here.
import { TEAM } from './config_team.js';
import { t } from './menu_text.js';
import { applyKill, verdict, timeLeft, snapshot, merge, dropPlayer, validSc } from './tdm_rules.js';

const KILL_LOG = 200;     // entries kept in tdm.kills
const TDM_SAFETY = 5;     // s after the clock ran out before a client ends without the host's 'end'
const teamName = (team) => t(team === 0 ? 'team.blue' : 'team.red');

export class TdmScorePart {
  _tdmNow() { return this.tdm && this.tdm.online ? this.net.serverNow() : this.time * 1000; }
  _tdmTimeLeft() { const T = this.tdm; return T?.practice ? T.dur : T ? Math.min(T.dur, timeLeft(T.t0, T.dur, this._tdmNow())) : 0; }

  // a death (from this client's own combatant or a 'kill' message): feed line once, the host scores it.
  // k: { v, s, w, head, l }; true the first time this (victim, life) is seen
  _tdmKillEvent(k) {
    const T = this.tdm;
    if (!T || T.over || T.practice) return false;
    const key = k.v + ':' + k.l;
    if (T.killSeen.has(key)) return false;
    T.killSeen.add(key);
    T.kills.push({ v: k.v, s: k.s || 0, w: k.w || 'gun', head: !!k.head, l: k.l });
    if (T.kills.length > KILL_LOG) T.kills.splice(0, T.kills.length - KILL_LOG);
    this._tdmFeedKill(k);
    this.callouts?.onKill(k);
    if (this.isHost) this._tdmScore(k);
    this.streaks?.onKill(k); // kill-streak rewards: the host counts (src/streaks_play.js)
    return true;
  }

  _tdmFeedKill(k) {
    const T = this.tdm, me = this.myId, v = T.names.get(k.v), self = !k.s || k.s === k.v;
    const s = self ? v : T.names.get(k.s);
    this.hudTeam.feed({
      killer: s ? s.n : '?', killerTeam: s ? s.team : -1, victim: v ? v.n : '?', victimTeam: v ? v.team : -1,
      weapon: k.w, head: !!k.head, killerMe: (self ? k.v : k.s) === me, victimMe: k.v === me,
    });
  }

  _tdmSys(text) { this.hudTeam.feed({ text }); }
  _tdmTeamOf(id) { const n = this.tdm.names.get(id); return n ? n.team : -1; }

  // host: one death into the score; a change goes out at once and may end the match
  _tdmScore(k) {
    const T = this.tdm, next = applyKill(T.score, { v: k.v, s: k.s, l: k.l, vTeam: this._tdmTeamOf(k.v), sTeam: this._tdmTeamOf(k.s) });
    if (next === T.score) return;
    T.score = next;
    this._meOnKill?.(k);
    this._tdmSendSc();
    this._tdmCheckEnd();
  }

  // host: the pings column of 'sc' (remote humans' own reports, my relay round trip)
  _tdmPings() {
    const out = {};
    for (const c of this.roster.list) {
      if (c.kind === 'local') out[c.id] = this.mp ? this.net.ping : 0;
      else if (c.kind === 'remote') out[c.id] = c.ping;
    }
    return out;
  }

  _tdmSnapshot() {
    const T = this.tdm;
    // the scoreboard keeps leavers' rows, but an 'sc' has at most TEAM.scRowsMax: drop the oldest leavers
    let s = T.score;
    for (const id of Object.keys(s.tab).map(Number)) {
      if (Object.keys(s.tab).length <= TEAM.scRowsMax) break;
      if (!this.roster.get(id)) s = dropPlayer(s, id);
    }
    T.score = s;
    return snapshot(s, this._tdmPings());
  }

  _tdmSendSc() {
    const T = this.tdm;
    if (!T) return;
    T.scT = 0;
    if (T.online && this.isHost) this.net.send({ t: 'sc', ...this._tdmSnapshot() });
  }

  _tdmCheckEnd() {
    const T = this.tdm;
    if (!T || T.over || !this.isHost) return;
    const v = verdict(T.score, this._tdmTimeLeft());
    if (!v) return;
    if (T.online) {
      T.st = this._statRows();
      const mx = this._meExtraRows?.();
      T.mx = mx;
      this.net.send({ t: 'end', mode: 'tdm', win: v.win, sc: this._tdmSnapshot(), st: T.st, ...(mx ? { mx } : {}) });
      this.net.flush();
    }
    this._tdmEnd(v.win);
  }

  // per frame: the host's resync and verdict, the clients' safety end
  _tdmScoreFrame(dt) {
    const T = this.tdm;
    if (!T || T.over || this.state !== 'live') return;
    if (this.isHost) {
      T.scT += dt;
      if (T.scT >= TEAM.scEvery) this._tdmSendSc();
      this._tdmCheckEnd();
      return;
    }
    T.zeroT = this._tdmTimeLeft() > 0 ? 0 : T.zeroT + dt;
    if (T.zeroT >= TDM_SAFETY) this._tdmEnd(verdict(T.score, 0).win);
  }

  // the host's in-match messages (already validated, sender checked): 'sc', 'end', 'ros'
  _onTeamMatchMsg(d) {
    if (this._tdmDefer(d)) return;
    const T = this.tdm;
    if (!T || this.isHost) return;
    if (d.t === 'sc') {
      T.score = merge(T.score, d);
      // the pings column only from a well-formed snapshot (merge has just refused anything else: no throw, no change)
      if (validSc(d)) T.pings = Object.fromEntries(d.tab.map((r) => [r[0], r[3]]));
      if (d.st) this._statTake(d.st);
      if (d.mx) this._meTakeExtra?.(d.mx);
    }
    else if (d.t === 'end') {
      T.score = merge(T.score, d.sc);
      if (d.st) T.st = d.st;
      if (d.mx) this._meTakeExtra?.(d.mx);
      this._tdmEnd(d.win);
      this._statReport(true); // my last shots, so the host's table is final (it sends it again)
      this.net.flush();
    }
    else if (d.t === 'ros' && !T.over) this._tdmApplyRos(d.roster);
  }

  // a client takes the host's mid-match roster: joiners and new bots in, retired bots and leavers out
  _tdmApplyRos(list) {
    const R = this.roster, want = new Set(list.map((r) => r.id));
    for (const c of R.list) if (c.kind !== 'local' && !want.has(c.id)) this._tdmGone(c.id);
    for (const r of list) {
      if (R.get(r.id) || r.id === this.myId) continue;
      this._tdmAdd(r, this.net.hostId);
      if (!r.bot) this._tdmSys(t('tm.joined', { name: r.n, team: teamName(r.team) }));
    }
  }

  // a combatant leaves the match (a human who left the room, a retired bot); its score row stays
  _tdmGone(id) {
    const T = this.tdm, c = this.roster.get(id);
    if (!T || !c || c.kind === 'local') return;
    this.removeCombatant(id);
    if (c.kind === 'remote') this._tdmSys(t('tm.left', { name: c.name || t('tm.aPlayer') }));
    if (this.spectate.target === id) this.spectate.lost();
  }

  // every client: humans no longer in the relay's roster are gone at once (the host's 'ros' follows)
  _tdmRelayLeavers() {
    if (!this.tdm || !this.mp) return;
    const ids = new Set(this.net.roster.map((m) => m.id));
    for (const c of this.roster.list) if (c.kind === 'remote' && !ids.has(c.id)) this._tdmGone(c.id);
  }
}
