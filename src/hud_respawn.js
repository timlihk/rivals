// Respawn screen (#tmRespawn): "RESPAWN IN 3", who killed you, who you are watching (tap to switch), the
// weapon for the next life and the loadout grid to change it (the menu's picker, src/loadout_picker.js,
// mounted once). Interacting with the picker holds auto-respawn (up to TEAM.respawnPickMax s) and reveals
// a Deploy button (Enter on keyboard) plus the remaining auto-deploy timer. Names are set with textContent.
// Desktop: the mouse is free while the card is up (src/mode_tdm_life.js _tdmFreeMouse), so the tiles, CHANGE
// WEAPON and DEPLOY are clicked like any button; the keys do the same (B, arrows / 1-9, Enter:
// src/respawn_keys.js). The first death of the session makes the button stand out (class 'first').
// Closing the picker (Close, B, Esc) deploys a held respawn: nobody waits out the cap behind a shut picker.
// The card also serves where the mode has no respawn countdown (o.plain: a duel's next round, a fallen co-op
// player): the weapon and the picker only, no hold and no Deploy.
import { WEAPONS } from './config.js';
import { mountLoadoutPicker } from './loadout_picker.js';
import { weaponTag } from './hud_team_format.js';
import { el, button, setText, setDisabled, setHidden, call } from './hud_dom.js';
import { RESPAWN_PICK_KEY, handleRespawnKey, stepTile } from './respawn_keys.js';
import { renderDeath } from './hud_death.js';
import { t, tx, onLang } from './menu_text.js';
import { shownName } from './name_text.js';
import { weaponShort } from './text_data.js';
import { respawnHudHints } from './keybind_hints.js';

// a name in bold: the same in every language (src/hud_scoreboard.js)
const nameB = (name) => { const b = el('b', null, shownName(name)); b.setAttribute('translate', 'no'); return b; };

const PICK_KEY_LABEL = RESPAWN_PICK_KEY.replace(/^Key/, '');

