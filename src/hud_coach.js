// First-run HUD controls coach (src/hud_coach_steps.js logic + src/hud_coach_css.js styling).
// Shows one short prompt at a time next to the control it explains on a device's first solo/bot match,
// reuses spawn protection (player.protectedUntil) for the first 20 s of a coached solo match, adds a
// Skip button and a "Replay controls guide" entry in the existing Controls panel, and does nothing
// (zero per-frame allocations) once finished.
import {
  COACH_CONFIG,
  COACH_STEPS,
  createCoachState,
  isCoachDone,
  placeCoachCard,
  promptFor,
  promptKey,
  saveCoachDone,
  shouldStartCoach,
  skipCoachState,
  startCoachState,
  tickCoach,
} from './hud_coach_steps.js';
import { injectCoachCss } from './hud_coach_css.js';
import { tx, tAttr, onLang } from './menu_text.js';

function readRect(doc, id) {
  const el = doc.getElementById(id);
  if (!el) return null;
  const b = el.getBoundingClientRect();
  return b.width > 1 && b.height > 1 ? { x: b.left, y: b.top, w: b.width, h: b.height } : null;
}

function readTopBarRect(doc) {
  let x = Infinity, y = Infinity, r = -Infinity, bot = -Infinity, seen = false;
  for (const id of ['top', 'tmTop']) {
    const b = readRect(doc, id);
    if (!b) continue;
    if (b.x < x) x = b.x;
    if (b.y < y) y = b.y;
    if (b.x + b.w > r) r = b.x + b.w;
    if (b.y + b.h > bot) bot = b.y + b.h;
    seen = true;
  }
  return seen ? { x, y, w: r - x, h: bot - y } : null;
}

export class HudCoach {
  constructor(game, helpView) {
    this.game = game;
    this.help = helpView || null;
    this.active = false;
    this._pendingStart = false;
    this._replayRequested = false;
    this._inHud = false;
    this._paused = false;
    this._visible = false;
    this._graceUntil = 0;
    this._lastIdx = -1;
    this._lastW = 0;
    this._lastH = 0;
    this._lastLayout = null;
    this._lastMirror = false;
    this._state = createCoachState();
    this._sample = {
      yaw: 0, pitch: 0, x: 0, z: 0, shots: 0, slashing: false,
      ads: 0, adsOn: false, btn2: false, reloading: false, ammo: 0, mag: 0,
      melee: false, reloadKey: false, sprinting: false, sliding: false,
      crouching: false, weapon: '', pending: null, grenades: 0, throwT: 0, fragKey: false,
    };
    this._build();
    this._mountReplay();
  }

  get step() { return this.active ? COACH_STEPS[this._state.index] || null : null; }

  // True once this device has had its protected first match; an unfinished guide must not make the player
  // invulnerable for 20 s at the start of every later match.
  _graceSpent() {
    const st = this._storage();
    try {
      if (st && st.getItem && st.getItem('rivals.coachGrace')) return true;
      if (st && st.setItem) st.setItem('rivals.coachGrace', '1');
    } catch (e) { return this._graceOnce === true || !(this._graceOnce = true); }
    return false;
  }

  _storage() {
    try { return window.localStorage; } catch { return null; }
  }

