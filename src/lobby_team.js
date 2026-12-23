// Team lobby flows, mixed into Game. The menu's TEAM BATTLE panel calls:
//   game.teamHost({ cap, hello })   open a room (relay cap 2..8), the lobby with you in it, the share link
//   game.teamJoin(code)      join a room; the joiner follows what the host says first: a 'lobby' -> this team
//                            lobby, a duel 'ver' hello -> the duel lobby (lobby_net.js _teamVer)
//   game.teamOffline()       the same lobby with no network: you and bots against bots (default 4 v 4)
//   game.teamLeave(msg)      close / leave the room (or the offline lobby), back to the menu; msg: a status
//   game.lobbyTest(o)        test pages only (?test): host settings without the menu's fixed lists, e.g. kills: 3
// State: game.teamCtx { online, cap, host, pending, screen, share, status } and game.lobby (lobby_state.js;
// the host's own, or the last one the host sent). The host side lives in lobby_host.js, messages and
// connection events in lobby_net.js. The soldier pool is warmed in the background while the lobby is open.
import { settingsRules } from './rules.js';
import { cleanDroneId } from './drone_rules.js';
import { BUILD, shareUrl } from './lobby.js';
import { TEAM } from './config_team.js';
import { LOCAL_ID } from './combatants.js';
import { cleanName } from './names.js';
import { teamLike } from './menu_facts.js';
import { newLobby, withMember, applyWant, applySet, moveMember, balanced, canStart } from './lobby_state.js';
import { veil } from './hud_veil.js';
import { teamLimits, lengthOfRules } from './match_length.js';
import { t } from './menu_text.js';
import { tMsg } from './text_msg.js';

// status text keys (src/text_lobby.js)
const STATUS = { host: 'lb.statusHost', member: 'lb.statusMember', offline: 'lb.offline' };

const LOBBY_WAIT = Object.freeze({
  askAgainMs: 5000, giveUpMs: 15000,
  msg: 'lb.noAnswer', // a text key
});

export class TeamLobbyPart {
  async teamHost({ cap, hello } = {}) {
    if (this._inMatch()) return;
    const net = this.net, c = Number.isInteger(cap) && cap >= 2 && cap <= TEAM.maxPlayers ? cap : TEAM.maxPlayers;
    if (this.teamCtx && this.teamCtx.online && net.open && net.host && net.room) { this._teamToLobby(); return; }
    this._teamStatus(t('lb.opening'));
    try {
      const m = hello || await net.hostRoom({ cap: c, name: this._teamName() || undefined });
      this.mpId = 0;
      this.mp = { role: 'host', map: this.settings.map };
      this._teamOpen({ online: true, cap: c, host: net.hostId });
      const me = net.roster.find((r) => r.id === net.me);
      const base = newLobby({ ...this._lobbySettings(), size: Math.max(1, Math.floor(c / 2)) });
      this.lobby = withMember(base, { id: net.me, n: this._teamName() || (me && me.n), ver: BUILD });
      this._teamToLobby();
      this.teamCtx.share = await shareUrl(m.room);
      this._lobbyRender();
    } catch (e) { if (!e.superseded) this._teamStatus(tMsg(e.message)); } // superseded: a newer press (net.js _enter)
  }

  async teamJoin(code, invite) {
    if (this._inMatch()) return;
    const room = String(code || '').toUpperCase().trim(), net = this.net;
    if (room.length !== 4) { this._teamStatus(t('lb.enterCode')); return; }
    if (this.teamCtx && this.teamCtx.online && net.open && net.room === room && this.lobby) { this._teamToLobby(); return; }
    this._teamStatus(t('lb.connecting'));
    try {
      await net.joinRoom(room, { invite, name: this._teamName() || undefined });
      if (!this.teamCtx) {
        this.mpId = 0;
        this.mp = { role: 'guest', map: this.settings.map };
        this._teamOpen({ online: true, cap: 0, host: net.hostId, pending: true });
        this._teamHello();
        this._teamAwaitLobby(this.teamCtx);
      }
      this._teamStatus(t('lb.joinedRoom', { room }));
    } catch (e) { if (!e.superseded) this._teamStatus(tMsg(e.message)); } // superseded: a newer press (net.js _enter)
  }

