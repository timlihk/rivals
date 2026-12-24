// Team room messages and connection events, mixed into Game.
//   _onLobbyMsg(d, f)   net_game.js hands over 'lobby' / 'want' / 'ros' / 'sc' and the 'start' / 'end' of a team
//                       match: checked here (net_validate_lobby.js, sender rule included), then dispatched
//   _teamVer(d, f)      a duel 'ver' hello: in a team room it is a member's build; a joiner still waiting
//                       whose host speaks duel switches to the duel lobby (one Join for both room kinds)
//   _teamNetStatus(s, info)  relay roster / error / disconnect in a team room (true when handled; else the duel's code runs)
//   _onVisibility()     a hidden tab: duel and solo as before; a team match keeps you in as AFK and leaves
//                       after TEAM.afkLeave s (the host is told on return that its bots paused meanwhile)
import { BUILD } from './lobby.js';
import { TEAM } from './config_team.js';
import { cleanLobbyMsg } from './net_validate_lobby.js';
import { newLobby, promote, withMember } from './lobby_state.js';
import { veil } from './hud_veil.js';
import { PREP_CAPS } from './loading_gate.js';
import { START_BAR, prepShare, waitShare } from './load_progress.js';
import { presentBehindVeil, finishLoading } from './start_present.js';
import { remainingTeamCountdownMs, remainingCountdownMs, flushDeferredPrep } from './countdown_prep.js';
import { FAST_DEPLOY } from './config_prep.js';
import { t } from './menu_text.js';

const RELAY_MSG_MAX = 120; // characters of a relay error shown to the player

// Whether a match prepares the special weapons, as a guest answers it twice: from the host's 'prep' and from its
// 'start'. Both answers must agree: the answer is part of the key of the finished preparation
// (src/loading_gate.js warmupKey), and a different one made the guest prepare the whole match a second time. The
// 'prep' used to leave the switch out, so a standard match (specials on) was "off" there and "on" in the 'start'.
export const startSpecials = (d) => !!(d.rules?.specials || (d.rp && d.rp !== 'standard'));
export const prepSpecials = (d, lobby) => startSpecials({ rp: d.rp, rules: { specials: d.sp ?? lobby?.rules?.specials } });

export class TeamNetPart {
  _onLobbyMsg(raw, f) {
    const d = cleanLobbyMsg(raw, f, this.net.hostId);
    if (!d) return true;
    if (d.t === 'want') { if (this.teamCtx && this.teamCtx.online) this._hostWant(f, d); } else if (d.t === 'lobby') this._onLobby(d);
    else if (d.t === 'prep') this._tdmPrepMsg(d);
    else if (d.t === 'prepProg') this._tdmPrepProgMsg(d);
    else if (d.t === 'start') this._tdmStartMsg(d);
    else this._onTeamMatchMsg(d);
    return true;
  }

  // the host's lobby (mirrored). The first one opens the team lobby (a joiner from any Join button).
  _onLobby(d) {
    if (this.net.host || !this.net.room) return;
    if (!this.teamCtx || !this.teamCtx.online) {
      this.mpId = 0;
      this.mp = { role: 'guest', map: this.settings.map };
      this._teamOpen({ online: true, cap: 0, host: this.net.hostId });
      this._teamHello();
    }
    const ctx = this.teamCtx, prev = this.lobby, { t, ts, ...lobby } = d; // eslint-disable-line no-unused-vars
    if (prev && ctx.lobbyHost === this.net.hostId && lobby.seq < prev.seq) return;
    ctx.lobbyHost = this.net.hostId;
    this.lobby = lobby;
    ctx.pending = false;
    const mine = lobby.members.find((m) => m.id === this.net.me);
    if (mine && !mine.ver) this._teamHello();
    const inMatch = !!this.tdm || this.state === 'matchEnd';
    if (inMatch && !lobby.live && prev && prev.live) { this._teamToLobby(); return; } // the host went back to the lobby
    if (!ctx.screen && !inMatch && !this._tdmLoading) { this._teamToLobby(); return; }
    this._lobbyRender();
  }

