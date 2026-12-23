// Full screen (requested 2026-12-13): the browser allows it only inside a user gesture, so the game asks
// for it on the clicks that start, join or resume a match (src/fullscreen_ui.js) and from the FULL SCREEN
// button. Chrome is the target; the webkit-prefixed API is read too, and every call is feature-detected so a
// browser without it (iPhone Safari) gets no button and no error. Every function takes the document (and the
// screen) as arguments, so tests run without a DOM. Keyboard lock (navigator.keyboard.lock) is left out on
// purpose: with it a short Esc no longer leaves full screen or frees the mouse, and Esc-to-pause (src/main.js
// _onLock) relies on the browser freeing the mouse on Esc.

/** The setting values: 'auto' enters full screen on the match-start clicks, 'off' never asks for it. */
export const FULLSCREEN_MODES = Object.freeze(['auto', 'off']);
export const FULLSCREEN_DEFAULT = 'auto';

/** A saved or typed value as one of FULLSCREEN_MODES (anything unknown is the default). */
export const cleanFullscreenMode = (v) => (FULLSCREEN_MODES.includes(v) ? v : FULLSCREEN_DEFAULT);

const target = (doc) => (doc && doc.documentElement) || null;
const quiet = (p) => (p && typeof p.then === 'function' ? p.then(() => true, () => false) : Promise.resolve(true));

/** True when this browser can put the page in full screen (standard or webkit-prefixed API, and allowed). */
export function canFullscreen(doc = globalThis.document) {
  const el = target(doc);
  if (!el) return false;
  const std = !!doc.fullscreenEnabled && typeof el.requestFullscreen === 'function';
  const wk = !!doc.webkitFullscreenEnabled && typeof el.webkitRequestFullscreen === 'function';
  return std || wk;
}

export function isFullscreen(doc = globalThis.document) {
  return !!(doc && (doc.fullscreenElement || doc.webkitFullscreenElement));
}

/** Auto mode, a browser that can, and not already there: the start / resume click should ask. */
export function shouldAutoEnter(settings, doc = globalThis.document) {
  return cleanFullscreenMode(settings && settings.fullscreen) === 'auto' && canFullscreen(doc) && !isFullscreen(doc);
}

/** The toggle button's label. */
export const fullscreenLabel = (active) => (active ? 'Exit full screen' : 'Full screen');

/**
 * Ask for full screen. Resolves true when the request was accepted, false when it was refused or impossible;
 * never rejects and never throws (a refused request is normal outside a gesture). Call it synchronously in
 * the click handler. opts.landscape: once granted, also try screen.orientation.lock('landscape') (tablets).
 */
export function enterFullscreen(doc = globalThis.document, opts = {}) {
  if (!canFullscreen(doc) || isFullscreen(doc)) return Promise.resolve(isFullscreen(doc));
  const el = target(doc);
  let req;
  try {
    req = typeof el.requestFullscreen === 'function' && doc.fullscreenEnabled
      ? el.requestFullscreen({ navigationUI: 'hide' })
      : el.webkitRequestFullscreen();
  } catch (e) {
    return Promise.resolve(false);
  }
  return quiet(req).then((ok) => {
    if (ok && opts.landscape) lockLandscape(opts.screen ?? globalThis.screen);
    return ok;
  });
}

/** Leave full screen; resolves when done, never rejects. */
export function exitFullscreen(doc = globalThis.document) {
  if (!isFullscreen(doc)) return Promise.resolve(true);
  try {
    if (typeof doc.exitFullscreen === 'function' && doc.fullscreenElement) return quiet(doc.exitFullscreen());
    if (typeof doc.webkitExitFullscreen === 'function') return quiet(doc.webkitExitFullscreen());
  } catch (e) { /* fall through */ }
  return Promise.resolve(false);
}

/** Try to keep a tablet in landscape; only works in full screen on Chrome, refused silently elsewhere. */
export function lockLandscape(scr = globalThis.screen) {
  const o = scr && scr.orientation;
  if (!o || typeof o.lock !== 'function') return Promise.resolve(false);
  try { return quiet(o.lock('landscape')); } catch (e) { return Promise.resolve(false); }
}

/** fn(active) on every full-screen change (standard and webkit events); returns the unsubscribe function. */
export function onFullscreenChange(doc, fn) {
  if (!doc || typeof doc.addEventListener !== 'function') return () => {};
  const handler = () => fn(isFullscreen(doc));
  const names = ['fullscreenchange', 'webkitfullscreenchange'];
  for (const n of names) doc.addEventListener(n, handler);
  return () => { for (const n of names) doc.removeEventListener(n, handler); };
}

/**
 * What a full-screen change during play should do: leaving it in a running, unpaused match pauses (the pause
 * card's Resume brings it back); nothing ever re-enters on its own.
 */
export function onLeaveAction(active, s) {
  if (active || !s) return null;
  return s.inMatch && !s.paused ? 'pause' : null;
}

/** iOS / iPadOS (including iPadOS 13+ which reports a desktop Mac UA) for the Add-to-Home-Screen hint. */
export function isIOSDevice({ ua = '', platform = '', maxTouchPoints = 0 } = {}) {
  const u = String(ua);
  if (/iPad|iPhone|iPod/.test(u)) return true;
  // Chrome, Firefox and Edge for iOS exist only on iOS / iPadOS, also when they send a desktop (Macintosh) UA
  if (/CriOS|FxiOS|EdgiOS/.test(u)) return true;
  if (/ipad|iphone|ipod/.test(String(platform).toLowerCase())) return true;
  // iPadOS 13+ spoofs a Mac UA but is the only Mac that ships multi-touch by default; genuine desktop
  // engines (a Mac with a touch screen) are excluded before it.
  return /Macintosh/.test(u) && /AppleWebKit/.test(u) && Number(maxTouchPoints) > 1
    && !/(Chrome|Firefox|Edg|OPR)\//.test(u);
}

/** Running from an installed home-screen app: iOS Safari standalone, or the PWA display-mode: standalone. */
export function isStandalone(win = globalThis) {
  if (win && win.navigator && win.navigator.standalone === true) return true;
  if (win && typeof win.matchMedia === 'function') {
    try { if (win.matchMedia('(display-mode: standalone)').matches) return true; } catch (e) { /* unsupported */ }
  }
  return false;
}

/**
 * Show the Add-to-Home-Screen hint: on iOS/iPadOS, not already standalone, when the API is missing
 * (canFull false) or the requests were refused twice. Dead buttons are hidden instead (fullscreen_ui.js).
 */
export function shouldShowStandaloneHint({ canFull, refusals = 0, isIOS, standalone }) {
  return !!isIOS && !standalone && (!canFull || refusals >= 2);
}