export class RespawnView {
  constructor(game) {
    this.game = game;
    this.el = el('div', 'hidden');
    this.el.id = 'tmRespawn';
    const box = el('div', 'rs-box');
    const main = el('div', 'rs-main');
    const head = el('div', 'rs-head');
    this.n = el('div');
    this.n.id = 'tmRespawnN';
    this.title = el('small', null, t('rs.in'));
    head.append(this.title, this.n);
    this.by = el('div', 'rs-by');
    this.by.id = 'tmKilledBy';
    this.death = el('div', 'dc hidden'); // how you died: direction, distance, headshot, place (src/hud_death.js)
    this.death.id = 'tmDeathHow';
    this.watch = button('rs-watch', '', 'tmWatch');
    this.watch.addEventListener('click', () => this._next());
    this.pickBox = el('div', 'rs-pick');
    this.pickBox.addEventListener('touchmove', (e) => { e.stopPropagation(); this._interact(); }, { passive: true });
    this.pickBox.addEventListener('wheel', () => this._interact(), { passive: true });
    this.pickBox.addEventListener('scroll', () => { if (!this._resettingScroll && this.visible) this._interact(); }, { passive: true });
    const h4 = tx(el('h4'), 'rs.changeNext');
    this.keysLine = el('span', 'rs-keys');
    h4.appendChild(this.keysLine);
    this.pickBox.appendChild(h4);
    const cur = el('div', 'rs-cur');
    this.curName = el('b');
    cur.append(tx(el('span'), 'rs.nextWeapon'), this.curName);
    const change = button('rs-change', '', 'tmChangeWeapon');
    this.pickKeyEl = el('kbd', 'rs-key rs-key-big', PICK_KEY_LABEL);
    change.append(this.pickKeyEl, tx(el('span'), 'rs.change'));
    change.addEventListener('click', () => { this._interact(); this._sheet(true); });
    cur.appendChild(change);
    this.tip = el('div', 'rs-tip'); // filled by syncKeys() with the bound key
    const close = tx(button('rs-close', '', 'tmPickClose'), 'rs.close');
    close.addEventListener('click', () => { this._sheet(false); if (this._held) this._deploy(); });
    this.pickBox.firstChild.appendChild(close);
    this.pickBox.addEventListener('pointerdown', (e) => {
      if (e.target !== close && !close.contains(e.target)) this._interact();
    });
    this.pickBox.addEventListener('keydown', (e) => {
      const deployCode = this.game.keybinds?.deploy || 'Enter';
      if (e.code === deployCode && this._held) { e.preventDefault(); e.stopPropagation(); this._deploy(); return; }
      if (e.code !== 'Tab' && e.code !== 'Escape') this._interact();
    });
    const card = el('div', 'rs-card');
    card.append(head, this.by, this.death, this.watch, cur, this.tip);
    main.append(card, this.pickBox);

    this.deployBox = el('div', 'rs-deploy-box hidden');
    this.deployBox.id = 'tmDeployBox';
    this.deployBtn = button('rs-deploy', '', 'tmDeploy');
    this.deployLbl = el('span', 'rs-deploy-lbl', t('rs.deploy'));
    this.deployKey = el('kbd', 'rs-key', 'Enter');
    this.deployBtn.append(this.deployLbl, this.deployKey);
    this.deployBtn.addEventListener('click', () => this._deploy());
    this.holdLeft = el('div', 'rs-hold-left');
    this.holdLeft.id = 'tmHoldLeft';
    this.deployBox.append(this.deployBtn, this.holdLeft);

    box.append(main, this.deployBox);
    this.el.appendChild(box);
    document.body.appendChild(this.el);
    this.picker = null;
    this.onPick = null;
    this.onInteract = null;
    this.onDeploy = null;
    this._held = false;
    this._resettingScroll = false;
    this._seen = false; this._plain = false; this._byKey = false;
    this.key = '';
    // capture phase: runs before src/input.js, so a handled key never reaches the game as well
    window.addEventListener('keydown', (e) => this._onKey(e), true);
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement && this._open) this._sheet(false); // the mouse went back to the view
    });
    onLang(() => { this._keysFor = undefined; this.syncKeys(); }); // the key hints are sentences in the page's language
  }

  get _desktop() {
    const inp = this.game.input;
    return !this.game.touchMode && !(inp && inp.touch);
  }

  _onKey(e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !this.visible || this.game.paused) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const inp = this.game.input || {};
    const s = { visible: true, touch: !this._desktop, open: this._open, held: this._held, locked: !!inp.locked, quiet: !!inp.quietUnlock, plain: this._plain };
    const handled = handleRespawnKey(e.code, s, {
      interact: () => this._interact(),
      open: () => this._sheet(true),
      close: () => this._sheet(false),
      deploy: () => this._deploy(),
      move: (dir) => this._move(dir),
      pick: (i) => this._pickAt(i),
      pause: () => { if (typeof this.game.pause === 'function') this.game.pause(); },
    }, this.game.keybinds || inp.bindings);
    if (handled) { e.preventDefault(); e.stopPropagation(); }
  }

  // the key names follow the player's bindings (src/keybind_hints.js); rebuilt only when they change
  syncKeys() {
    const b = this.game.keybinds || this.game.input?.bindings;
    if (b && b === this._keysFor) return;
    this._keysFor = b;
    const h = respawnHudHints(b);
    setText(this.pickKeyEl, h.pickKey);
    setText(this.tip, h.pickTip);
    setText(this.deployKey, h.deployKey);
    setText(this.keysLine, h.keysLine);
  }

  _tiles() { return this.picker ? [...this.pickBox.querySelectorAll('.lp-tile')] : []; }

  _move(dir) {
    const tiles = this._tiles();
    const rects = tiles.map((t) => { const r = t.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    const i = tiles.findIndex((t) => t.dataset.id === this.picker.selected);
    this._pickTile(tiles[stepTile(rects, i, dir)]);
  }

  _pickAt(i) { this._pickTile(this._tiles()[i]); }

  _pickTile(t) {
    if (!t) return;
    this._byKey = true; // a plain card's picker stays open while the arrows walk the tiles
    t.click(); // the picker's own handler: select, then onSelect (holds respawn, stores the pick)
    this._byKey = false;
    t.focus({ preventScroll: true });
    t.scrollIntoView({ block: 'nearest' });
  }

  _interact() {
    if (!this.visible) return;
    call(this.onInteract);
  }

  _deploy() {
    if (!this.visible) return;
    const a = this.game.audio;
    if (a && a.ui) a.ui();
    call(this.onDeploy);
  }

  _next() {
    const inp = this.game.input;
    if (!inp) return;
    if (typeof inp.requestSpectateNext === 'function') inp.requestSpectateNext();
    else inp.spectateNext = true;
  }

  _ensurePicker(thumbs, primary) {
    const allow = this.game.specials ? this.game.specials.allowed() : true;
    if (this.picker && this._allow === allow) return;
    if (this.picker) this.picker.destroy();
    this._allow = allow;
    this.picker = mountLoadoutPicker(this.pickBox, {
      selected: primary, thumbs: thumbs || this.game.weaponThumbs || null, allowSpecials: allow,
      onSelect: (id) => {
        const a = this.game.audio; if (a && a.ui) a.ui(); this._cur(id); this._interact(); call(this.onPick, id);
        if (this._plain && !this._byKey) this._sheet(false); // chosen with the mouse or a finger: done
      },
    });
  }

  // o: { show, plain (no countdown, no hold: title only), seconds, phase, holdSeconds, title (the countdown's label, a mode's own: CTF's next wave), killer, weapon, death, spectating, primary, thumbs, onPick, onInteract, onDeploy }
  set(o = {}) {
    const fresh = !!o.show && !this.visible;
    setHidden(this.el, !o.show);
    if (fresh) {
      this.el.classList.toggle('first', this._desktop && !this._seen); // first death of the session
      if (this._desktop) this._seen = true;
    }
    document.body.classList.toggle('tm-dead', !!o.show);
    if (!o.show) {
      this._held = false;
      this.el.classList.remove('held', 'deploying', 'mirror', 'first', 'plain');
      document.body.classList.remove('tm-hold');
      setHidden(this.deployBox, true);
      this._sheet(false);
      return;
    }
    this.onPick = o.onPick || null;
    this.onInteract = o.onInteract || null;
    this.onDeploy = o.onDeploy || null;
    const phase = o.plain ? 'auto' : o.phase || 'auto';
    const held = phase === 'held' || phase === 'deploying';
    const deploying = phase === 'deploying';
    this._held = held;
    const mirror = !!(this.game.input && this.game.input.touchPrefs && this.game.input.touchPrefs.mirror);
    this.el.classList.toggle('held', held);
    this.el.classList.toggle('deploying', deploying);
    this.el.classList.toggle('mirror', mirror);
    document.body.classList.toggle('tm-hold', held);
    setHidden(this.deployBox, !held);
    const minSec = Number.isFinite(o.seconds) ? Math.max(0, Math.ceil(o.seconds)) : 0;
    const maxSec = Number.isFinite(o.holdSeconds) ? Math.max(0, Math.ceil(o.holdSeconds)) : 0;
    this._plain = !!o.plain;
    this.el.classList.toggle('plain', this._plain);
    if (o.plain) {
      setText(this.title, o.title || '');
      setText(this.n, '');
    } else if (phase === 'auto') {
      setText(this.title, minSec > 0 ? o.title || t('rs.in') : t('rs.ready'));
      setText(this.n, minSec > 0 ? String(minSec) : '');
    } else if (phase === 'held') {
      setText(this.title, t('rs.choosing'));
      setText(this.n, '');
      setText(this.deployLbl, t('rs.deploy'));
      setDisabled(this.deployBtn, false);
      setHidden(this.deployKey, false);
      setHidden(this.holdLeft, false);
      setText(this.holdLeft, t('rs.autoIn', { n: Math.max(1, maxSec) }));
    } else {
      setText(this.title, t('rs.deployingIn'));
      setText(this.n, minSec > 0 ? String(minSec) : '');
      setText(this.deployLbl, minSec > 0 ? t('rs.deployingN', { n: minSec }) : t('rs.deploying'));
      setDisabled(this.deployBtn, true);
      setHidden(this.deployKey, true);
      setHidden(this.holdLeft, true);
    }
    const key = JSON.stringify([o.killer, o.weapon, o.spectating]);
    if (key !== this.key) {
      this.key = key;
      this._killer(o.killer, o.weapon);
      this._watching(o.spectating);
    }
    if (o.death !== this._death) { this._death = o.death; renderDeath(this.death, o.death || null); }
    this._ensurePicker(o.thumbs, o.primary);
    this.syncKeys();
    if (o.primary) { this.picker.setSelected(o.primary); this._cur(o.primary); }
  }

  _cur(id) { const w = WEAPONS[id]; setText(this.curName, w ? weaponShort(w) : ''); }
  get _open() { return this.el.classList.contains('sheet'); }

  _sheet(open) {
    this.el.classList.toggle('sheet', !!open);
    if (open) {
      this._resettingScroll = true;
      this.pickBox.scrollTop = 0;
      this._resettingScroll = false;
      if (this._desktop && this.picker) {
        const t = this._tiles().find((b) => b.dataset.id === this.picker.selected);
        if (t) { t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'nearest' }); }
      }
    } else if (this.pickBox.contains(document.activeElement)) {
      document.activeElement.blur(); // Space / Enter must not press a tile once the picker is shut
    }
  }

  _killer(killer, weapon) {
    const has = killer != null && killer !== '';
    setHidden(this.by, !has && !weapon);
    const tag = weaponTag(weapon, WEAPONS);
    if (!has) { this.by.replaceChildren(document.createTextNode(weapon === 'fall' ? t('rs.fell') : tag ? t('rs.killedBy') + tag : '')); return; }
    const parts = [document.createTextNode(t('rs.killedBy')), nameB(killer)];
    if (tag) parts.push(document.createTextNode(' · ' + tag));
    this.by.replaceChildren(...parts);
  }

  _watching(name) {
    const has = name != null && name !== '';
    setHidden(this.watch, !has);
    if (has) this.watch.replaceChildren(document.createTextNode(t('rs.watching')), nameB(name), document.createTextNode(t('rs.tapSwitch')));
  }

  get visible() { return !this.el.classList.contains('hidden'); }
  hide() {
    this._held = false; this._plain = false;
    this.onPick = this.onInteract = this.onDeploy = null;
    setHidden(this.el, true);
    this.el.classList.remove('held', 'deploying', 'mirror', 'first', 'plain');
    setHidden(this.deployBox, true);
    this._sheet(false);
    document.body.classList.remove('tm-dead', 'tm-hold');
  }
}
