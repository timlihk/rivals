import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  FULLSCREEN_MODES, cleanFullscreenMode, canFullscreen, isFullscreen, shouldAutoEnter, fullscreenLabel,
  enterFullscreen, exitFullscreen, lockLandscape, onFullscreenChange, onLeaveAction,
  isIOSDevice, isStandalone, shouldShowStandaloneHint,
} from '../src/fullscreen.js';
import { readSettings } from '../src/settings_load.js';

// a stand-in document: std = standard API, wk = webkit-prefixed only, none = iPhone-like
function fakeDoc({ api = 'std', enabled = true, grant = true, throws = false } = {}) {
  const listeners = new Map();
  const calls = [];
  const doc = {
    fullscreenElement: null, webkitFullscreenElement: null, calls,
    addEventListener: (n, f) => listeners.set(n, [...(listeners.get(n) || []), f]),
    removeEventListener: (n, f) => listeners.set(n, (listeners.get(n) || []).filter((x) => x !== f)),
    fire: (n) => (listeners.get(n) || []).forEach((f) => f()),
    count: (n) => (listeners.get(n) || []).length,
  };
  const el = {};
  doc.documentElement = el;
  const settle = (key) => {
    if (throws) throw new Error('not allowed');
    if (!grant) return Promise.reject(new TypeError('gesture'));
    doc[key] = el;
    return Promise.resolve();
  };
  if (api === 'std') {
    doc.fullscreenEnabled = enabled;
    el.requestFullscreen = (o) => { calls.push(['request', o]); return settle('fullscreenElement'); };
    doc.exitFullscreen = () => { calls.push(['exit']); doc.fullscreenElement = null; return Promise.resolve(); };
  } else if (api === 'wk') {
    doc.webkitFullscreenEnabled = enabled;
    el.webkitRequestFullscreen = () => { calls.push(['wkrequest']); settle('webkitFullscreenElement'); return undefined; };
    doc.webkitExitFullscreen = () => { calls.push(['wkexit']); doc.webkitFullscreenElement = null; };
  }
  return doc;
}

test('setting values: auto is the default, unknown values fall back to it', () => {
  assert.deepEqual([...FULLSCREEN_MODES], ['auto', 'off']);
  assert.equal(cleanFullscreenMode('off'), 'off');
  assert.equal(cleanFullscreenMode('auto'), 'auto');
  for (const v of [undefined, null, '', 'on', true, 1]) assert.equal(cleanFullscreenMode(v), 'auto');
});

test('readSettings keeps a saved Off and repairs junk', () => {
  const d = { fullscreen: 'auto', map: 'pier' };
  assert.equal(readSettings(d, '{"fullscreen":"off"}').fullscreen, 'off');
  assert.equal(readSettings(d, '{"fullscreen":"sideways"}').fullscreen, 'auto');
  assert.equal(readSettings(d, null).fullscreen, 'auto');
  assert.equal(readSettings({ map: 'pier' }, '{}').fullscreen, 'auto', 'a build without the default still gets auto');
});

test('feature detection: standard, webkit-prefixed, disabled, missing', () => {
  assert.equal(canFullscreen(fakeDoc()), true);
  assert.equal(canFullscreen(fakeDoc({ api: 'wk' })), true);
  assert.equal(canFullscreen(fakeDoc({ enabled: false })), false, 'blocked by policy / iframe');
  assert.equal(canFullscreen(fakeDoc({ api: 'none' })), false, 'iPhone Safari');
  assert.equal(canFullscreen(null), false);
  assert.equal(canFullscreen({}), false);
  assert.equal(isFullscreen(null), false);
});

test('shouldAutoEnter: only with Auto, support, and not already full screen', () => {
  const doc = fakeDoc();
  assert.equal(shouldAutoEnter({ fullscreen: 'auto' }, doc), true);
  assert.equal(shouldAutoEnter({}, doc), true, 'missing setting = auto');
  assert.equal(shouldAutoEnter({ fullscreen: 'off' }, doc), false);
  assert.equal(shouldAutoEnter({ fullscreen: 'auto' }, fakeDoc({ api: 'none' })), false);
  doc.fullscreenElement = doc.documentElement;
  assert.equal(shouldAutoEnter({ fullscreen: 'auto' }, doc), false);
});

test('enterFullscreen asks once with navigationUI hide and resolves true', async () => {
  const doc = fakeDoc();
  assert.equal(await enterFullscreen(doc), true);
  assert.deepEqual(doc.calls, [['request', { navigationUI: 'hide' }]]);
  assert.equal(isFullscreen(doc), true);
  assert.equal(await enterFullscreen(doc), true, 'already there: no second request');
  assert.equal(doc.calls.length, 1);
});

test('enterFullscreen never rejects or throws when refused', async () => {
  assert.equal(await enterFullscreen(fakeDoc({ grant: false })), false);
  assert.equal(await enterFullscreen(fakeDoc({ throws: true })), false);
  assert.equal(await enterFullscreen(fakeDoc({ api: 'none' })), false);
  assert.equal(await enterFullscreen(undefined), false);
});

