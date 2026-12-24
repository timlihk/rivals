// The host's side of the team lobby and of a live team match's roster. Mixed
// into Game. The host changes game.lobby only through lobby_state.js and re-broadcasts it ('lobby') on every
// change and every join. While a match is live:
//   late join    the joiner gets a team (autoTeam), a targeted 'start' (relay to) with the current score,
//                roster, t0 and dur; everyone else a 'ros'. A bot on the joiner's team is retired at its next
//                death (at once when it is dead, or when the match would exceed TEAM.maxPlayers).
//   leave        the leaver's avatar goes on every client (lobby_net.js / mode_tdm_score.js); with fill on a
//                bot takes the place ('ros'). The match goes on with whoever is left.
import { settlePractice } from './shared_practice.js';
import { BUILD } from './lobby.js';
import { TEAM } from './config_team.js';
import { pickWeather } from './weather_presets.js';
import { withChange, wireChange } from './weather_change_plan.js';
import { applyWant, syncMembers, setLive, startRoster, lobbyMessage, canStart, planBots, withoutBot, withoutSurplusBots } from './lobby_state.js';
import { veil } from './hud_veil.js';
import { t } from './menu_text.js';
import { wireRules } from './rules.js';
import { PREP_CAPS, createLoadingGate } from './loading_gate.js';
import { prepShare, waitShare } from './load_progress.js';
import { presentBehindVeil, finishLoading } from './start_present.js';
import { takeBudget } from './net_rate.js';
import { NET_LIMITS } from './config_net.js';

const SOCKET_WAIT_MS = 10000; // a host that lost its socket while loading waits this long for seat recovery

const SEED_MAX = 4294967296;

export class TeamHostPart {
  // the host's new lobby: broadcast when it changed, bots of a live match follow, the view redraws
  _lobbySet(next) {
    if (!next || !this.isHost) return;
    // the results screen of a finished match: no match code retires surplus bots there, and a lobby of more
    // than TEAM.maxPlayers entries is refused by every guest (a member's team choice can add one)
    if (this.tdm?.over && next.live) next = withoutSurplusBots(next);
    const changed = next !== this.lobby;
    this.lobby = next;
    if (changed) this._lobbyBroadcast();
    if (changed && this._tdmLive() && next.live && this._tdmSyncBots()) this._tdmSendRos();
    this._lobbyRender();
  }

  _lobbyBroadcast(to) {
    if (!this.lobby || !this.teamCtx || !this.teamCtx.online) return;
    // over: the live match has finished and the host is on its end screen. Someone in the lobby (a joiner) is
    // told to wait for the next match instead of "you will be dropped in a moment", which never happens then.
    const over = this.lobby.live && !!this.tdm?.over;
    this.net.send(over ? { ...lobbyMessage(this.lobby), over: true } : lobbyMessage(this.lobby), to);
  }

  _tdmLive() { return !!(this.tdm && !this.tdm.over && this.state === 'live'); }

  _tdmAdmit(f) {
    if (!this._tdmLive() || !this.lobby?.live || this.roster.get(f)) return false;
    const m = this.lobby.members.find((member) => member.id === f);
    if (!m || m.ver !== BUILD) return false;
    if (this.mode === 'coop' && m.team !== 0) return false; // the co-op team is full: this one waits in the lobby
    this._tdmAdd({ id: f, n: m.n, team: m.team, bot: 0 }, this.net.me);
    this._tdmSys(t('tm.joined', { name: m.n, team: t(m.team === 0 ? 'team.blue' : 'team.red') }));
    const botsChanged = this._tdmSyncBots();
    if (botsChanged) this._lobbyBroadcast();
    else this._lobbyBroadcast(f);
    this._tdmSendRos([f]);
    this._tdmSendStart(f);
    this._tdmSendSc();
    this.net.flush?.();
    return true;
  }