  async _tdmPrepMsg(d) {
    // a finished match on the results screen is not in the way of the host's Rematch (it used to refuse the
    // 'prep', never report ready, and hold the host's gate for its full 25 s)
    const playing = () => !!this.tdm && !this.tdm.over;
    if (this.net.host || !this.teamCtx?.online || playing() || this._tdmLoading) return;
    this.resumeTeam = false; // a 'prep' is a new match: no recovery start is due
    if (this.lobby?.members.find(m => m.id === this.net.hostId)?.ver !== BUILD) return;
    this._tdmPrepId = d.id;
    this._tdmPrepWaiting = 0;
    if (this._tdmPrepTimer) { clearTimeout(this._tdmPrepTimer); this._tdmPrepTimer = null; }
    const host = this.net.hostId;
    this.deploying = true;
    this._showMenuMapBg?.(false);
    this.hud?.loadingStart?.('Starting match');
    await this._paintFrame?.();
    this.audio?.init?.();
    let sentReady = false;
    try {
      if (this._tdmPrepId !== d.id || !this.net.open || this.net.hostId !== host || playing()) return;
      if (typeof this.prepareMatch === 'function') {
        await this.prepareMatch({
          map: d.map, weather: d.wx, weatherSeed: d.ws,
          primary: this.settings?.primary, specials: prepSpecials(d, this.lobby),
          poolCount: d.n, team: true,
          countdownMs: TEAM.startCountdown * 1000,
          onProgress: (f, t) => { if (this._tdmPrepId === d.id) this.hud?.loading?.(prepShare(f), t); },
        });
      } else if (typeof this._teamPool === 'function') {
        try { await this._teamPool(d.n); } catch { /* partial pool fallback */ }
      }
      if (this._tdmPrepId === d.id && this.net.open && this.net.hostId === host && !playing()) {
        this._tdmPrepId = 0;
        this._tdmPrepWaiting = d.id;
        this.hud?.loading?.(START_BAR.waitFrom, 'Waiting for other players');
        this.net.send({ t: 'ready', id: d.id }, host);
        this.net.flush();
        sentReady = true;
        this._tdmPrepTimer = setTimeout(() => {
          this._tdmPrepTimer = null;
          if (this._tdmPrepWaiting === d.id && !playing()) {
            this._tdmPrepWaiting = 0;
            this.deploying = false;
            this.hud?.loadingDone?.();
          }
        }, PREP_CAPS.gateMs + 5000);
      }
    } finally {
      if (!sentReady && !this._tdmLoading && !this._tdmPrepWaiting) {
        this.deploying = false;
        this.hud?.loadingDone?.();
      }
    }
  }

  _tdmPrepProgMsg(d) {
    if (this.net.host || !this._tdmPrepWaiting || d.id !== this._tdmPrepWaiting) return;
    this.hud?.loading?.(waitShare(d.done, d.total), `Waiting for other players (${d.done}/${d.total})`);
  }