  // start: straight into the match (Co-op Survival's PLAY), no stop in the lobby
  teamOffline({ start = false } = {}) {
    if (this._inMatch()) return;
    this.net.close();
    this.mp = null;
    this._teamOpen({ online: false, cap: TEAM.maxPlayers, host: LOCAL_ID });
    const base = newLobby({ ...this._lobbySettings(), size: TEAM.maxTeam });
    this.lobby = withMember(base, { id: LOCAL_ID, n: this._teamName() || t('hud.player', { n: 1 }), ver: BUILD });
    this._teamToLobby();
    if (start) this._teamStartMatch();
  }

  // after the relay admitted us, the host's page must answer with its lobby: ask again once, then give up with a
  // message instead of "Waiting for the host…" for ever (a host page that never answers, a refused lobby)
  _teamAwaitLobby(ctx) {
    const waiting = () => this.teamCtx === ctx && ctx.pending && !this.lobby && this.net.open;
    setTimeout(() => { if (waiting()) this._teamHello(); }, LOBBY_WAIT.askAgainMs);
    setTimeout(() => { if (waiting()) this.teamLeave(LOBBY_WAIT.msg); }, LOBBY_WAIT.giveUpMs);
  }

  teamLeave(msg) {
    this._tdmLoading = false; this._tdmQueue = []; this._tdmPrepId = 0; this._tdmPrepWaiting = 0;
    if (this._tdmPrepTimer) { clearTimeout(this._tdmPrepTimer); this._tdmPrepTimer = null; }
    if (this.deploying) { this.deploying = false; this.hud?.loadingDone?.(); }
    this._teamGate?.abort('abort'); this._teamGate = null; this._teamGatePeers = null;
    this.teamCtx = null; this.lobby = null;
    this.mpId = 0; this._pendingWant?.clear?.();
    this._tdmClear();
    veil(null);
    if (this.hudLobby) this.hudLobby.hide();
    this.net.close();
    this.mp = null;
    this.toMenu();
    const text = msg ? tMsg(t(msg)) : ''; // a text key, or a message from the relay / the network code
    this._teamStatus(text);
    if (text) this.hud.toast(text, 3500);
  }

  lobbyTest(o = {}) {
    if (!this.params.has('test') || !this.lobby || !this.isHost) return null;
    let L = this.lobby;
    for (const k of Object.keys(o)) L = applySet(L, k, o[k], { cap: this.teamCtx && this.teamCtx.cap, test: true, holdMap: this._holdMapFnOnce() });
    this._lobbySet(L);
    return { ...this.lobby.rules };
  }

  // a new lobby's settings from the saved ones: map, weather, rule preset, Humans vs bots (on unless turned off)
  _lobbySettings() {
    const s = this.settings;
    const { kills, mins } = teamLimits(s.length);
    const coop = s.mode === 'coop' ? { mode: 'coop', diff1: s.difficulty } : {}; // the menu's Co-op Survival
    return { ...settingsRules(s), ...coop, map: s.map, wx: s.weather, wxc: s.wxChange, wxsc: s.wxStartClear === true, hvb: s.together !== false, kills, mins, noAssist: s.hostNoAssist === true, drone: cleanDroneId(s.drone) };
  }

  _teamName() { return cleanName(this.settings.name, ''); }
  _teamStatus(text) { const p = this.hud.teamPanel; if (p) p.setStatus(text || ''); }

  // a member's first word to the host: its build and name
  _teamHello() {
    const n = this._teamName();
    this.net.send(n ? { t: 'want', ver: BUILD, name: n } : { t: 'want', ver: BUILD }, this.net.hostId);
    this.net.flush?.();
  }

  _teamOpen(o) {
    this.teamCtx = { online: !!o.online, cap: o.cap || 0, host: o.host, pending: !!o.pending, screen: false, share: '', status: '' };
    if (!teamLike(this.settings.mode)) this.setSetting('mode', 'team');
    if (!o.pending) { this.selectMenuMap ? this.selectMenuMap(this.settings.map) : this.prefetchMap?.(this.settings.map); this._teamWarm(); }
  }

  // the lobby screen: no match running, the world idles behind it
  _teamToLobby() {
    if (!this.teamCtx) return;
    this._tdmLoading = false;
    veil(null);
    this._tdmClear();
    this.toMenu();
    this.hud.show('menu', false);
    this.teamCtx.screen = true;
    this._lobbyRender();
    this._teamWarm();
  }