  // a member's request ('want', or a duel-style 'ver' hello in a team room)
  _hostWant(f, w) {
    if (!this.lobby || !this.isHost) return;
    // each change re-broadcasts the lobby from the host's relay budget: a per-member budget keeps a flood off it
    const now = this._netNow ? this._netNow() : performance.now();
    if (!takeBudget(this._wantBudget || (this._wantBudget = new Map()), f, now, 1, NET_LIMITS.wantRate, NET_LIMITS.wantBurst)) return;
    if (!this.lobby.members.some((m) => m.id === f)) {
      if (Array.isArray(this.net?.roster) && this.net.roster.some((r) => r.id === f)) {
        this.lobby = syncMembers(this.lobby, this.net.roster);
      }
      if (!this.lobby.members.some((m) => m.id === f)) {
        (this._pendingWant ||= new Map()).set(f, w);
        return;
      }
    }
    const prev = this.lobby;
    const next = applyWant(prev, f, w);
    if (this._tdmLive() && next.live) {
      this.lobby = next;
      const botsChanged = (next !== prev || next.members.length + next.bots.length > TEAM.maxPlayers) ? this._tdmSyncBots() : false;
      if (next !== prev || botsChanged) this._lobbyBroadcast();
      if (botsChanged) this._tdmSendRos([f]);
      this._lobbyRender?.();
      if (w.ver === BUILD) this._tdmAdmit(f);
      return;
    }
    this._lobbySet(next);
  }

  // the relay's roster changed: members in step; a live match takes joiners and replaces leavers
  _hostRoster() {
    const L = this.lobby;
    if (!L || !this.isHost) return;
    this.lobby = syncMembers(L, this.net.roster);
    if (this.tdm?.over && L.live) { // on the end screen: say who arrived, and that Rematch takes them in
      const joined = this.lobby.members.filter((m) => !L.members.some((o) => o.id === m.id)).map((m) => m.n);
      if (joined.length) this.hud?.toast?.(t('lb.joinedRematch', { names: joined.join(', ') }), 4000);
    }
    if (this._pendingWant?.size) {
      const present = new Set((this.net.roster || []).map((r) => r.id));
      for (const [id, w] of [...this._pendingWant]) {
        if (!present.has(id)) { this._pendingWant.delete(id); continue; }
        if (this.lobby.members.some((m) => m.id === id)) {
          this._pendingWant.delete(id);
          this.lobby = applyWant(this.lobby, id, w);
        }
      }
    }
    if (this._tdmLive() && this.lobby.live) {
      const botsChanged = this._tdmSyncBots();
      this._lobbyBroadcast();
      if (botsChanged) this._tdmSendRos();
      for (const m of this.lobby.members) {
        if (m.ver === BUILD && !this.roster.get(m.id)) this._tdmAdmit(m.id);
      }
      this.net.flush?.();
    } else {
      if (this.lobby.live && this.tdm?.over) this.lobby = withoutSurplusBots(this.lobby); // a joiner at the results
      this._lobbyBroadcast();
    }
    this._lobbyRender();
  }

  // the match's bots follow the lobby's: new ones join now, surplus ones are retired; true when changed
  _tdmSyncBots() {
    const L = this.lobby, R = this.roster;
    let changed = false;
    for (const b of L.bots) {
      if (R.get(b.id)) continue;
      const c = this._tdmAdd({ id: b.id, n: b.n, team: b.team, bot: 1, diff: b.diff }, R.me);
      if (c) this._tdmSpawnAt(c, this._tdmPickSpawn(c));
      changed = true;
    }
    for (const c of R.list) if (c.kind === 'bot' && !L.bots.some((b) => b.id === c.id)) { this.removeCombatant(c.id); changed = true; }
    for (const id of planBots(this.lobby).remove) {
      const c = R.get(id);
      if (!c || !c.ent || !c.ent.alive || R.list.length > TEAM.maxPlayers || this.lobby.members.length + this.lobby.bots.length > TEAM.maxPlayers) { this._tdmRetire(id, true); changed = true; }
    }
    return changed;
  }

  // is this bot waiting to give its place to a human? (removed at its next respawn instead)
  _tdmRetiring(id) { return !!(this.lobby && this.isHost && this.teamCtx && planBots(this.lobby).remove.includes(id)); }