  // a client's 'start' of a team match: ensure map + arena + pool are built, then start
  async _tdmStartMsg(d) {
    this._tdmPrepId = 0;
    this._tdmPrepWaiting = 0;
    if (this._tdmPrepTimer) { clearTimeout(this._tdmPrepTimer); this._tdmPrepTimer = null; }
    if (this.lobby?.members.find(m => m.id === this.net.hostId)?.ver !== BUILD) {
      if (this.deploying) { this.deploying = false; this.hud?.loadingDone?.(); }
      this.hud.toast(t('lb.versionsBoth'));
      return;
    }
    if (!this.net.host && this.resumeTeam && this.tdm?.id === d.id && this.mode === d.mode && d.sc) {
      this.resumeTeam = false;
      if (this.deploying) { this.deploying = false; this.hud?.loadingDone?.(); }
      this._tdmApplyRos(d.roster);
      this._onTeamMatchMsg({ t: 'sc', ...d.sc });
      if (d.dom && this.mode === 'hold') this._domMsg({ d: d.dom });
      if (d.ctf && this.mode === 'ctf') this._ctfMsg({ d: d.ctf });
      if (d.coop && this.mode === 'coop') this._coopResume(d.coop);
      return;
    }
    if (d.id <= this.mpId || this.net.host) return;
    // Also refuse a start if another roster member has a known incompatible build.
    // ...that is in this match: an old page waiting in the lobby (never admitted) does not block a current joiner
    const playing = new Set((d.roster || []).map((r) => r.id));
    const stale = (this.lobby && this.lobby.members || []).filter((m) => m.ver && m.ver !== BUILD && playing.has(m.id));
    if (stale.length) {
      if (this.deploying) { this.deploying = false; this.hud?.loadingDone?.(); }
      this.hud.toast(t('lb.hintStale', { names: stale.map((m) => m.n).join(', ') }));
      return;
    }
    const prevId = this.mpId;
    this.mpId = d.id;
    this.resumeTeam = false; // this start is the match now (a recovery start of no running match lands here)
    const host = this.net.hostId;
    if (this.teamCtx) this.teamCtx.pending = false;
    this._tdmLoading = d;
    this._tdmQueue = [];
    if (!this.deploying) {
      this.deploying = true;
      this._showMenuMapBg?.(false);
      this.hud?.loadingStart?.('Starting match');
      await this._paintFrame?.();
    }
    try {
      if (typeof this.prepareMatch === 'function') {
        await this.prepareMatch({
          map: d.map, weather: d.wx, weatherSeed: d.ws,
          primary: this.settings?.primary, specials: startSpecials(d),
          poolCount: d.roster.length - 1, team: true,
          countdownMs: remainingTeamCountdownMs(d, this.net?.serverNow?.()),
          onProgress: (f, t) => { if (this._tdmLoading === d) this.hud?.loading?.(prepShare(f), t); },
        });
      } else if (typeof this._teamPool === 'function') {
        try { await this._teamPool(d.roster.length - 1); } catch { /* partial pool fallback */ }
      }
      if (this._tdmLoading !== d) return;
      this._tdmLoading = false;
      // the socket dropped (or the host changed) while the map loaded: this start was not taken, so the host's
      // recovery start with the same id must still be accepted (it used to be refused as an old match)
      if (!this.net.open || this.net.hostId !== host) { if (this.mpId === d.id) this.mpId = prevId; return; }
      // first frames behind the overlay, then 100 %; the countdown to the host's t0 (or, after t0, the start
      // itself) comes from the first frames after the overlay has gone (src/team_countdown.js)
      if (this.teamStart(d, true)) {
        if (this._countdownPrep && !this._countdownPrep.done && remainingCountdownMs(this) < FAST_DEPLOY.minCountdownMs) {
          await flushDeferredPrep(this);
        }
        await presentBehindVeil(this);
        await finishLoading(this);
      }
    } finally {
      if (this._tdmLoading === d) this._tdmLoading = false;
      this.deploying = false;
      this.hud?.loadingDone?.();
    }
  }

  _teamVer(d, f) {
    const ctx = this.teamCtx;
    if (!ctx || !ctx.online) return false;
    if (this.net.host) { this._hostWant(f, { ver: d.v }); return true; }
    if (!ctx.pending || this.lobby || f !== this.net.hostId) return true;
    // the host runs a duel room: become the duel's guest exactly as the duel's own Join does
    this.teamCtx = null;
    this.hostOpts = null;
    this.setSetting('mode', 'lan');
    this.mp = { role: 'guest', map: this.settings.map };
    this._teamStatus('');
    this.hud.setLan(t('lan.connectedGuest'));
    this._verHello();
    this._peerVer = d.v;
    this._verCheck();
    return true;
  }

