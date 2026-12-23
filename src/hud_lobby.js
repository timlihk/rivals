// Team lobby screen (#lobby): room code and share link, your name, the BLUE and RED roster columns, the host's
// match settings, Ready, Start and Leave. A view only: render(state) draws plain data (see the spec /
// the design notes 5.1) and user actions go out through the callbacks; it holds no lobby rules itself.
// render() is idempotent: it diffs into the existing DOM, never rebuilds it, and never touches a control the
// user is in. Everything that came from another player is set with textContent.
import { shareButton } from './lobby_pair.js';
import { cleanName } from './names.js';
import { injectLobbyCss } from './hud_lobby_css.js';
import { RosterColumn } from './hud_lobby_roster.js';
import { LobbySettings } from './hud_lobby_settings.js';
import { T, el, button, setText, setValue, setDisabled, setHidden, setAttr, stopKeys, call } from './hud_dom.js';
import { t, tx, tAttr, dt, onLang } from './menu_text.js';

// static markup (no data)
const SHELL = () => `
<div class="lb-head">
  <div class="lb-title"><h2><b ${dt('lb.titleA')}>${t('lb.titleA')}</b> <i ${dt('lb.titleB')}>${t('lb.titleB')}</i></h2><div class="lb-status" id="lobbyStatus"></div></div>
  <div class="lb-room"><small ${dt('lb.roomCode')}>${t('lb.roomCode')}</small><div id="lobbyCode" translate="no"></div><div id="lobbyShare"></div></div>
</div>
<div class="lb-live hidden" id="lobbyLive">${t('lb.inProgress')}<span></span></div>
<div class="lb-me"><label for="lobbyName" ${dt('name')}>${t('name')}</label></div>
<div class="lb-body"></div>
`;

export class LobbyView {
  constructor(game, callbacks = {}) {
    this.game = game;
    this.cb = { ...callbacks };
    this.state = null;
    injectLobbyCss();
    this.root = document.getElementById('lobby') || this._mount();
    this.root.replaceChildren();
    this.wrap = el('div', 'lb');
    this.wrap.innerHTML = SHELL();
    this.root.appendChild(this.wrap);
    const q = (s) => this.wrap.querySelector(s);
    this.status = q('#lobbyStatus'); this.code = q('#lobbyCode'); this.share = q('#lobbyShare'); this.live = q('#lobbyLive');
    this._buildName(q('.lb-me'));
    const cbs = () => this.cb;
    const isHost = () => !!(this.state && this.state.isHost);
    this.cols = [new RosterColumn(0, cbs), new RosterColumn(1, cbs)];
    this.settings = new LobbySettings(cbs, isHost);
    q('.lb-body').append(this.cols[0].el, this.cols[1].el, this.settings.el);
    const foot = el('div', 'lb-foot');
    this.root.appendChild(foot);
    this._buildFoot(foot);
    onLang(() => { this.settings.fillStatic(); this.share.dataset.url = ''; if (this.state) this.render(this.state); });
  }

  setCallbacks(callbacks) { this.cb = { ...this.cb, ...callbacks }; }

  _mount() {
    const d = el('div', 'screen hidden');
    d.id = 'lobby';
    document.body.appendChild(d);
    return d;
  }

  _buildName(row) {
    this.name = el('input', 'tm-input');
    Object.assign(this.name, { id: 'lobbyName', maxLength: T.nameMax, autocomplete: 'off', spellcheck: false });
    tAttr(this.name, 'ph', 'name');
    this.name.setAttribute('autocapitalize', 'characters');
    const commit = () => {
      const n = cleanName(this.name.value, '');
      if (!n) { this.name.value = this._myName(); return; }
      if (n !== this.name.value) this.name.value = n;
      if (n !== this._myName()) call(this.cb.onWant, { name: n });
    };
    this.name.addEventListener('change', commit);
    stopKeys(this.name, () => this.name.blur());
    row.appendChild(this.name);
  }