  _build() {
    injectCoachCss(document);
    const root = document.createElement('div');
    root.id = 'coach';
    root.className = 'hidden';

    const skip = document.createElement('button');
    skip.id = 'coachSkip';
    skip.type = 'button';
    // Desktop: the mouse is captured in a match, so this chip cannot be clicked there. It names the way (Esc)
    // and the pause card carries the button while the guide runs (#coachSkipPause below).
    tx(skip, this.game.touchMode ? 'coach.skip' : 'coach.skipDesktop');
    tAttr(skip, 'aria', 'coach.skipAria');
    const pauseBtns = document.getElementById('pauseBtns');
    if (pauseBtns) {
      const pb = document.createElement('button');
      pb.id = 'coachSkipPause'; pb.type = 'button'; pb.className = 'ghost'; pb.hidden = true;
      tx(pb, 'coach.skipAria');
      pb.addEventListener('click', () => this.skip());
      pauseBtns.appendChild(pb);
      this._skipPauseEl = pb;
    }
    const stop = (e) => e.stopPropagation();
    skip.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); this.skip(); }, { passive: false });
    skip.addEventListener('touchmove', stop, { passive: true });
    skip.addEventListener('touchend', stop, { passive: true });
    skip.addEventListener('pointerdown', stop);
    skip.addEventListener('mousedown', stop);
    skip.addEventListener('click', (e) => { e.stopPropagation(); this.skip(); });

    const ring = document.createElement('div');
    ring.id = 'coachRing';
    ring.className = 'hidden';

    const card = document.createElement('div');
    card.id = 'coachCard';
    const text = document.createElement('span');
    text.className = 'coach-txt';
    const arr = document.createElement('i');
    arr.className = 'coach-arr';
    const bar = document.createElement('i');
    bar.className = 'coach-bar';
    card.append(text, arr, bar);

    root.append(skip, ring, card);
    document.body.appendChild(root);

    this.el = root;
    this._skipEl = skip;
    this._ringEl = ring;
    this._cardEl = card;
    this._textEl = text;
    this._barEl = bar;
    onLang(() => { // a desktop prompt is built from the bindings, so it is rewritten here
      const step = this.step;
      if (step && !this.game.touchMode) this._prompt(step, false, this._mirrored());
    });
  }

  _mountReplay() {
    const top = this.help?.el?.querySelector('.helpTop');
    const close = document.getElementById('helpClose');
    if (!top || !close || document.getElementById('coachReplayBtn')) return;
    const btn = document.createElement('button');
    btn.id = 'coachReplayBtn';
    btn.type = 'button';
    btn.className = 'ghost';
    tx(btn, 'coach.replay');
    btn.addEventListener('click', () => {
      const g = this.game;
      g.audio?.init();
      g.audio?.ui();
      this.replay();
    });
    top.insertBefore(btn, close);
    this._replayBtn = btn;
  }

  replay() {
    const g = this.game;
    this._replayRequested = true;
    this.help?.close();
    if (g._inMatch && g._inMatch()) {
      this._pendingStart = true;
      this.active = false;
      this._graceUntil = 0;
      this._lastIdx = -1;
      if (g.paused) g.resume();
    } else {
      g.hud?.toast('Controls guide will start next match');
    }
  }

  skip() {
    const g = this.game;
    if (this.active || this._pendingStart) {
      g.audio?.init();
      g.audio?.ui();
    }
    skipCoachState(this._state);
    if (this._skipPauseEl) this._skipPauseEl.hidden = true;
    saveCoachDone(this._storage(), g.settings, true);
    this._releaseGrace();
    this.active = false;
    this._pendingStart = false;
    this._replayRequested = false;
    this._setVisible(false);
  }

  onShow(id, v) {
    if (id === 'hud') {
      this._inHud = !!v;
      if (v) {
        this._pendingStart = !this.game.tdm?.rules?.practice;
      } else {
        this._releaseGrace();
        this.active = false;
        this._pendingStart = false;
        this._lastIdx = -1;
        this._setVisible(false);
      }
    } else if (id === 'pause') {
      this._paused = !!v;
      if (this._skipPauseEl) this._skipPauseEl.hidden = !(v && this.active);
      if (v) {
        this._setVisible(false);
      } else if (this.active && this._canShowNow()) {
        this._setVisible(true);
        this._place();
      }
    }
  }

  _hasRemoteHuman() {
    const list = this.game.roster?.list;
    if (!list) return !!this.game.mp;
    for (let i = 0; i < list.length; i++) {
      if (list[i].kind === 'remote') return true;
    }
    return false;
  }

  _mirrored() {
    const g = this.game;
    return !!(g.input?.touchPrefs?.mirror ?? g.touchControls?.p?.mirror);
  }

  _canShowNow() {
    const g = this.game;
    // (not while the drone is flown: its own HUD is up, and a tip about walking keys would be wrong there)
    return this._inHud && !this._paused && g.state === 'live' && !!g.player?.alive && !g.input?.scoreHeld && !g.input?.flyMode;
  }

  _setVisible(on) {
    const next = !!on;
    if (this._visible === next) return;
    this._visible = next;
    this.el.classList.toggle('hidden', !next);
  }

  _releaseGrace() {
    const g = this.game;
    if (this._graceUntil > 0 && g.player && g.player.protectedUntil <= this._graceUntil) {
      g.player.protectedUntil = 0;
    }
    this._graceUntil = 0;
  }

  _fillSample() {
    const g = this.game, p = g.player, ar = g.arsenal, inp = g.input, s = this._sample;
    const st = ar.states[ar.current], def = st ? st.def : null;
    s.yaw = p.yaw;
    s.pitch = p.pitch;
    s.x = p.body.x;
    s.z = p.body.z;
    s.shots = ar.shots;
    s.slashing = ar.tl?.name === 'slash';
    s.ads = ar.ads;
    s.adsOn = !!inp.adsOn;
    s.btn2 = !!inp.btn?.[2];
    s.reloading = !!(st && st.reloading);
    s.ammo = st ? st.ammo : 0;
    s.mag = def ? def.mag : 0;
    s.melee = !!(def && def.melee);
    s.reloadKey = inp.hit('KeyR');
    s.sprinting = !!p.sprinting;
    s.sliding = !!p.sliding;
    s.crouching = !!p.crouching;
    s.weapon = ar.current;
    s.pending = ar.pending;
    s.grenades = ar.grenades;
    s.throwT = ar.throwT;
    s.fragKey = inp.hit('KeyG');
  }

  update(dt) {
    // Zero work once finished or disabled.
    if (!this.active && !this._pendingStart) return;
    const g = this.game;
    if (this._pendingStart) {
      if (!this._canShowNow()) return;
      this._pendingStart = false;
      const manual = this._replayRequested;
      this._replayRequested = false;
      const run = shouldStartCoach({
        done: isCoachDone(this._storage(), g.settings),
        manual,
        mp: !!g.mp,
        mode: g.mode,
        hasRemoteHuman: this._hasRemoteHuman(),
      });
      if (!run) {
        this.active = false;
        this._setVisible(false);
        return;
      }
      this._fillSample();
      startCoachState(this._state, this._sample);
      this.active = true;
      this._lastIdx = -1;
      if (!g.mp && !this._graceSpent()) { // the 20 s of protection is for the very first coached match only
        this._graceUntil = g.time + COACH_CONFIG.graceSec;
        if (g.player.protectedUntil < this._graceUntil) g.player.protectedUntil = this._graceUntil;
      }
      this._setVisible(true);
      this._renderStep();
      return;
    }

    if (!this._canShowNow()) {
      this._setVisible(false);
      return;
    }

    // Keep spawn protection active for the first 20 s of a coached solo match even after firing.
    if (this._graceUntil > 0 && !g.mp) {
      if (g.time < this._graceUntil) {
        if (g.player.protectedUntil < this._graceUntil) g.player.protectedUntil = this._graceUntil;
      } else {
        this._graceUntil = 0;
      }
    }

    this._fillSample();
    const res = tickCoach(this._state, this._sample, dt);
    if (res === 3) {
      saveCoachDone(this._storage(), g.settings, true);
      this._releaseGrace();
      this.active = false;
      this._setVisible(false);
      return;
    }

    this._setVisible(true);
    const w = window.innerWidth, h = window.innerHeight, lay = g.input?.layout || null, mirror = this._mirrored();
    if (this._state.index !== this._lastIdx) {
      this._renderStep();
    } else if (w !== this._lastW || h !== this._lastH || lay !== this._lastLayout || mirror !== this._lastMirror
      || this._shownButtons() !== this._lastShown) {
      this._place(); // also when an aim-only button (zoom, HOLD) appears or goes: the card must not cover it
    }
  }

  // touch prompts are fixed texts (a key, re-labelled on a language switch); desktop prompts name the bound
  // keys, built in the page's language by src/keybind_hints.js
  _prompt(step, touchMode, mirror) {
    if (touchMode) { tx(this._textEl, promptKey(step, mirror)); return; }
    delete this._textEl.dataset.t; delete this._textEl.dataset.tv;
    this._textEl.textContent = promptFor(step, false, mirror, this.game.keybinds);
  }

  _renderStep() {
    const step = COACH_STEPS[this._state.index];
    if (!step) return;
    this._lastIdx = this._state.index;
    this._prompt(step, !!this.game.touchMode, this._mirrored());
    this._cardEl.classList.toggle('ready', !!step.final);
    const dur = step.final ? COACH_CONFIG.readySec : COACH_CONFIG.stepTimeoutSec;
    this._barEl.style.setProperty('--coach-dur', dur + 's');
    this._barEl.classList.remove('run');
    void this._barEl.offsetWidth;
    this._barEl.classList.add('run');
    this._place();
  }

  _shownButtons() {
    const tb = this.game.input?.tb;
    return tb ? Object.keys(tb).filter((id) => !tb[id].classList.contains('hidden')).join() : '';
  }

  _visibleLayout(lay) {
    if (!lay || !lay.rects) return lay;
    const tb = this.game.input?.tb;
    if (!tb) return lay;
    const rects = {};
    for (const id of Object.keys(lay.rects)) {
      const el = tb[id];
      if (!el || !el.classList.contains('hidden')) rects[id] = lay.rects[id];
    }
    return { ...lay, rects };
  }

  _place() {
    const g = this.game, step = COACH_STEPS[this._state.index];
    if (!step) return;
    const w = window.innerWidth, h = window.innerHeight;
    const lay = g.input?.layout || null;
    const mirror = this._mirrored();
    this._lastW = w;
    this._lastH = h;
    this._lastLayout = lay;
    this._lastMirror = mirror;
    this._lastShown = this._shownButtons();
    this._prompt(step, !!g.touchMode, mirror);

    const cardRect = this._cardEl.getBoundingClientRect();
    const cw = Math.ceil(cardRect.width || 210);
    const ch = Math.ceil(cardRect.height || 46);
    const pos = placeCoachCard({
      step,
      touchMode: !!g.touchMode,
      view: { w, h, safe: lay?.safe },
      card: { w: cw, h: ch },
      layout: this._visibleLayout(lay),
      topBar: readTopBarRect(document),
      healthRect: readRect(document, 'bl'),
      ammoRect: readRect(document, 'br'),
      mirror,
    });

    this._cardEl.style.left = pos.x + 'px';
    this._cardEl.style.top = pos.y + 'px';
    if (pos.arrow) {
      this._cardEl.dataset.arr = pos.arrow;
      this._cardEl.style.setProperty('--arr-pos', pos.arrowPos + 'px');
    } else {
      delete this._cardEl.dataset.arr;
    }

    if (pos.ring) {
      this._ringEl.classList.remove('hidden');
      this._ringEl.style.left = pos.ring.x + 'px';
      this._ringEl.style.top = pos.ring.y + 'px';
      this._ringEl.style.width = pos.ring.w + 'px';
      this._ringEl.style.height = pos.ring.h + 'px';
    } else {
      this._ringEl.classList.add('hidden');
    }
  }
}