  // a bot leaves the match and the lobby (its score row stays); quiet: the caller sends 'ros' / 'lobby'
  _tdmRetire(id, quiet) {
    this.lobby = withoutBot(this.lobby, id);
    this.removeCombatant(id);
    if (quiet) return;
    this._lobbyBroadcast();
    this._tdmSendRos();
    this._lobbyRender();
  }

  _tdmRosterList() {
    return [...this.roster.list].sort((a, b) => a.id - b.id).map((c) => {
      const r = { id: c.id, n: c.name, team: c.team, bot: c.kind === 'bot' ? 1 : 0 };
      if (c.kind === 'bot' && typeof c.diff === 'string') r.diff = c.diff;
      return r;
    });
  }

  // 'ros' to everyone, or to everyone except the given ids (late joiners get a 'start' instead)
  _tdmSendRos(except = []) {
    if (!this.mp || !this.tdm) return;
    const roster = this._tdmRosterList();
    if (!except.length) { this.net.send({ t: 'ros', roster }); return; }
    const to = this.net.others.filter((id) => !except.includes(id));
    if (to.length) this.net.send({ t: 'ros', roster }, to);
  }

  // a late joiner's own 'start': the running match, with the score so far
  _tdmSendStart(id) {
    if (!this.roster.get(id) || this.lobby?.members.find(m => m.id === id)?.ver !== BUILD) return;
    settlePractice(this);
    const T = this.tdm;
    // a Hold late join also gets the points and the snapshot the match is at (mode_hold.js _holdStartFields)
    // (a Capture the Flag one the bases and the snapshot: mode_ctf.js _ctfStartFields)
    const hold = this.mode === 'hold' ? this._holdStartFields() : this.mode === 'ctf' ? this._ctfStartFields() : this.mode === 'coop' ? this._coopStartFields() : {};
    this.net.send({ t: 'start', mode: this.mode === 'hold' || this.mode === 'ctf' || this.mode === 'coop' ? this.mode : 'tdm', id: T.id, map: T.map, wx: T.wx, ws: T.ws, ...wireChange(T), t0: T.t0, dur: T.dur, rules: T.rules, roster: this._tdmRosterList(), ...hold, sc: this._tdmSnapshot() }, id);
    if (this.destruct) this.destruct.sendSet(id); // what is already broken (src/destruct.js)
  }

  // resolves true once the socket is open again (seat recovery), false after ms or when the room is gone
  _waitSocket(ms) {
    return new Promise((resolve) => {
      const end = Date.now() + ms;
      const poll = () => {
        if (this.net.open) return resolve(true);
        if (Date.now() >= end || !this.teamCtx?.online || !this.net.room) return resolve(false);
        setTimeout(poll, 100);
      };
      poll();
    });
  }

