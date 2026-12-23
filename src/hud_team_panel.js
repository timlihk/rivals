// TEAM BATTLE strip of the start screen (#teamPanel, shown instead of the duel #lanPanel when
// settings.mode === 'team'): Create a room / Join a room, your name and the player cap, and a status line.
// PLAY on the start screen presses the (hidden) offline button: you and bots against bots. The buttons call game.teamHost({ cap }), game.teamJoin(code) and game.teamOffline()
// when those exist; until they do the panel says so instead of throwing.
import { roomFeedback } from './hud_room_feedback.js';
import { cleanName } from './names.js';
import { COOP } from './config_coop.js';
import { injectLobbyCss } from './hud_lobby_css.js';
import { T, el, button, setText, stopKeys, call } from './hud_dom.js';
import { t, tx, tAttr } from './menu_text.js';

const CAPS = [4, 6, 8];
const coop = (g) => g.settings?.mode === 'coop'; // Co-op Survival: a room for 4, and PLAY starts at once with a buddy bot

function opt(id, titleKey, subKey) {
  const b = tx(button('opt', '', id), titleKey);
  b.appendChild(subKey ? tx(el('small'), subKey) : el('small'));
  return b;
}

export class TeamPanel {
  constructor(game) {
    this.game = game;
    this.roomText = roomFeedback(game.net);
    injectLobbyCss();
    this.root = document.getElementById('teamPanel');
    if (!this.root) return;
    const opts = el('div', 'tp-opts');
    opts.append(this._nameRow(), this._capRow());
    this.root.replaceChildren(this._buttons(), this._joinRow(), opts);
    this.status = el('div', 'lan');
    this.status.id = 'teamStatus';
    this.status.setAttribute('role', 'status');
    this.root.appendChild(this.status);
  }

  _nameRow() {
    const row = el('div', 'tp-name');
    const l = tx(el('label'), 'name');
    l.htmlFor = 'teamName';
    this.name = el('input', 'tm-input');
    Object.assign(this.name, { id: 'teamName', maxLength: T.nameMax, autocomplete: 'off', spellcheck: false });
    tAttr(this.name, 'ph', 'namePlaceholder');
    this.name.setAttribute('autocapitalize', 'characters');
    this.name.value = cleanName(this.game.settings && this.game.settings.name, '');
    this.name.addEventListener('change', () => this._saveName());
    stopKeys(this.name, () => this.name.blur());
    row.append(l, this.name);
    return row;
  }

  _saveName() {
    const n = cleanName(this.name.value, '');
    if (this.name.value !== n) this.name.value = n;
    const g = this.game;
    if (g.settings && g.settings.name !== n && typeof g.setSetting === 'function') g.setSetting('name', n);
    return n;
  }

  _capRow() {
    const row = el('div', 'tp-cap');
    const l = tx(el('label'), 'players');
    l.htmlFor = 'teamCap';
    this.cap = el('select', 'tm-select');
    this.cap.id = 'teamCap';
    const caps = CAPS.filter((n) => n <= T.maxPlayers);
    for (const n of caps) {
      const o = tx(el('option'), 'tp.cap', { n, side: n / 2 });
      o.value = String(n);
      this.cap.appendChild(o);
    }
    this.cap.value = String(Math.max(...caps));
    row.append(l, this.cap);
    this.capRow = row;
    return row;
  }

  roomCap() { return coop(this.game) ? COOP.humansMax : Number(this.cap.value); }

  _buttons() {
    const row = el('div', 'row lan-pick');
    const host = opt('teamHostBtn', 'onlineCreate', 'onlineCreateDesc');
    const join = opt('teamJoinBtn', 'onlineJoin', 'onlineJoinDesc');
    const off = opt('teamOfflineBtn', 'playTeam', '');
    off.classList.add('hidden'); // PLAY on the start screen presses it
    this.pick = row;
    row.append(host, join, off);
    host.addEventListener('click', () => this._go('teamHost', { cap: this.roomCap() }));
    join.addEventListener('click', () => { this._ui(); this._joining(true); this.code.focus(); });
    off.addEventListener('click', () => this._go('teamOffline', { start: coop(this.game) }));
    return row;
  }

  _joinRow() {
    this.joinRow = el('div', 'row tp-join hidden');
    this.code = el('input', 'tm-input code');
    Object.assign(this.code, { id: 'teamCode', maxLength: 4, autocomplete: 'off', spellcheck: false });
    tAttr(this.code, 'ph', 'tp.codePh');
    this.code.setAttribute('autocapitalize', 'characters');
    tAttr(this.code, 'aria', 'codeField');
    this.code.enterKeyHint = 'go';
    const go = tx(button('ghost', '', 'teamJoinGo'), 'join');
    const back = tx(button('ghost', '', 'teamJoinBack'), 'back');
    back.addEventListener('click', () => { this._ui(); this._joining(false); this.root.querySelector('#teamJoinBtn').focus(); });
    stopKeys(this.code, () => go.click());
    go.addEventListener('click', () => { this.code.blur(); this._go('teamJoin', this.code.value.trim().toUpperCase()); });
    this.joinRow.append(this.code, go, back);
    return this.joinRow;
  }

  _joining(on) { this.joinRow.classList.toggle('hidden', !on); this.pick.classList.toggle('hidden', on); }

  _ui() { const a = this.game.audio; if (a) a.ui(); }

  _go(fn, arg) {
    this._ui();
    this._saveName();
    const g = this.game;
    if (typeof g[fn] !== 'function') { this.setStatus(t('tp.notReady')); return; }
    call(g[fn].bind(g), arg);
  }

  setStatus(text) { if (this.status) setText(this.status, this.roomText(text)); }
  sync() { this.capRow?.classList.toggle('hidden', coop(this.game)); if (this.name && document.activeElement !== this.name) this.name.value = cleanName(this.game.settings && this.game.settings.name, ''); }
}
