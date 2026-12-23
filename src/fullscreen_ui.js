// Full screen in the game (src/fullscreen.js has the browser calls). Four parts:
//  * Auto: one capture-phase click listener on the document asks for full screen when a button that starts,
//    joins or resumes a match is pressed. Capture runs before the button's own handler, so the request is
//    made in the same gesture and before that handler asks for pointer lock (src/input.js lock()).
//  * Auto retry (touch, src/fullscreen_auto.js): a touch player can reach a live match with no gesture at
//    all (a guest whose match the host started, a rejoin, the next round, a return from a hidden tab), so on
//    the next qualifying gesture inside the match (pointerup / touchend / click — user-activation events, never
//    touchstart/touchmove) the game asks again, once. A deliberate exit stops the retries for that match.
//  * Buttons: FULL SCREEN / EXIT FULL SCREEN on the start screen (#fsBtn), the pause card (#fsPauseBtn) and
//    the first-run touch picker (#fsFirstBtn), plus an always-available in-match button in the touch HUD
//    (#fsTouchBtn, placed by src/touch_layout.js and src/input.js). All are hidden when the API is missing.
//  * Add-to-Home-Screen hint: on iOS/iPadOS, not standalone, when the API is missing or the requests were
//    refused twice, the dead buttons are hidden and a short dismissible start-screen hint explains the fix.
// Leaving full screen during a running match pauses it (on desktop Esc also frees the mouse, which pauses
// through _onLock first); the game never re-enters on its own.
import {
  canFullscreen, isFullscreen, shouldAutoEnter, enterFullscreen, exitFullscreen,
  onFullscreenChange, onLeaveAction, isIOSDevice, isStandalone, shouldShowStandaloneHint,
} from './fullscreen.js';
import { createAutoState, autoStateOnChange, shouldAutoRetry, markRetried } from './fullscreen_auto.js';
import { t } from './menu_text.js';

/** The buttons whose click starts, joins or resumes a match (ids, plus the pairing strip's play button). */
export const FULLSCREEN_TRIGGERS = Object.freeze([
  '#playBtn', '#resumeBtn', '#restartBtn', '#againBtn', '#joinGo', '#teamJoinGo', '#teamOfflineBtn',
  '#lobbyStart', '#lobbyPractice', '#lobbyReady', '#firstPlay', '.pair-play',
]);
const TRIGGER_SELECTOR = FULLSCREEN_TRIGGERS.join(',');

/** The toggle buttons' ids: start screen, pause card, and the first-run touch-controls picker (touch_settings.js). */
export const FULLSCREEN_BUTTONS = Object.freeze(['fsBtn', 'fsPauseBtn', 'fsFirstBtn']);

/** How many refused requests before the feature gives up and offers the Add-to-Home-Screen hint instead. */
export const REFUSALS_BEFORE_HINT = 2;

const HINT_KEY = 'rivals.fsHint';

/** True when a click on this element should ask for full screen under the Auto setting. */
export function isTrigger(el) {
  return !!(el && typeof el.closest === 'function' && el.closest(TRIGGER_SELECTOR) && !el.closest('button:disabled'));
}

/** Add (or replace) the dismissible Add-to-Home-Screen hint to the start menu (#menu). Never blocks play. */
export function mountStandaloneHint(doc = globalThis.document, win = globalThis) {
  const menu = doc && doc.getElementById && doc.getElementById('menu');
  if (!menu || menu.querySelector('#fsHint')) return null;
  const note = doc.createElement('div');
  note.id = 'fsHint';
  note.setAttribute('role', 'note');
  const text = doc.createElement('span');
  text.setAttribute('data-t', 'fsHint'); text.textContent = t('fsHint');
  const x = doc.createElement('button');
  x.type = 'button';
  x.className = 'sn-x';
  x.textContent = '×';
  x.setAttribute('data-t-aria', 'dismiss'); x.setAttribute('aria-label', t('dismiss'));
  x.addEventListener('click', () => {
    note.remove();
    try { (win && win.localStorage || globalThis.localStorage).setItem(HINT_KEY, '1'); } catch { /* private mode */ }
  });
  note.append(text, x);
  menu.appendChild(note);
  return note;
}