test('webkit-prefixed path (no promise) works', async () => {
  const doc = fakeDoc({ api: 'wk' });
  assert.equal(await enterFullscreen(doc), true);
  assert.equal(isFullscreen(doc), true);
  assert.equal(await exitFullscreen(doc), true);
  assert.deepEqual(doc.calls, [['wkrequest'], ['wkexit']]);
});

test('landscape lock is tried only after a granted request, rejection ignored', async () => {
  const locks = [];
  const scr = { orientation: { lock: (o) => { locks.push(o); return Promise.reject(new Error('NotSupported')); } } };
  assert.equal(await enterFullscreen(fakeDoc({ grant: false }), { landscape: true, screen: scr }), false);
  assert.deepEqual(locks, []);
  assert.equal(await enterFullscreen(fakeDoc(), { landscape: true, screen: scr }), true);
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(locks, ['landscape']);
  assert.equal(await lockLandscape({}), false, 'no screen.orientation');
  assert.equal(await lockLandscape({ orientation: { lock: () => { throw new Error('x'); } } }), false);
});

test('exitFullscreen is a no-op when not full screen', async () => {
  const doc = fakeDoc();
  assert.equal(await exitFullscreen(doc), true);
  assert.deepEqual(doc.calls, []);
});

test('change listener reports the state and unsubscribes from both event names', () => {
  const doc = fakeDoc();
  const seen = [];
  const off = onFullscreenChange(doc, (a) => seen.push(a));
  doc.fullscreenElement = doc.documentElement; doc.fire('fullscreenchange');
  doc.fullscreenElement = null; doc.fire('webkitfullscreenchange');
  assert.deepEqual(seen, [true, false]);
  off();
  assert.equal(doc.count('fullscreenchange') + doc.count('webkitfullscreenchange'), 0);
  assert.equal(typeof onFullscreenChange(null, () => {}), 'function');
});

test('leaving full screen pauses a running match only; never re-enters', () => {
  assert.equal(onLeaveAction(false, { inMatch: true, paused: false }), 'pause');
  assert.equal(onLeaveAction(false, { inMatch: true, paused: true }), null);
  assert.equal(onLeaveAction(false, { inMatch: false, paused: false }), null);
  assert.equal(onLeaveAction(true, { inMatch: true, paused: false }), null);
  assert.equal(onLeaveAction(false, null), null);
});

test('labels', () => {
  assert.equal(fullscreenLabel(false), 'Full screen');
  assert.equal(fullscreenLabel(true), 'Exit full screen');
});

test('keyboard lock stays out (Esc must keep freeing the mouse, which pauses)', () => {
  const src = fs.readFileSync(new URL('../src/fullscreen.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src.replace(/^\/\/.*$/gm, ''), /keyboard\s*\.\s*lock/);
});

test('isIOSDevice: iPad/iPhone UA, platform, and the iPadOS 13+ desktop UA; not a desktop Mac', () => {
  assert.equal(isIOSDevice({ ua: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' }), true);
  assert.equal(isIOSDevice({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' }), true);
  assert.equal(isIOSDevice({ platform: 'iPad' }), true);
  assert.equal(isIOSDevice({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', maxTouchPoints: 5 }), true, 'iPadOS 13+ reports a Mac UA');
  assert.equal(isIOSDevice({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', maxTouchPoints: 5 }), false, 'desktop Chrome on a touch Mac is not iOS');
  assert.equal(isIOSDevice({ ua: 'Mozilla/5.0 (Linux; Android 13)' }), false);
  assert.equal(isIOSDevice({}), false);
});

test('isStandalone: navigator.standalone or the PWA display-mode: standalone', () => {
  assert.equal(isStandalone({ navigator: { standalone: true } }), true);
  assert.equal(isStandalone({ navigator: {}, matchMedia: () => ({ matches: true }) }), true);
  assert.equal(isStandalone({ navigator: {}, matchMedia: () => ({ matches: false }) }), false);
  assert.equal(isStandalone({ navigator: {} }), false);
  assert.equal(isStandalone(undefined), false);
});

test('shouldShowStandaloneHint: iOS, not standalone, and missing API or two refusals', () => {
  assert.equal(shouldShowStandaloneHint({ canFull: false, refusals: 0, isIOS: true, standalone: false }), true);
  assert.equal(shouldShowStandaloneHint({ canFull: true, refusals: 0, isIOS: true, standalone: false }), false);
  assert.equal(shouldShowStandaloneHint({ canFull: true, refusals: 1, isIOS: true, standalone: false }), false);
  assert.equal(shouldShowStandaloneHint({ canFull: true, refusals: 2, isIOS: true, standalone: false }), true);
  assert.equal(shouldShowStandaloneHint({ canFull: false, refusals: 0, isIOS: true, standalone: true }), false, 'already standalone');
  assert.equal(shouldShowStandaloneHint({ canFull: false, refusals: 0, isIOS: false, standalone: false }), false, 'not iOS');
});

test('isIOSDevice: Chrome for iPad sending a desktop UA is still iPadOS', () => {
  const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Version/18.0 Safari/604.1';
  assert.equal(isIOSDevice({ ua, platform: 'MacIntel', maxTouchPoints: 5 }), true);
});
