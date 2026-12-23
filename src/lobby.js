// LAN lobby: host / join a duel room, share link, build-version handshake, connection status. A team room's
// events go to lobby_net.js first (_teamNetStatus).
// Methods are mixed into Game (main.js), so they stay callable as game.lanHost() etc.

// build stamp: both LAN players must run the same build (a page left open across an update is stale)
import { BUILD_REV } from './build_id.js';
import { pairNote, shareButton } from './lobby_pair.js';
import { recoveryStatus } from './lobby_recovery.js';
import { versionAdvice } from './build_age.js';
import { sendOpts } from './menu_net.js';
import { getRules } from './menu_rules.js';
import { t } from './menu_text.js';

const VER_WAIT_MS = 1500; // wait this long for the other build stamp
const VER_TRIES = 4; // ask this many times before reporting a mismatch
// Include the match simulation revision even when two local previews are built within the same minute.
export const BUILD = typeof __BUILD__ !== 'undefined' ? __BUILD__ + '-' + BUILD_REV : 'dev';

const INFO_WAIT_MS = 2500; // a slow or hung /info falls back to this page's own address after this long

// the link that joins this room: the server's LAN address when served by server.js (its /info), else this page's.
// The request is bounded: a hung /info (a proxy holding it, a sleeping relay) used to keep "Connecting to the LAN
// server…" up with no room line until it ended.
export async function shareUrl(room, { fetchFn = globalThis.fetch, ms = INFO_WAIT_MS } = {}) {
  let url = location.origin + '/?join=' + room;
  const abort = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => { abort?.abort(); reject(new Error('info timeout')); }, ms); });
  try {
    const j = await Promise.race([fetchFn('/info', abort ? { signal: abort.signal } : undefined).then((r) => r.json()), late]);
    if (j && Array.isArray(j.addresses) && j.addresses.length) url = 'http://' + j.addresses[0] + ':' + j.port + '/?join=' + room;
  } catch (e) { /* not served by server.js, or too slow: keep the current address */ } finally { clearTimeout(timer); }
  return url;
}

export class LobbyPart {
  async lanHost(hello) {
    if (this._inMatch()) return;
    // already hosting: keep the same code instead of opening a new room and dropping the guest
    if (!hello?.room && this.net.open && this.net.role === 'host' && this.net.room) { this._lanLobby(); return; }
    try {
      this.hud.setLan(t('lan.connectingServer'));
      const m = hello?.room ? hello : await this.net.hostRoom({ cap: 2, name: this._teamName() || undefined }); // a duel room: a third player gets "already has two players"
      this.mpId = 0;
      this.mp = { role: 'host', map: this.settings.map };
      this._lanShare(m.room);
    } catch (e) { if (!e.superseded) this.hud.setLan(e.message); } // superseded: a newer press (net.js _enter)
  }
  async lanJoin(code) {
    if (this._inMatch()) return;
    code = String(code || '').toUpperCase().trim();
    if (code.length !== 4) { this.hud.setLan(t('lb.enterCode')); return; }
    if (this.net.open && this.net.role === 'guest' && this.net.room === code && this.net.peer) { this._lanLobby(); return; }
    try {
      this.hud.setLan(t('lb.connecting'));
      this.hostOpts = null;
      await this.net.joinRoom(code);
      this.mpId = 0;
      this.mp = { role: 'guest', map: this.settings.map };
      this.hud.setLan(t('lan.connectedGuest'));
      this._verHello();
    } catch (e) { if (!e.superseded) this.hud.setLan(e.message); } // superseded: a newer press (net.js _enter)
  }
  // show the lobby state that matches the connection we already have
  _lanLobby() {
    const role = this.net.role;
    this.mp = { role, map: this.settings.map };
    if (role === 'guest') this.hud.setLan(t('lan.connectedGuest'));
    else if (this.net.peer) this.hud.setLan(t('lan.playerConnected'));
    else this._lanShare(this.net.room);
  }
  // tell the other player which build this is, and expect the same back
  _verHello() {
    this._peerVer = null;
    this._verTries = 0;
    this._startPending = false; // a Start pressed for an earlier peer does not start a match with this one
    this._verAsk();
  }
  // ask for the other build (q: answer even if your own hello already went out: the two hellos can cross
  // while one side is still resetting for the new peer, which used to read as a version mismatch)
  _verAsk() {
    this._verTries++;
    this.net.send({ t: 'ver', v: BUILD, q: 1 }, this.net.other);
    clearTimeout(this._verTimer);
    this._verTimer = setTimeout(() => this._verCheck(true, true), VER_WAIT_MS);
  }
  _verCheck(silentOk, quiet) {
    if (this.teamCtx || !this.net.peer) return; // a team room checks each member (lobby_state.js)
    if (this._peerVer === BUILD) { this._verStart(); return; }
    if (this._peerVer === null && !silentOk) return;
    if (this._peerVer === null && this._verTries < VER_TRIES) { // no answer yet: ask again before blaming the version
      if (!quiet) this.hud.toast(t('lan.checking'));
      this._verAsk();
      return;
    }
    this._startPending = false;
    const advice = versionAdvice(BUILD, this._peerVer); // the older page is the one to refresh (build_age.js)
    this.hud.setLan(advice.line, t('lan.builds', { mine: BUILD, theirs: this._peerVer || t('lan.olderVersion') }));
    this.hud.toast(advice.toast);
  }
  // the host pressed Start before the guest's build answered (a slow link, or a press right after the join):
  // the press is kept and the match starts when the answer matches, instead of a toast and nothing happening
  _verStart() {
    if (!this._startPending) return;
    this._startPending = false;
    if (this.state === 'menu' && !this.deploying && this.mp?.role === 'host' && this.net.host && this.net.peer) this.startMatch();
  }
  async _lanShare(room) {
    const url = await shareUrl(room);
    if (this.net.room !== room || !this.net.host || this.net.peer) return;
    this.hud.setLan(t('lan.codeWaiting', { room }), t('lan.openOther', { url }));
    const share = document.getElementById('lanShare');
    if (share && !share.querySelector('button')) share.append(shareButton(url));
  }
  _onNetStatus(s, info) {
    if (s === 'roster' || s === 'closed' || s === 'ended') pairNote(this);
    if (recoveryStatus(this, s, info)) return;
    if (this._teamNetStatus(s, info)) return; // a team room (lobby_net.js)
    if (s === 'peer') { this.hud.setLan(t('lan.playerConnected')); this.audio.ui(); this._verHello(); sendOpts(this, getRules(), true); }
    else if (s === 'roster') this.hud._playAction?.();
    else if (s === 'left') {
      if (this._inMatch() || this.state === 'matchEnd') { this.toMenu(); this.hud.toast(t('lan.otherDisconnected')); }
      // the room is still open: wait for a rejoin. A guest the relay made host when the host left (server.js leave)
      // is not hosting anything the other player knows about: it leaves too instead of showing a code to share.
      if (this.net.role === 'host' && this.net.room && this.mp?.role !== 'guest') this._lanLobby();
      else { this.hostOpts = null; this.mp = null; this.net.close(); this.hud.setLan(t('lan.hostLeft')); this.hud.syncSettings?.(); }
    } else if (s === 'closed') {
      if (this._inMatch()) this.toMenu();
      this.hostOpts = null; this.mp = null;
      this.hud.setLan('Disconnected from the LAN server.');
      this.hud.syncSettings?.();
    }
  }
}