  _buildFoot(foot) {
    this.leave = tx(button('ghost', '', 'lobbyLeave'), 'lb.leave');
    this.ready = button('ghost', '', 'lobbyReady');
    this.hint = el('div', 'lb-hint');
    this.hint.id = 'lobbyHint';
    this.practice = tx(button('ghost', '', 'lobbyPractice'), 'lb.practice');
    this.practice.addEventListener('click', () => {
      if (this.state?.isHost && this.state.canStart && !this.state.lobby.live) call(this.cb.onPractice);
    });
    this.start = button('cta', '', 'lobbyStart');
    foot.append(this.leave, this.ready, this.hint, this.practice, this.start);
    this.leave.addEventListener('click', () => call(this.cb.onLeave));
    this.ready.addEventListener('click', () => { const m = this._me(); call(this.cb.onWant, { ready: !(m && m.ready) }); });
    this.start.addEventListener('click', () => { if (this.state && this.state.isHost && this.state.canStart) call(this.cb.onStart); });
  }

  _me() {
    const s = this.state, ms = s && s.lobby && Array.isArray(s.lobby.members) ? s.lobby.members : [];
    return ms.find((m) => m && m.id === s.me) || null;
  }
  _myName() { const m = this._me(); return m ? String(m.n || '') : ''; }

  get open() { return !this.root.classList.contains('hidden'); }
  hide() { setHidden(this.root, true); }

  // state: { open, code, shareUrl, me, hostId, isHost, offline, status, canStart, startHint, build, lobby }
  render(state) {
    if (!state || !state.open || !state.lobby) { this.state = state || null; this.hide(); return; }
    this.state = state;
    const lobby = state.lobby, isHost = !!state.isHost, offline = !!state.offline;
    setHidden(this.root, false);
    this.wrap.classList.toggle('offline', offline);
    this._titleOf(lobby.mode === 'coop');
    setText(this.status, state.status || (offline ? t('lb.offline') : ''));
    setText(this.code, offline ? '' : state.code || '····');
    const pair = this.wrap.querySelector('.pair-play');
    if (pair) setHidden(pair, offline || !isHost || lobby.members.length > 1);
    this._renderShare(offline ? '' : state.shareUrl);
    setHidden(this.live, !lobby.live);
    if (this.live.firstChild?.nodeType === 3) this.live.firstChild.nodeValue = t(lobby.live && lobby.over && !isHost ? 'lb.over' : 'lb.inProgress');
    setText(this.live.lastChild, !lobby.live ? '' : t(isHost ? 'lb.liveHost' : lobby.over ? 'lb.liveOver' : 'lb.liveSoon'));
    setValue(this.name, this._myName());
    const ctx = { me: state.me, hostId: state.hostId, isHost, build: state.build, offline };
    for (const c of this.cols) c.render(lobby, ctx);
    this.settings.render(lobby, isHost, { hold: !!state.hold, holdMode: state.holdMode || lobby.mode });
    const m = this._me(), ready = !!(m && m.ready);
    setAttr(this.ready, 'aria-pressed', ready ? 'true' : 'false');
    setText(this.ready, t(ready ? 'lb.readyOn' : 'lb.ready'));
    setHidden(this.ready, offline);
    setHidden(this.practice, !isHost || lobby.live);
    setDisabled(this.practice, !state.canStart);
    setHidden(this.start, !isHost);
    setDisabled(this.start, !state.canStart);
    setText(this.start, t(lobby.live ? 'lb.joinMatch' : 'playStart'));
    const versionHint = !isHost && state.startHint && state.versionHint ? state.startHint : '';
    setText(this.hint, isHost ? (state.canStart ? '' : state.startHint || '') : (versionHint || (lobby.live ? '' : t('lb.waitHost'))));
  }

  // Co-op Survival: its own title, and one team (no joining or moving across, no list of the enemies)
  _titleOf(coop) {
    this.wrap.classList.toggle('coop', coop);
    const [a, b] = this.wrap.querySelectorAll('.lb-title h2 > *');
    setText(a, t(coop ? 'coop.lobbyTitle' : 'lb.titleA')); setText(b, coop ? '' : t('lb.titleB'));
  }

  // "Open <url> on the other device" with the url in bold; built from text nodes only
  _renderShare(url) {
    const s = url ? String(url) : '';
    if (this.share.dataset.url === s) return;
    this.share.dataset.url = s;
    if (!s) { this.share.replaceChildren(); return; }
    const [before, after] = t('lb.friendsOpen').split('{url}');
    this.share.replaceChildren(document.createTextNode(before), el('b', null, s), document.createTextNode(after || ''), shareButton(s));
  }
}
