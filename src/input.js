// Keyboard / mouse state with pointer lock, plus on-screen touch controls for tablets and phones.
// Layout: src/touch_layout.js (pure maths, unit tested). Look / stick response: src/touch_look.js.
// Tuning and the optional-action flags: src/config_touch.js.
import { attachGyro } from './touch_gyro.js';
import { SlotPicker } from './touch_slot_picker.js';
import { isDoubleTap, saveProfile } from './touch_profile.js';
import { TOUCH, MOBILE } from './config_touch.js';
import { DRONE_DIVE_KEY as DIVE_KEY } from './config_specials.js';
import { touchLayout, touchLabelFont, fullscreenSafe, touchSlopTarget } from './touch_layout.js';
import { touchLookDelta, touchLookStep, stickAnalog, readAnalogMove, startsStick } from './touch_look.js';
import {
  createTouchMoveHudState,
  mountStickSprintArc,
  computeTouchMoveIndicators,
  applyTouchMoveHud,
  clearTouchMoveHud,
} from './touch_sprint_hud.js';
import {
  isMomentaryAdsMode,
  createMagicMouseState,
  resetMagicMouseMatch,
  releaseMagicMouseButtons,
  recordMagicMouseButton,
} from './aim_toggle.js';
import { isFullscreen } from './fullscreen.js';
import { t, tx, tAttr } from './menu_text.js';
import { weaponShort } from './text_data.js';
import { DEFAULT_BINDINGS } from './config_keybind.js';
import { buildRoutes } from './keybind_route.js';
import { installKeyListeners } from './input_keys.js';
import { createContextSlot } from './context_slot.js';
import { CONTEXT } from './config_context.js';
import { DRONE_BOOST_KEY } from './config_drone_sortie.js';

const LOCK_REQUEST_MS = 400; // a pointer-lock request still unanswered after this may be repeated
const TAP_MS = 250, TAP_PX = 12; // a touch on the view shorter / smaller than this is a tap, not a look drag

// inline SVG for the in-match FULL SCREEN button (expand-out icon); the <button> carries the accessible label
const FS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';

// A button array whose fire (0) and aim (2) entries read as released while input._fireLock is on. Writes
// still land on the real array, so a button held through the lock is still held when the lock ends.
function lockButtons(arr, input) {
  return new Proxy(arr, {
    get(t, k) { return input._fireLock && (k === '0' || k === '2') ? false : t[k]; },
    set(t, k, v) { t[k] = v; return true; },
  });
}

// safe-area insets (notch, home indicator) read from the #touch-safe probe of src/index.html, which pads
// itself with env(safe-area-inset-*) or the --safe-* overrides used by the screenshot tools
function readSafeArea(doc) {
  const d = doc || document;
  let probe = d.getElementById('touch-safe');
  if (!probe) { probe = d.createElement('div'); probe.id = 'touch-safe'; (d.body || d.documentElement).appendChild(probe); }
  const cs = d.defaultView.getComputedStyle(probe);
  const n = (v) => { const x = parseFloat(v); return Number.isFinite(x) && x > 0 ? x : 0; };
  return { top: n(cs.paddingTop), right: n(cs.paddingRight), bottom: n(cs.paddingBottom), left: n(cs.paddingLeft) };
}

// shrink a label that would not fit its (round) button
function fitLabel(b) {
  let size = parseFloat(b.style.fontSize) || TOUCH.fontMin;
  for (let i = 0; i < 6 && size > 7 && b.scrollWidth > b.clientWidth + 1; i++) { size -= 1; b.style.fontSize = size + 'px'; }
}