  _teamNetStatus(s, info) {
    const ctx = this.teamCtx;
    if (!ctx || !ctx.online) {
      if (this.mode === 'duel' || !this.mp) return false; // a team match started without a lobby (tools)
      if (s === 'closed') this.teamStop(); else if (s === 'roster') this._tdmRelayLeavers();
      return true;
    }
    // the relay says why before it closes a socket (kicked, flooding): show that instead of a plain disconnect
    if (s === 'error') { ctx.relayMsg = typeof info === 'string' ? info.slice(0, RELAY_MSG_MAX) : ''; return true; }
    if (s === 'closed') { this.teamLeave(ctx.relayMsg || 'Disconnected from the LAN server.'); return true; } // translated in teamLeave
    if (s !== 'roster') return true; // 'peer' / 'left' / 'error': the roster tells it all
    if (this._teamGate && this._teamGatePeers) {
      for (const id of this._teamGatePeers) if (!this.net.others.includes(id)) this._teamGate.removePeer(id);
    }
    this._tdmRelayLeavers();
    if (ctx.host !== this.net.hostId) { ctx.host = this.net.hostId; this._teamHostChanged(); return true; }
    if (this.net.host) this._hostRoster(); else this._lobbyRender();
    return true;
  }

  // the relay made someone else host (the host left): a match ends, the lobby carries on under the same code
  _teamHostChanged() {
    const ctx = this.teamCtx, inMatch = !!this.tdm || !!this._tdmLoading || this.state === 'matchEnd';
    this._tdmLoading = false;
    this._tdmPrepId = 0;
    this.mpId = 0;
    // a guest that was ready ("Waiting for other players") waits for a host that is gone: end that screen now
    // instead of after its 30 s timer
    if (this._tdmPrepWaiting || this._tdmPrepTimer) {
      this._tdmPrepWaiting = 0;
      clearTimeout(this._tdmPrepTimer); this._tdmPrepTimer = null;
      if (this.deploying && !this.tdm) { this.deploying = false; this.hud?.loadingDone?.(); }
    }
    this._pendingWant?.clear?.();
    this._teamGate?.abort('abort');
    this._teamGate = null; this._teamGatePeers = null;
    if (inMatch) this._teamToLobby();
    if (this.net.host) {
      this.mp = { role: 'host', map: this.settings.map };
      const base = this.lobby || newLobby(this._lobbySettings());
      this.lobby = withMember(promote(base, this.net.roster), { id: this.net.me, ver: BUILD });
      // a joiner never learned the relay's cap: the old host's team size fits in it (size <= cap / 2), more may not
      ctx.cap = ctx.cap || Math.min(TEAM.maxPlayers, 2 * this.lobby.size);
      this._lobbyBroadcast();
    } else if (this.lobby) this.lobby = { ...this.lobby, live: false };
    ctx.pending = false;
    ctx.status = t(inMatch ? 'lb.hostLeftMatch' : this.net.host ? 'lb.hostLeftYou' : 'lb.hostLeftNew');
    if (inMatch) this.hud.toast(t('lb.hostLeftMatch'), 4000);
    if (!ctx.screen) this._teamToLobby(); else this._lobbyRender();
  }

  _onVisibility() {
    if (this.net.recovery?.token) {
      this.netSync.visibility(document.hidden);
      if (!document.hidden) this.net.resume();
      return;
    }
    if (!document.hidden) {
      clearTimeout(this._afkT);
      if (this._hiddenAt && this.mode !== 'duel' && this.mp && this.isHost && this.tdm) this.hud.toast(t('lb.botsPaused'), 4000);
      if (this._hiddenAt && this.mp && this.mode !== 'duel') { this.netSync.visibility(false); this.net.resume(); }
      this._hiddenAt = 0;
      return;
    }
    if (!this._inMatch()) return;
    if (!this.mp) { if (!this.paused && (!this.noLock || this.touchMode)) this.pause(); return; } // touch: noLock is not ?nolock
    if (this.mode === 'duel') { this.toMenu(); this.hud.toast(t('lb.leftMatch')); return; }
    this.netSync.visibility(true);
    this._hiddenAt = performance.now();
    clearTimeout(this._afkT);
    this._afkT = setTimeout(() => { if (document.hidden && this.mode !== 'duel') this._afkLeave(); }, TEAM.afkLeave * 1000);
  }

  _afkLeave() {
    if (this.teamCtx) this.teamLeave('lb.awayTooLong');
    else this.teamStop();
  }
}