export function installFullscreen(g, doc = globalThis.document, win = globalThis) {
  if (!doc || !doc.body) return null;
  const nav = win && win.navigator;
  const ios = isIOSDevice({ ua: nav && nav.userAgent, platform: nav && nav.platform, maxTouchPoints: nav && nav.maxTouchPoints });
  const standalone = isStandalone(win);
  let supported = canFullscreen(doc);
  let refusals = 0;
  let auto = createAutoState();
  doc.body.classList.toggle('nofs', !supported);
  const buttons = FULLSCREEN_BUTTONS.map((id) => doc.getElementById(id)).filter(Boolean);

  const showFsTouch = () => !!(
    g.input && g.input.fsBtn && supported && g.touchMode && g.input.touchOn && !g.paused
    && !isFullscreen(doc) && g.input.layout && g.input.layout.rects.fullscreen
  );
  const sync = () => {
    const on = isFullscreen(doc);
    for (const b of buttons) {
      b.hidden = !supported;
      b.setAttribute('data-t', on ? 'fsExit' : 'fsButton'); b.textContent = t(on ? 'fsExit' : 'fsButton');
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('on', on);
    }
    if (g.input && g.input.fsBtn) g.input.fsBtn.hidden = !showFsTouch();
  };
  const opts = () => ({ landscape: !!g.touchMode });

  const ensureHint = () => {
    try { if (win && win.localStorage && win.localStorage.getItem(HINT_KEY) === '1') return; } catch { /* private mode */ }
    if (shouldShowStandaloneHint({ canFull: supported, refusals, isIOS: ios, standalone })) mountStandaloneHint(doc, win);
  };
  const recordRefusal = () => {
    refusals += 1;
    if (refusals >= REFUSALS_BEFORE_HINT) { supported = false; ensureHint(); sync(); }
  };
  let asking = false; // PLAY in team mode clicks a second trigger in the same gesture: ask once
  const ask = () => {
    if (asking || !supported) return;
    asking = true;
    enterFullscreen(doc, opts()).then((ok) => {
      asking = false;
      if (!ok && supported) recordRefusal();
    });
  };
  if (supported) {
    doc.addEventListener('click', (e) => {
      if (isTrigger(e.target) && shouldAutoEnter(g.settings, doc)) ask();
    }, true);
    if (g.touchMode) {
      // automatic retry: the next qualifying gesture inside a running match asks again, once (never on
      // touchstart/touchmove, which WebKit does not treat as a user activation). All three event types
      // coalesce through `retried` and `asking`, so one tap is one request.
      const retry = () => {
        if (!shouldAutoRetry(auto, { touch: true, settings: g.settings, doc, inMatch: g._inMatch() })) return;
        auto = markRetried(auto);
        ask();
      };
      for (const n of ['pointerup', 'touchend', 'click']) doc.addEventListener(n, retry, true);
    }
    for (const b of buttons) {
      b.addEventListener('click', () => (isFullscreen(doc) ? exitFullscreen(doc) : ask()));
    }
    onFullscreenChange(doc, (active) => {
      auto = autoStateOnChange(auto, active, g._inMatch());
      // pause first, then sync, so the in-match button is hidden by the time the pause card shows
      if (onLeaveAction(active, { inMatch: g._inMatch(), paused: g.paused }) === 'pause') g.pause();
      sync();
      // re-lay the touch HUD so the full-screen exit-"X" inset applies on enter / exit
      if (g.input && g.input.layoutTouch) g.input.layoutTouch();
    });
  }
  if (g.input) {
    // match entered / left on a touch device (setTouchVisible): leaving resets the per-match flags so a
    // deliberate exit or a spent retry never leaks into the next match; entering syncs the button.
    g.input.onTouchVisible = (v) => {
      if (!v) auto = createAutoState();
      sync();
    };
    g.input.onFullscreenTap = () => ask(); // the in-match #fsTouchBtn
  }
  sync();
  ensureHint();
  return { supported, sync };
}