  _lobbyRender() {
    const ctx = this.teamCtx, L = this.lobby, v = this.hudLobby;
    if (!ctx || !ctx.screen || !L || !v) return;    // the lobby world: the map's, or the page's first arena at all (a joiner whose menu preview is still
    // loading has none: without this it is built inside the team start, or a soldier is built before it)
    if (this.assetJob?.map !== L.map) this.selectMenuMap ? this.selectMenuMap(L.map) : this.prefetchMap?.(L.map);
    const online = ctx.online, me = online ? this.net.me : LOCAL_ID, hostId = online ? this.net.hostId : LOCAL_ID, isHost = me === hostId;
    const chk = canStart(L, BUILD);
    if (!this._lobbyCbs) { this._lobbyCbs = this._lobbyCallbacks(); v.setCallbacks(this._lobbyCbs); }
    v.render({
      open: true, code: online ? this.net.room : '', shareUrl: ctx.share, me, hostId, isHost, offline: !online,
      status: ctx.status || t(online ? (isHost ? STATUS.host : STATUS.member) : STATUS.offline),
      canStart: isHost && chk.ok && !this._starting, startHint: this._starting ? t('lb.starting') : chk.hint, versionHint: !!chk.version, build: BUILD, lobby: L,
      hold: this._holdOffers(L.map), holdMode: L.mode,
    });
  }

  _lobbyCallbacks() {
    const host = (fn) => { if (this.isHost && this.lobby) this._lobbySet(fn(this.lobby)); };
    return {
      onWant: (w) => this._lobbyWant(w),
      onSet: (k, val) => {
        host((L) => applySet(L, k, val, { cap: this.teamCtx && this.teamCtx.cap, test: false, holdMap: this._holdMapFnOnce() }));
        if (this.isHost && (k === 'rp' || k === 'rff')) this._rememberRules(); // the host's last choice
        if (this.isHost && k === 'hvb' && this.lobby) this.setSetting('together', this.lobby.hvb === true);
        if (this.isHost && (k === 'wxc' || k === 'wxsc') && this.lobby) { this.setSetting('wxChange', this.lobby.wxc); this.setSetting('wxStartClear', this.lobby.wxsc === true); }
        if (this.isHost && (k === 'len' || k === 'kills' || k === 'mins') && this.lobby) this._rememberLength();
        if (this.isHost && k === 'drone' && this.lobby) this.setSetting('drone', cleanDroneId(this.lobby.rules.drone));
        if (this.isHost && k === 'noAssist' && this.lobby) this.setSetting('hostNoAssist', this.lobby.rules.noAssist === true);
      },
      onMove: (id, team) => host((L) => moveMember(L, id, team)),
      onKick: (id) => { if (this.isHost && this.teamCtx && this.teamCtx.online && id !== this.net.me) this.net.kick(id); },
      onBalance: () => host(balanced),
      onPractice: () => this._teamStartMatch(true),
      onStart: () => this._teamStartMatch(),
      onLeave: () => this.teamLeave(),
    };
  }

  // my own change (team, name, ready): the host applies it directly, a member asks the host
  _lobbyWant(w) {
    if (!w || !this.lobby || !this.teamCtx) return;
    if (typeof w.name === 'string') { const n = cleanName(w.name, ''); if (n) this.setSetting('name', n); }
    if (this.isHost) this._lobbySet(applyWant(this.lobby, this.myLobbyId(), w));
    else this.net.send({ t: 'want', ...w }, this.net.hostId);
  }

  _rememberRules() {
    const r = this.lobby && this.lobby.rules;
    if (!r) return;
    this.setSetting('rules', r.rp || 'standard');
    this.setSetting('rulesFF', r.rff === true);
  }

  // the host's last length (Standard / Quick); custom limits leave the saved choice alone
  _rememberLength() {
    const len = lengthOfRules(this.lobby && this.lobby.rules);
    if (len !== 'custom') this.setSetting('length', len);
  }

  myLobbyId() { return this.teamCtx && this.teamCtx.online ? this.net.me : LOCAL_ID; }

  // build the soldiers of a full match in the background (one per frame), so Start is quick
  _teamWarm() {
    if (this._warming || !this.post) return;
    this._warming = this.ensurePool(TEAM.maxPlayers - 1).catch(() => 0).finally(() => { this._warming = null; });
  }

  // the soldiers for n other combatants, behind the loading veil when some are still missing
  async _teamPool(n) {
    if (this.pool.all.length >= n) return;
    const text = t('lb.soldiers');
    veil(text, 0);
    try { await this.ensurePool(n, (f) => veil(text, f)); } finally { veil(null); }
  }
}