  // Start / Rematch: soldiers ready, lobby live, a new 'start' for everyone (surplus bots dropped first). Order:
  // prepare (and wait for the guests online), teamStart (t0 TEAM.startCountdown s ahead; practice: now), the first
  // frames drawn behind the overlay, the bar to 100 %, the overlay off; the countdown runs from the next frame.
  async _teamStartMatch(practice = false) {
    if (!this.isHost || !this.lobby || !this.teamCtx || this._starting) return;
    const chk = canStart(this.lobby, BUILD);
    if (!chk.ok) { this.hud.toast(chk.hint); return; }
    this._starting = true;
    this._lobbyRender();
    try {
      const L = this.lobby, w = withChange(pickWeather(L.wx, (Math.random() * SEED_MAX) >>> 0), { wxChange: L.wxc, wxStartClear: L.wxsc === true }, L.map);
      const poolCount = startRoster(L).length - 1;
      this.deploying = true;
      this._showMenuMapBg?.(false);
      this.hud?.loadingStart?.('Starting match');
      await this._paintFrame?.();
      this.audio?.init?.();
      if (this.teamCtx.online) {
        const prepId = ++this.mpId;
        this._teamPrepId = prepId;
        const peers = this.net.others.filter(id => L.members.some(m => m.id === id && m.ver === BUILD));
        const totalPlayers = 1 + peers.length;
        let hostDone = false;
        const broadcastProg = () => {
          const done = (hostDone ? 1 : 0) + gate.readyCount;
          if (peers.length) this.net.send({ t: 'prepProg', id: prepId, done, total: totalPlayers }, peers);
          if (hostDone && this._teamPrepId === prepId) {
            this.hud?.loading?.(waitShare(done, totalPlayers), `Waiting for other players (${done}/${totalPlayers})`);
          }
        };
        const gate = createLoadingGate({
          expectedIds: peers,
          capMs: PREP_CAPS.gateMs,
          onProgress: () => broadcastProg(),
        });
        this._teamGate = gate;
        this._teamGatePeers = peers;
        if (peers.length) {
          // sp: the specials switch, which the 'start' carries in its rules. A guest prepares from this message and
          // again from the 'start'; with the same answer to "specials?" the second one finds everything done.
          this.net.send({ t: 'prep', id: prepId, mode: practice ? 'tdm' : L.mode, map: L.map, wx: w.wx, ws: w.ws, n: poolCount, sp: L.rules?.specials ? 1 : 0, ...wireRules(L.rules) }, peers);
          this.net.flush();
        }
        try {
          if (typeof this.prepareMatch === 'function') {
            await this.prepareMatch({
              map: L.map, weather: w.wx, weatherSeed: w.ws,
              primary: this.settings?.primary, specials: !!L.rules?.specials,
              poolCount, team: true,
              countdownMs: practice ? 0 : TEAM.startCountdown * 1000,
              onProgress: (f, t) => { if (this._teamPrepId === prepId) this.hud?.loading?.(prepShare(f), t); },
            });
          } else if (typeof this._teamPool === 'function') {
            await this._teamPool(poolCount);
          }
          hostDone = true;
          broadcastProg();
          const res = await gate.promise;
          if (res.reason === 'abort') return;
        } finally {
          if (this._teamGate === gate) { this._teamGate = null; this._teamGatePeers = null; this._teamPrepId = 0; }
        }
      } else {
        if (typeof this.prepareMatch === 'function') {
          await this.prepareMatch({
            map: L.map, weather: w.wx, weatherSeed: w.ws,
            primary: this.settings?.primary, specials: !!L.rules?.specials,
            poolCount, team: true,
            countdownMs: practice ? 0 : TEAM.startCountdown * 1000,
            onProgress: (f, t) => this.hud?.loading?.(prepShare(f), t),
          });
        } else if (typeof this._teamPool === 'function') {
          await this._teamPool(poolCount);
        }
      }
      // the socket dropped while this page loaded (the relay holds the seat): wait for it, briefly, instead of
      // starting an offline match in an online room that no guest would ever see
      if (this.teamCtx?.online && !this.net.open && !(await this._waitSocket(SOCKET_WAIT_MS))) {
        this.hud.toast(t('lb.lostLoading'), 5000);
        return;
      }
      if (!this.teamCtx || !this.isHost || !this.lobby) return;
      const ready = canStart(this.lobby, BUILD);
      if (!ready.ok) { this.hud.toast(ready.hint); return; }
      this.lobby = setLive(this.lobby, false);
      this._lobbySet(setLive(this.lobby, true));
      // Use a scoreless team session for both modes. Preserve the lobby selection for the real match.
      const rules = practice ? { ...this.lobby.rules, practice:true } : this.lobby.rules;
      const started = this.teamStart({ map:this.lobby.map, wx:w.wx, ws:w.ws, wc:w.wc, rules, dur:rules.mins * 60000,
        roster:startRoster(this.lobby), mode:practice ? 'tdm' : this.lobby.mode, limit:rules.limit });
      if (this.teamCtx.online && this._tdmLive()) {
        for (const m of this.lobby.members) {
          if (m.ver === BUILD && !this.roster.get(m.id)) this._tdmAdmit(m.id);
        }
      }
      // the arena's first frames behind the overlay, then 100 %: the countdown, its banner and "Fight" come from
      // the first frames after the overlay has gone (src/team_countdown.js)
      if (started) {
        await presentBehindVeil(this);
        await finishLoading(this);
      }
    } finally {
      this._starting = false;
      this.deploying = false;
      this.hud?.loadingDone?.();
      this._lobbyRender();
    }
  }
}