// where the duel / team top bar is drawn ({ x, w, bottom } of the visible ones), so the layout can keep the
// ammo block clear of it; null when neither is on screen
function readTopBar(doc) {
  let x = Infinity, r = -Infinity, bottom = 0, seen = false;
  for (const id of ['top', 'tmTop']) {
    const e = doc.getElementById(id);
    if (!e) continue;
    const b = e.getBoundingClientRect();
    if (!(b.width > 1 && b.height > 1)) continue;
    x = Math.min(x, b.left); r = Math.max(r, b.right); bottom = Math.max(bottom, b.bottom); seen = true;
  }
  return seen ? { x, w: r - x, bottom } : null;
}

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mdx = 0; this.mdy = 0;
    this._fireLock = false;               // set by setFireLock while a vault / mantle owns the hands
    this.btn = [false, false, false];
    this.btnPressed = [false, false, false];
    this.wheel = 0;
    this.locked = false;
    this.onLockChange = null;
    this.onLockRefused = null; // the browser refused pointer lock (main.js shows the click-to-capture hint)
    this.quietUnlock = false;             // set by unlock(true): see unlock()
    this.onPause = null;
    this.enabled = true;
    // touch
    this.touch = false;
    this.moveX = 0; this.moveY = 0;
    this.moveAnalog = { active: false, mag: 0, rawMag: 0, x: 0, y: 0, rawX: 0, rawY: 0 };
    this._stickOut = { active: false, mag: 0, rawMag: 0, x: 0, y: 0, rawX: 0, rawY: 0, kx: 0, ky: 0 };
    this.vkeys = new Set();
    this.lookScale = TOUCH.look.gain;
    this.adsOn = false;
    this.adsMode = 'aim';
    this.aimToggle = false;
    this.crouchToggle = false;
    this.crouchOn = false;
    this.touchAimHold = false;
    this.touchCrouchHold = false;
    this.desktopProfile = false;
    this._mouseBtn2 = false;
    this._mm = createMagicMouseState();
    this.onMagicMouseHint = null;
    this._now = () => performance.now();
    this._storage = undefined;
    this.flyMode = false; this.flyBoost = false; this.flyUp = false; this.flyDown = false; // drone climb (JUMP / CROUCH) while flying
    this._joy = null; this._look = new Map(); this._tbtn = new Map(); // touches on a button, by touch id
    this._game = null;
    this._hudPrev = createTouchMoveHudState();
    this._hudNext = createTouchMoveHudState();
    this._lookOut = { x: 0, y: 0 };
    // touch event API (see setupTouch): every button reports through onAction; the optional actions of
    // TOUCH.actions only report until their feature lands and wires them
    this.onAction = null;                 // (name, phase) => void, phase 'down' | 'up' | 'tap'
    this.touchHeld = { leanL: false, leanR: false, breath: false }; // held state of the hold-type actions
    this.touchAim = { variableZoom: false, scoped: false, autoLean: false }; // set by setAimContext
    this.lookContext = null;              // () => ({ fov, baseFov, sens }): set by the game
    this.layout = null;
    this._safeOverride = null;            // test hook: insets to lay out for instead of the device's
    this._enabled = {};                   // optional action -> its button exists
    this._team = false;
    // full screen in the touch HUD: the in-match button (created in setupTouch) and the hooks src/fullscreen_ui
    // uses to sync its visibility on match enter / exit and to ask on a tap
    this.onTouchVisible = null;           // (v) => void, after setTouchVisible
    this.onFullscreenTap = null;          // () => void, the fsBtn was tapped
    this.fsBtn = null;
    // team play: Tab / the touch SCORE button show the scoreboard; a click or a tap on the view asks for the
    // next spectate target while dead (edge flag, cleared in endFrame). matchActive: set by the game during a
    // match so Tab never moves the browser focus there, even without pointer lock (touch, ?nolock)
    this.spectateNext = false;
    this.matchActive = false;
    this._scoreTap = false;
    this.context = createContextSlot({ now: () => this._now() }); // one context action

    this.bindings = DEFAULT_BINDINGS; // the player's key bindings (src/keybind_table.js): set by setBindings
    this._routes = buildRoutes(DEFAULT_BINDINGS);
    this._held = new Map(); // physical key or button held -> the default tokens it pressed (src/input_keys.js)
    installKeyListeners(this, canvas);
    window.addEventListener('blur', () => this.releaseAll());
    // a tablet sent to the background (home gesture, app switch) need not deliver touchend, touchcancel or
    // blur for the fingers that were down: let go of them here so nothing is held on return (touch only)
    const away = () => { if (this.touch) this.releaseAll(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
    window.addEventListener('pagehide', away);
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mdx += e.movementX || 0;
      this.mdy += e.movementY || 0;
    });
    document.addEventListener('wheel', (e) => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    document.addEventListener('contextmenu', (e) => { if (this.locked || e.target === canvas) e.preventDefault(); });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      this._lockReqAt = 0;
      if (this.locked) this.quietUnlock = false;
      if (!this.locked) {
        this.keys.clear(); this._held.clear(); this._mouseBtn2 = false; this.adsOn = false; this.crouchOn = false;
        releaseMagicMouseButtons(this._mm);
        this.btn = [false, false, false];
      }
      if (this.onLockChange) this.onLockChange(this.locked);
    });
    document.addEventListener('pointerlockerror', () => { this._lockReqAt = 0; this.onLockRefused?.(); });
    // keep iOS from zooming, scrolling or selecting while playing
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => { if (this.touchOn) e.preventDefault(); }, { passive: false });
  }

  /** Key bindings changed (Settings > Controls): route keys and buttons through the new map from now on. */
  setBindings(bindings) {
    this.releaseAll();
    this.bindings = bindings && typeof bindings === 'object' ? bindings : DEFAULT_BINDINGS;
    this._routes = buildRoutes(this.bindings);
    this.context.refresh();
  }
  releaseAll() {
    this.keys.clear(); this._held.clear(); this._mouseBtn2 = false; this.adsOn = false; this.crouchOn = false;
    releaseMagicMouseButtons(this._mm);
    this.btn = [false, false, false];
    this.moveX = this.moveY = 0; this.vkeys.clear();
    this._resetMoveAnalog();
    this.flyUp = false; this.flyDown = false;
    this._joy = null; this._look.clear(); this._tbtn.clear();
    this.slotPick?.cancel();
    this.context.cancel();
    this._releaseHeld();
    if (this.stick) this.stick.classList.remove('on');
    clearTouchMoveHud(this.stick, this.tb?.crouch, this._hudPrev);
    if (this.tb) for (const k of Object.keys(this.tb)) this.tb[k].classList.remove('on');
  }
  _resetMoveAnalog() {
    const a = this.moveAnalog;
    a.active = false; a.mag = 0; a.rawMag = 0; a.x = 0; a.y = 0; a.rawX = 0; a.rawY = 0;
  }
  getMoveAnalog(out = this.moveAnalog) {
    return readAnalogMove(this, out);
  }
  _getStorage() {
    if (this._storage !== undefined) return this._storage;
    try { return globalThis.localStorage; } catch (e) { return null; }
  }
  _isMomentaryAds() { return isMomentaryAdsMode(this.adsMode); }
  _syncAim() {
    const keyAim = this.keys.has('KeyF') && !this._isMomentaryAds();
    this.btn[2] = this._mouseBtn2 || this.adsOn || keyAim;
  }
  _toggleAds() {
    this.adsOn = !this.adsOn;
    this._syncAim();
    this.btnPressed[2] = true;
    if (this.tb && this.tb.ads) this.tb.ads.classList.toggle('on', this.adsOn);
    this._syncOptional();
  }
  clearAdsToggle() {
    if (!this.adsOn) return;
    this.adsOn = false;
    this._syncAim();
    if (this.tb && this.tb.ads) this.tb.ads.classList.remove('on');
    this._syncOptional();
  }
  setAimToggle(on) {
    const next = !!on;
    if (this.aimToggle === next) return;
    this.aimToggle = next;
    if (!this.touch) this.clearAdsToggle();
  }
  setCrouchToggle(on) {
    const next = !!on;
    if (this.crouchToggle === next) return;
    this.crouchToggle = next;
    if (!next) this.crouchOn = false;
  }
  setTouchAimHold(on) {
    const next = !!on;
    if (this.touchAimHold === next) return;
    this.touchAimHold = next;
    if (this.touch && next) this.clearAdsToggle();
  }
  setTouchCrouchHold(on) {
    const next = !!on;
    if (this.touchCrouchHold === next) return;
    this.touchCrouchHold = next;
    if (this.touch && next) this.clearCrouchToggle();
  }
  setDesktopProfile(on) { this.desktopProfile = !!on; }
  resetMagicMouseMatch() { resetMagicMouseMatch(this._mm); }
  _noteMouseButton(button, down) {
    if (this.touch || !this.desktopProfile || this.aimToggle) return;
    if (recordMagicMouseButton(this._mm, button, down, this._now(), this._isMomentaryAds(), this._getStorage())) {
      if (this.onMagicMouseHint) this.onMagicMouseHint();
    }
  }
  lock() {
    if (this.locked || this.touch) return;
    // one request at a time: Deploy can ask twice in one key event (the key handler and the new life)
    const now = this._now();
    if (this._lockReqAt && now - this._lockReqAt < LOCK_REQUEST_MS) return;
    this._lockReqAt = now;
    try {
      const p = this.canvas.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) p.catch(() => { this._lockReqAt = 0; try { const q = this.canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (e) { /* ignore */ } });
    } catch (e) {
      try { this.canvas.requestPointerLock(); } catch (e2) { /* ignore */ }
    }
  }
  // quiet: the respawn picker frees the mouse on purpose (src/respawn_keys.js): the game must not pause on it.
  // The flag lasts until the lock comes back (a click on the view, Deploy, or the next life).
  unlock(quiet = false) {
    if (!document.pointerLockElement) return;
    this.quietUnlock = !!quiet;
    document.exitPointerLock();
  }
  // fire / aim buttons: they read as released while the player's hands are busy (a vault or mantle), so the
  // weapon can neither fire nor aim; the presses and releases themselves are never lost
  get btn() { return this._btnState; }
  set btn(v) { this._btnState = lockButtons(v, this); }
  get btnPressed() { return this._btnPressedState; }
  set btnPressed(v) { this._btnPressedState = lockButtons(v, this); }
  /** Hands busy (src/player_vault.js): fire and aim read as released until this is turned off again. */
  setFireLock(on) { this._fireLock = !!on; }
  down(code) {
    if (this.flyMode && (code === 'KeyC' || code === 'Space')) return false;
    if (code === 'KeyC' && this.crouchToggle && !this.touch) return this.crouchOn;
    if (this.keys.has(code) || this.vkeys.has(code)) return true;
    if (!this.touch) return false;
    if (code === 'KeyW') return this.moveY > 0.3;
    if (code === 'KeyS') return this.moveY < -0.3;
    if (code === 'KeyD') return this.moveX > 0.3;
    if (code === 'KeyA') return this.moveX < -0.3;
    if (code === 'ShiftLeft') return this.moveY > TOUCH.stick.sprint;
    return false;
  }
  hit(code) {
    if (this.flyMode && (code === 'Space' || code === 'KeyC')) return false;
    return this.pressed.has(code);
  }
  _inMatch() { return this.locked || !!this.touchOn || this.matchActive; }
  // scoreboard wanted: Tab held, or the touch SCORE button toggled on
  get scoreHeld() { return this.keys.has('Tab') || this._scoreTap; }
  requestSpectateNext() { this.spectateNext = true; }
  // the touch SCORE button exists only in team play
  setScoreVisible(v) {
    this._team = !!v;
    if (!this.tb || !this.tb.score) return;
    this.tb.score.classList.toggle('hidden', !v);
    if (!v) { this._scoreTap = false; this.tb.score.classList.remove('on'); }
    // Roster setup hides and then shows the team bar. Measure the final bar
    // once in setTouchVisible, when the controls can actually be sized.
    if (this.touchOn) this.layoutTouch();
  }
  endFrame() {
    if (this.touch && this.touchOn && this._game?.player) this.syncTouchMoveHud(this._game.player);
    if (this.slotPick) this.slotPick.frame(this._now(), this._slotCtx());
    if (this._inMatch()) this.context.keyFrame(this.pressed, this.keys); else this.context.tick();
    this.spectateNext = false;
    this.pressed.clear();
    this.mdx = 0; this.mdy = 0; this.wheel = 0;
    this.btnPressed[0] = this.btnPressed[1] = this.btnPressed[2] = false;
  }
  syncTouchMoveHud(player) {
    if (!this.touch || !this.stick) return;
    computeTouchMoveIndicators(this, player, this._hudNext);
    applyTouchMoveHud(this.stick, this.tb?.crouch, this._hudPrev, this._hudNext);
  }
  // ---------------------------------------------------------------- touch controls
  // root: a full-screen layer that holds the floating stick and the action buttons
  setupTouch(root) {
    this.touch = true;
    this.touchRoot = root;
    if (this.tb) { this.layoutTouch(); return; }
    const game = window.__game, controls = game.touchControls;
    this._game = game;
    const prefs = this.touchPrefs = controls.p;
    this.gyro = attachGyro(this,prefs);
    if (prefs.gyro !== 'off') {
      root.addEventListener('touchstart', () => {
        this.gyro.enable(prefs.gyro).then(ok => {
          if (!ok) { prefs.gyro='off'; saveProfile(prefs); game.hud.toast(t('toastMotion')); }
        });
      }, { once:true });
    }
    window.addEventListener('pointerdown', e => { this.touchPointer = e.pointerType === 'touch'; }, true);
    const mk = function (cls, act, label) {
      const b = document.createElement('div');
      b.className = 'tb ' + cls; b.dataset.act = act;
      if (t(label) !== label) tx(b, label); else b.textContent = label; // a text key, or a symbol (+, -, II)
      root.appendChild(b);
      return b;
    };
    this.stick = document.createElement('div'); this.stick.className = 'stick';
    this.knob = document.createElement('div'); this.knob.className = 'knob';
    this.stick.appendChild(this.knob);
    mountStickSprintArc(this.stick, root.ownerDocument || document);
    root.appendChild(this.stick);
    this.tb = {
      extraFire: mk('extraFire', 'extraFire', 'tb.fire'), fire: mk('fire', 'fire', 'tb.fire'), ads: mk('ads', 'ads', 'tb.ads'), jump: mk('jump', 'jump', 'tb.jump'),
      crouch: mk('crouch', 'crouch', 'tb.crouch'), reload: mk('reload', 'reload', 'tb.reload'), nade: mk('nade', 'nade', 'tb.nade'),
      swap: mk('swap', 'swap', 'tb.swap'), pause: mk('pause', 'pause', 'II'), score: mk('score hidden', 'score', 'tb.score'),
    };
    this.tb.score.id = 'tScore';
    this.tb.context = mk('context hidden', 'context', ''); // the context slot: src/context_slot_ui.js fills it
    this.slotPick = new SlotPicker(root); // SWAP held: the slot row (src/touch_slot_picker.js)
    tAttr(this.tb.extraFire, 'aria', 'tb.fire2');
    // the in-match FULL SCREEN button: a real <button> (so a tap is a native click) placed by layoutTouch and
    // shown / hidden by src/fullscreen_ui.js. It lives outside #touch so a tap never starts the stick or a look
    // drag, and above it (z-index 14) so it stays tappable over the controls.
    this.fsBtn = document.createElement('button');
    this.fsBtn.type = 'button';
    this.fsBtn.id = 'fsTouchBtn';
    tAttr(this.fsBtn, 'aria', 'fsButton');
    this.fsBtn.innerHTML = FS_ICON;
    this.fsBtn.hidden = true;
    this.fsBtn.addEventListener('click', () => this.onFullscreenTap?.());
    (root.parentNode || document.body).appendChild(this.fsBtn);
    for (const name of Object.keys(TOUCH.actions)) {
      const def = TOUCH.actions[name];
      if (!def.label) continue; // a hook has no button
      this.tb[name] = mk(name, name, t('tb.' + name) !== 'tb.' + name ? 'tb.' + name : def.label);
      this._enabled[name] = !!def.enabled;
    }
    const R = TOUCH.stick.radius;
    const self = this;
    const start = function (e) {
      e.preventDefault();
      if (!self.touchOn) return;
      self.touchPointer=true;
      const now = self._now();
      for (const t of e.changedTouches) {
        const el = document.elementFromPoint(t.clientX, t.clientY);
        const act = (el && el.dataset ? el.dataset.act : null) || self._slopAct(t.clientX, t.clientY);
        if (act) { self._tbtn.set(t.identifier, { act: act, x: t.clientX, y: t.clientY, t: now, v: 0 }); self._act(act, true); }
        else if (t.clientX < TOUCH.edgeGuard || t.clientX > window.innerWidth - TOUCH.edgeGuard) continue; // a palm or gripping finger
        else if (startsStick(prefs.mirror ? window.innerWidth-t.clientX : t.clientX, self._stickZone(), !!self._joy)) {
          self._joy = { id: t.identifier, ox: t.clientX, oy: t.clientY };
          self._resetMoveAnalog();
          self.moveAnalog.active = true;
          self.stick.style.left = (t.clientX - R) + 'px'; self.stick.style.top = (t.clientY - R) + 'px';
          self.stick.classList.add('on'); self.knob.style.transform = 'translate(0px,0px)';
        } else {
          const tapSide = (prefs.mirror ? window.innerWidth-t.clientX : t.clientX) >= window.innerWidth/2;
          if (prefs.tap && tapSide && isDoubleTap(self.lastViewTap,t.clientX,t.clientY,now)) {
            self._tbtn.set(t.identifier,{act:'fire',x:t.clientX,y:t.clientY,t:now,v:0});
            self._act('fire',true); self.lastViewTap=null; continue;
          }
          self._look.set(t.identifier, { tapSide, x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, t0: now, t: now, v: 0 });
        }
      }
    };
    const move = function (e) {
      e.preventDefault();
      if (!self.touchOn) return;
      const now = self._now();
      for (const t of e.changedTouches) {
        if (self._joy && t.identifier === self._joy.id) {
          const v = stickAnalog(t.clientX - self._joy.ox, t.clientY - self._joy.oy, R, TOUCH.stick.dead, self._stickOut);
          self.knob.style.transform = 'translate(' + v.kx.toFixed(1) + 'px,' + v.ky.toFixed(1) + 'px)';
          self.moveX = v.rawX; self.moveY = v.rawY;
          const a = self.moveAnalog;
          a.active = true; a.mag = v.mag; a.rawMag = v.rawMag;
          a.x = v.x; a.y = v.y; a.rawX = v.rawX; a.rawY = v.rawY;
          continue;
        }
        const l = self._tbtn.get(t.identifier) || self._look.get(t.identifier);
        if (l?.act === 'nade') { self.fragSwipe = Math.max(0, l.y - t.clientY); continue; }
        if (l?.act === 'swap') { self.slotPick?.move(t.clientX, t.clientY); continue; }
        if (!l || (l.act && (!prefs.drag || (l.act !== 'fire' && l.act !== 'extraFire')))) continue;
        if (!l.act && prefs.drag && document.elementFromPoint(t.clientX,t.clientY)?.dataset.act === 'fire') {
          self._look.delete(t.identifier); l.act='fire'; self._tbtn.set(t.identifier,l); self._act('fire',true);
        }
        if (l.act === 'extraFire') {
          const b=self.layout.bounds,r=self.layout.rects.extraFire;
          if (r) {
            self.tb.extraFire.style.left=Math.max(b.x,Math.min(b.x+b.w-r.w,t.clientX-r.w/2))+'px';
            self.tb.extraFire.style.top=Math.max(b.y,Math.min(b.y+b.h-r.h,t.clientY-r.h/2))+'px';
          }
        }
        const dx = t.clientX - l.x, dy = t.clientY - l.y;
        const dt = Math.max(1, now - l.t);
        const d = prefs.acceleration
          ? touchLookStep(dx, dy, dt, l, TOUCH.look, self._lookOut)
          : (l.v = 0, touchLookDelta(dx, dy, 0, TOUCH.look, self._lookOut));
        const mul = self._lookMul() * (self.adsOn ? prefs.adsGain : 1) * (self.btn[0] ? prefs.fireGain : 1) * (self.touchSlow ?? 1);
        self.mdx += d.x * mul; self.mdy += d.y * mul;
        l.x = t.clientX; l.y = t.clientY; l.t = now;
      }
    };
    const end = function (e) {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (self._joy && t.identifier === self._joy.id) {
          self._joy = null; self.moveX = self.moveY = 0; self._resetMoveAnalog();
          self.stick.classList.remove('on');
          clearTouchMoveHud(self.stick, self.tb?.crouch, self._hudPrev);
        }
        const b = self._tbtn.get(t.identifier);
        if (b?.act === 'nade') self.fragSwipe = Math.max(0, b.y - t.clientY);
        if (b?.act === 'swap' && e.type === 'touchcancel') self.slotPick?.cancel();
        if (b) { self._tbtn.delete(t.identifier); self._act(b.act, false); }
        const l = self._look.get(t.identifier);
        if (e.type !== 'touchcancel' && l && self._now() - l.t0 < TAP_MS && Math.hypot(t.clientX - l.sx, t.clientY - l.sy) < TAP_PX) {
          self.spectateNext = true;
          if (prefs.tap && l.tapSide) {
            self.btnPressed[0]=true; self.lastViewTap={x:t.clientX,y:t.clientY,t:self._now()};
          }
        }
        self._look.delete(t.identifier);
      }
    };
    root.addEventListener('touchstart', start, { passive: false });
    root.addEventListener('touchmove', move, { passive: false });
    root.addEventListener('touchend', end, { passive: false });
    root.addEventListener('touchcancel', end, { passive: false });
    // the tools read the insets the layout was computed for
    const doc = root.ownerDocument, win = doc.defaultView || window;
    win.__touchInsets = () => (this.layout ? this.layout.safe : readSafeArea(doc));
    this._onResize = () => this.layoutTouch();
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    this.layoutTouch();
  }
  // SWAP: a tap is the previous slot ('swap'), a hold opens the slot row and its release picks one (DigitN).
  // A second finger on SWAP while one is down is ignored.
  _swapEdge(on) {
    const sp = this.slotPick;
    if (!sp) { if (on) this.pressed.add('swap'); return; }
    if (on) { if (!sp.s) sp.down(this._now()); return; }
    if ([...this._tbtn.values()].some((b) => b.act === 'swap')) return;
    const r = sp.up(this._now());
    if (r.action === 'tap') this.pressed.add('swap');
    else if (r.action === 'pick') this.pressed.add('Digit' + (r.index + 1));
  }
  /** The slot row is open: the weapon neither fires nor aims (src/weapons.js). */
  get slotPicking() { return !!this.slotPick?.open; }
  _slotCtx() {
    const g = this._game, a = g && g.arsenal, p = g && g.player, r = this.layout && this.layout.rects.swap;
    const allowed = !!(this.touchOn && a && p && p.alive && g.state === 'live' && !g.paused && !(a.heldFrag && a.heldFrag.holder));
    if (!allowed || !r) return { allowed: false };
    const slots = a.slots.map((id) => { const d = a.states[id] && a.states[id].def; return { id, label: (d && weaponShort(d)) || id }; });
    const win = this.touchRoot.ownerDocument.defaultView || window;
    return { allowed, slots, current: a.pending || a.current, anchor: r, view: { w: win.innerWidth, h: win.innerHeight } };
  }
  // a touch beside a button, on none: the button it was meant for, if one is close enough (TOUCH.slop)
  _slopAct(x, y) {
    if (!this.layout || !this.tb) return null;
    const shown = Object.keys(this.tb).filter((id) => !this.tb[id].classList.contains('hidden'));
    return touchSlopTarget(x, y, this.layout.rects, shown);
  }
  _stickZone() { return this.layout ? this.layout.stick.w : window.innerWidth * TOUCH.stickZone; }
  // look multiplier for the current field of view (focal-length scale, see src/touch_look.js) and the
  // touch sensitivity setting; 1 when the game has not provided a context
  _lookMul() {
    const c = this.lookContext ? this.lookContext() : null;
    if (!c) return 1;
    return Number.isFinite(c.sens) ? c.sens : 1;
  }
  _emit(name, phase) { if (this.onAction) this.onAction(name, phase); }
  // let go of every hold-type optional action (lean, breath), its key and its event
  _releaseHeld() {
    for (const k of Object.keys(this.touchHeld)) {
      const def = TOUCH.actions[k];
      if (def && def.vkey) this.vkeys.delete(def.vkey);
      if (this.touchHeld[k]) { this.touchHeld[k] = false; this._emit(k, 'up'); }
    }
  }
  _act(act, on) {
    const tb = this.tb;
    const def = TOUCH.actions[act];
    if (this.flyMode && this.flyBoost && act === 'swap') { // a sortie: SWAP is the drone's BOOST
      if (on) this.pressed.add(DRONE_BOOST_KEY);
      tb?.swap?.classList.toggle('on', !!on);
      return;
    }
    if (this.flyMode && CONTEXT.flyDisabled.includes(act)) return; // dimmed while the drone flies
    if (act === 'fire' || act === 'extraFire') {
      let held = on, same = on;
      if (!on) for (const b of this._tbtn.values()) {
        if (b.act === 'fire' || b.act === 'extraFire') held = true;
        if (b.act === act) same = true;
      }
      this.btn[0] = held;
      if (on) this.btnPressed[0] = true;
      tb?.[act]?.classList.toggle('on', same);
      if (act==='extraFire' && !same && this.layout?.rects.extraFire) {
        tb.extraFire.style.left=this.layout.rects.extraFire.x+'px';
        tb.extraFire.style.top=this.layout.rects.extraFire.y+'px';
      }
    } else if (act === 'ads' && (this.adsMode === 'detonate' || this.adsMode === 'recall')) { if (on) this.btnPressed[2] = true; if (tb) tb.ads.classList.toggle('on', on); }
    else if (act === 'ads') {
      if (this.touchAimHold) {
        this.adsOn = !!on;
        this._syncAim();
        if (on) this.btnPressed[2] = true;
        if (tb && tb.ads) tb.ads.classList.toggle('on', this.adsOn);
        this._syncOptional();
      } else if (on) this._toggleAds();
    } else if (act === 'jump') {
      if (this.flyMode) { this.flyUp = !!on; if (tb) tb.jump.classList.toggle('on', !!on); }
      else if (on) this.pressed.add('Space'); // a vault / mantle: the detector decides on Space
    } else if (act === 'crouch') {
      if (this.flyMode) { this.flyDown = !!on; if (tb) tb.crouch.classList.toggle('on', !!on); }
      else if (this.touchCrouchHold) {
        if (on) { this.pressed.add('KeyC'); this.vkeys.add('KeyC'); }
        else if (![...this._tbtn.values()].some((b) => b.act === 'crouch')) this.vkeys.delete('KeyC');
        if (tb) tb.crouch.classList.toggle('on', this.vkeys.has('KeyC'));
      } else if (on) { this.pressed.add('KeyC'); if (this.vkeys.has('KeyC')) this.vkeys.delete('KeyC'); else this.vkeys.add('KeyC'); if (tb) tb.crouch.classList.toggle('on', this.vkeys.has('KeyC')); }
    }
    else if (act === 'reload') { if (on) this.pressed.add(this.flyMode ? DIVE_KEY : 'KeyR'); } // flying: RELOAD is DIVE
    else if (act === 'nade') {
      if (on) { this.pressed.add('KeyG'); this.vkeys.add('KeyG'); this.fragSwipe = 0; }
      else if (![...this._tbtn.values()].some(b => b.act === 'nade')) this.vkeys.delete('KeyG');
      tb?.nade?.classList.toggle('on', this.vkeys.has('KeyG'));
    }
    else if (act === 'swap') this._swapEdge(on);
    else if (act === 'pause') { if (on && this.onPause) this.onPause(); }
    else if (act === 'score') { if (on) { this._scoreTap = !this._scoreTap; if (tb) tb.score.classList.toggle('on', this._scoreTap); } }
    else if (act === 'context') { if (on) this.context.press('touch'); else if (![...this._tbtn.values()].some((b) => b.act === 'context')) this.context.lift('touch'); }
    else if (def) {
      // optional actions: the button holds its key down and reports; the feature that owns the action wires
      // the rest (zoom step, fire mode, hold breath through input.touchHeld)
      if (def.vkey) { if (on) this.vkeys.add(def.vkey); else this.vkeys.delete(def.vkey); }
      if (tb && tb[act]) tb[act].classList.toggle('on', on);
      if (def.kind === 'hold') { this.touchHeld[act] = on; this._emit(act, on ? 'down' : 'up'); return; }
      if (on) { this.pressed.add(act); this._emit(act, 'tap'); return; }
    }
    this._emit(act, on ? 'down' : 'up');
  }
  // the touch AIM button doubles as alt-fire: with the remote charges out it is a momentary DETONATE
  // (no aim toggle left on), with the drone out it is RECALL, otherwise the AIM toggle.
  // Desktop toggle aim also reads adsMode so detonate / recall / noAds weapons stay momentary.
  // mode: 'aim' | 'detonate' | 'recall' | 'none'
  setAdsMode(mode) {
    const next = mode || 'aim';
    if (this.adsMode === next) return;
    const prevLabel = this.adsMode === 'detonate' ? 'tb.detonate' : this.adsMode === 'recall' ? 'tb.recall' : 'tb.ads';
    this.adsMode = next;
    const alt = next === 'detonate' || next === 'recall';
    const momentary = isMomentaryAdsMode(next);
    if (momentary) {
      if (this.adsOn) this.clearAdsToggle();
      else this._syncAim();
    }
    if (!this.tb) return;
    const label = next === 'detonate' ? 'tb.detonate' : next === 'recall' ? 'tb.recall' : 'tb.ads';
    tx(this.tb.ads, label);
    this.tb.ads.classList.toggle('det', alt);
    if (momentary) this.tb.ads.classList.remove('on');
    if (label !== prevLabel) this.layoutTouch(); // the label length changes the fitted font size
  }
  // While the drone is flying, JUMP and CROUCH hold climb, FIRE shoots the drone's gun and RELOAD becomes DIVE
  // (the same key as E on a keyboard). The body ignores Space and C.
  // boost: the match's drone has a speed dash, on SWAP (src/config_drone_sortie.js).
  setFlyMode(on, boost = false) {
    const next = !!on;
    if (this.flyMode === next) return;
    this.flyMode = next;
    this.flyBoost = next && !!boost;
    if (!next) { this.flyUp = false; this.flyDown = false; }
    if (next) this.vkeys.delete('KeyC');
    if (!this.tb) return;
    tx(this.tb.reload, next ? 'tb.dive' : 'tb.reload');
    tx(this.tb.nade, next ? 'droneBombButton' : 'tb.nade'); // flying: FRAG drops the drone's grenade
    if (this.tb.swap) { tx(this.tb.swap, this.flyBoost ? 'droneBoostButton' : 'tb.swap'); this.tb.swap.classList.remove('on'); }
    this.tb.reload.classList.toggle('det', next);
    tx(this.tb.jump, next ? 'tb.up' : 'tb.jump');
    tx(this.tb.crouch, next ? 'tb.down' : 'tb.crouch');
    if (!next) { this.tb.jump.classList.remove('on'); this.tb.crouch.classList.remove('on'); }
    this.layoutTouch();
  }
  // ---------------------------------------------------------------- touch layout and the action API
  // which optional buttons exist right now (an enabled button that is hidden keeps its slot)
  _visible(name) {
    const def = TOUCH.actions[name];
    if (!def || !def.label || !this._enabled[name]) return false;
    const aiming = this.adsOn || this.btn[2];
    if (name === 'zoomIn' || name === 'zoomOut') return aiming && this.touchAim.variableZoom;
    if (name === 'breath') return aiming && this.touchAim.scoped;
    return true;
  }
  _syncOptional() {
    if (!this.tb) return;
    for (const name of Object.keys(TOUCH.actions)) { const b = this.tb[name]; if (b) b.classList.toggle('hidden', !this._visible(name)); }
  }
  setLeanButtons(on) {
    this.setActionEnabled('leanL', on);
    this.setActionEnabled('leanR', on);
  }
  /** Switch an optional action's button on or off at run time (leanL, leanR, zoomIn, zoomOut, breath, optic). */
  setActionEnabled(name, on) {
    const def = TOUCH.actions[name];
    if (!def || !def.label) return;
    this._enabled[name] = !!on;
    if (!on && this.touchHeld[name]) this._releaseHeld();
    this.layoutTouch();
  }
  /** Alias of setActionEnabled for the shared tools. */
  setFeature(name, on) { this.setActionEnabled(name, on); }
  /** Which optional buttons exist: { leanL: false, leanR: false, zoomIn: false, ... }. */
  get features() {
    const out = {};
    for (const name of Object.keys(TOUCH.actions)) if (TOUCH.actions[name].label) out[name] = !!this._enabled[name];
    return out;
  }
  /** Light the JUMP button while a vault plan exists; the tap still presses Space. */
  setVaultHint(on) {
    if (this.tb && this.tb.jump) this.tb.jump.classList.toggle('hint', !!on);
  }
  /** Test hook: safe-area insets to lay out for instead of the device's. */
  setSafeAreaOverride(insets) { this._safeOverride = insets || null; this.layoutTouch(); }
  /** Aim context of the weapon in hand: { variableZoom, scoped, autoLean }. Call again when it changes. */
  setAimContext(ctx) {
    Object.assign(this.touchAim, ctx || {});
    this._syncOptional();
  }
  /** Re-read the viewport and the safe area and place every button and HUD block (call on resize). */
  layoutTouch() {
    if (!this.touchRoot || !this.tb) return;
    const doc = this.touchRoot.ownerDocument, win = doc.defaultView || window;
    const actions = {};
    for (const name of Object.keys(TOUCH.actions)) if (TOUCH.actions[name].label) actions[name] = !!this._enabled[name];
    // WebKit's element-full-screen exit "X" sits in the top-left corner: reserve it when in full screen, so no
    // control (or the minimap) is drawn under it (src/touch_layout.js fullscreenSafe).
    const baseSafe = this._safeOverride || readSafeArea(doc);
    const safe = isFullscreen(doc) ? fullscreenSafe(baseSafe) : baseSafe;
    const lay = touchLayout({ w: win.innerWidth, h: win.innerHeight, safe }, { profile: this.touchPrefs, team: this._team, actions, topBar: readTopBar(doc) });
    this.layout = lay;
    this.tb.extraFire.classList.toggle('hidden', !lay.rects.extraFire);
    for (const id of Object.keys(lay.rects)) {
      const b = this.tb[id], r = lay.rects[id];
      if (!b) continue;
      b.style.left = r.x + 'px'; b.style.top = r.y + 'px'; b.style.width = r.w + 'px'; b.style.height = r.h + 'px';
      b.style.fontSize = touchLabelFont(Math.min(r.w, r.h), b.textContent) + 'px';
      fitLabel(b);
    }
    // the in-match FULL SCREEN button: positioned here, shown / hidden by src/fullscreen_ui.js
    const fsr = lay.rects.fullscreen;
    if (this.fsBtn && fsr) {
      this.fsBtn.style.left = fsr.x + 'px'; this.fsBtn.style.top = fsr.y + 'px';
      this.fsBtn.style.width = fsr.w + 'px'; this.fsBtn.style.height = fsr.h + 'px';
    }
    this._syncOptional();
    if (this.tb.score) this.tb.score.classList.toggle('hidden', !this._team);
    // the two HUD blocks and the team panels read these variables (src/index.html, src/hud_team_css.js)
    const st = doc.documentElement.style, px = (v) => Math.round(v) + 'px';
    const h = lay.hud.health, a = lay.hud.ammo;
    st.setProperty('--tb-health-x', px(h.x)); st.setProperty('--tb-health-y', px(h.y));
    st.setProperty('--tb-health-w', px(h.w)); st.setProperty('--tb-health-h', px(h.h));
    st.setProperty('--tb-ammo-x', px(a.x)); st.setProperty('--tb-ammo-y', px(a.y));
    st.setProperty('--tb-ammo-w', px(a.w)); st.setProperty('--tb-ammo-h', px(a.h));
    st.setProperty('--tb-font-health', px(lay.fonts.health)); st.setProperty('--tb-font-ammo', px(lay.fonts.ammo));
    st.setProperty('--tb-font-name', px(lay.fonts.name));
    st.setProperty('--tb-name-display', lay.hud.ammo.compact ? 'none' : 'block'); // no room for the weapon name
    st.setProperty('--tb-cluster-w', px(lay.clusterW + TOUCH.edge));
    // a test override of the insets must reach the CSS rules that use env(safe-area-inset-*) as well
    if (this._safeOverride) for (const k of ['top', 'right', 'bottom', 'left']) st.setProperty('--safe-' + k, px(safe[k]));
  }
  // show or hide the touch layer; hiding also releases everything that is held
  setTouchVisible(v) {
    if (v && this.touchPrefs) window.__game.touchControls.onFirstMatch?.();
    if (v && this.touchPrefs?.drag && this.touchPrefs.hints < MOBILE.hintMatches) {
      this.touchPrefs.hints++; saveProfile(this.touchPrefs);
      this.tb.fire.classList.add('coach');
      clearTimeout(this.coachTimer);
      this.coachTimer=setTimeout(()=>this.tb.fire.classList.remove('coach'), MOBILE.hintMs);
    }
    this.lastViewTap=null;
    this.touchOn = !!v;
    if (this.touchRoot) this.touchRoot.classList.toggle('hidden', !v);
    if (!v) { this.releaseAll(); if (this.tb) for (const k of Object.keys(this.tb)) this.tb[k].classList.remove('on'); }
    else this.layoutTouch();
    this.onTouchVisible?.(!!v);
  }
  // a slide started from the touch CROUCH button: that tap was the trigger, not a crouch toggle
  clearCrouchToggle() {
    this.crouchOn = false;
    this.vkeys.delete('KeyC');
    if (this.tb) this.tb.crouch.classList.remove('on');
  }
  // called at the start of every round so aim / crouch toggles do not carry over
  resetToggles() {
    this._scoreTap = false; if (this.tb && this.tb.score) this.tb.score.classList.remove('on');
    this.slotPick?.cancel();
    this._mouseBtn2 = false; this.adsOn = false; this.crouchOn = false; this.btn[2] = false; this.vkeys.delete('KeyC');
    if (this.flyMode) this.setFlyMode(false);
    this._releaseHeld();
    clearTouchMoveHud(this.stick, this.tb?.crouch, this._hudPrev);
    if (this.tb) { for (const k of Object.keys(this.tb)) this.tb[k].classList.remove('on'); this._syncOptional(); }
  }
};
