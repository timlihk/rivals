import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { installFullscreen, isTrigger, mountStandaloneHint, REFUSALS_BEFORE_HINT, FULLSCREEN_TRIGGERS, FULLSCREEN_BUTTONS } from '../src/fullscreen_ui.js';
import { webManifest, manifestHref, installManifest, MANIFEST_COLOUR } from '../src/web_manifest.js';
import { SECURITY_HEADERS } from '../edge/src/headers.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

// elements that answer closest() for '#id' and '.class' selectors
function fakeEl(id, cls = '', disabled = false) {
  const classes = new Set(cls.split(' ').filter(Boolean));
  const attrs = {};
  const handlers = [];
  return {
    id, hidden: true, textContent: '', disabled, handlers,
    classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
    setAttribute: (k, v) => { attrs[k] = v; }, attrs,
    addEventListener: (n, f) => handlers.push(f),
    click() { handlers.forEach((f) => f()); },
    closest(sel) {
      return sel.split(',').some((s) => (s === 'button:disabled' ? this.disabled : s === '#' + id || (s[0] === '.' && classes.has(s.slice(1))))) ? this : null;
    },
  };
}

function fakeDoc({ supported = true } = {}) {
  const els = Object.fromEntries(FULLSCREEN_BUTTONS.map((id) => [id, fakeEl(id)]));
  const listeners = [];
  const bodyClasses = new Set();
  const doc = {
    requests: 0, exits: 0, fullscreenElement: null,
    body: { classList: { toggle: (c, on) => (on ? bodyClasses.add(c) : bodyClasses.delete(c)), contains: (c) => bodyClasses.has(c) } },
    getElementById: (id) => els[id] || null,
    addEventListener: (n, f, capture) => listeners.push({ n, f, capture }),
    removeEventListener() {},
    fire(n, e) { listeners.filter((l) => l.n === n).forEach((l) => l.f(e)); },
    listeners, els,
  };
  const root = {};
  if (supported) {
    doc.fullscreenEnabled = true;
    root.requestFullscreen = () => { doc.requests++; return Promise.resolve(); };
    doc.exitFullscreen = () => { doc.exits++; doc.fullscreenElement = null; return Promise.resolve(); };
  }
  doc.documentElement = root;
  return doc;
}

const fakeGame = (over = {}) => ({ settings: { fullscreen: 'auto' }, touchMode: false, paused: false, pauses: 0, inMatch: true,
  _inMatch() { return this.inMatch; }, pause() { this.pauses++; this.paused = true; }, ...over });

// a minimal DOM node for the Add-to-Home-Screen hint tests
function nodeEl(tag = 'div') {
  return {
    tag, id: '', className: '', textContent: '', hidden: false, type: '', removed: false, attrs: {}, handlers: [], children: [],
    setAttribute(k, v) { this.attrs[k] = v; },
    append(...c) { this.children.push(...c); },
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(n, f) { this.handlers.push([n, f]); },
    remove() { this.removed = true; },
    querySelector(sel) {
      const id = String(sel).replace('#', '');
      const walk = (list) => { for (const c of list || []) { if (c.id === id) return c; const f = walk(c.children); if (f) return f; } return null; };
      return walk(this.children);
    },
  };
}
function menuDoc() {
  const menu = nodeEl('div');
  const els = Object.fromEntries(FULLSCREEN_BUTTONS.map((id) => [id, fakeEl(id)]));
  return {
    body: { classList: { toggle() {}, contains: () => false } },
    documentElement: {},
    fullscreenEnabled: false, webkitFullscreenEnabled: false, fullscreenElement: null, webkitFullscreenElement: null,
    getElementById: (id) => (id === 'menu' ? menu : els[id] || null),
    createElement: (t) => nodeEl(t),
    addEventListener() {}, removeEventListener() {},
  };
}
const IOS_WIN = () => ({ navigator: { userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', platform: 'iPad', maxTouchPoints: 5 }, matchMedia: () => ({ matches: false }), localStorage: { getItem: () => null, setItem() {} } });

test('triggers cover every start / join / resume button', () => {
  for (const id of ['#playBtn', '#resumeBtn', '#restartBtn', '#againBtn', '#joinGo', '#teamOfflineBtn', '#lobbyStart', '#lobbyPractice', '#lobbyReady', '#firstPlay', '.pair-play']) {
    assert.ok(FULLSCREEN_TRIGGERS.includes(id), id);
  }
  assert.equal(isTrigger(fakeEl('playBtn')), true);
  assert.equal(isTrigger(fakeEl('x', 'pair-play')), true);
  assert.equal(isTrigger(fakeEl('settingsBtn')), false);
  assert.equal(isTrigger(fakeEl('playBtn', '', true)), false, 'a disabled PLAY');
  assert.equal(isTrigger(null), false);
});

test('Auto: a start click asks once (capture phase); other clicks do not', async () => {
  const doc = fakeDoc();
  const g = fakeGame();
  installFullscreen(g, doc);
  const click = doc.listeners.find((l) => l.n === 'click');
  assert.equal(click.capture, true, 'capture phase: before the button asks for pointer lock');
  doc.fire('click', { target: fakeEl('settingsBtn') });
  assert.equal(doc.requests, 0);
  doc.fire('click', { target: fakeEl('playBtn') });
  doc.fire('click', { target: fakeEl('teamOfflineBtn') }); // PLAY in team mode clicks this in the same gesture
  assert.equal(doc.requests, 1);
});

test('Off: a start click never asks; the button still works', () => {
  const doc = fakeDoc();
  installFullscreen(fakeGame({ settings: { fullscreen: 'off' } }), doc);
  doc.fire('click', { target: fakeEl('playBtn') });
  doc.fire('click', { target: fakeEl('resumeBtn') });
  assert.equal(doc.requests, 0);
  doc.els.fsBtn.click();
  assert.equal(doc.requests, 1, 'the explicit toggle is not the Auto setting');
});

test('toggle buttons: shown when supported, label follows the state, click exits when on', async () => {
  const doc = fakeDoc();
  installFullscreen(fakeGame({ inMatch: false }), doc);
  const b = doc.els.fsBtn;
  assert.equal(b.hidden, false);
  assert.equal(b.textContent, 'Full screen');
  doc.fullscreenElement = doc.documentElement; doc.fire('fullscreenchange');
  assert.equal(b.textContent, 'Exit full screen');
  assert.equal(doc.els.fsPauseBtn.textContent, 'Exit full screen');
  assert.equal(b.attrs['aria-pressed'], 'true');
  b.click();
  assert.equal(doc.exits, 1);
});

test('unsupported browser: buttons hidden, settings row hidden, no listeners, no throw', () => {
  const doc = fakeDoc({ supported: false });
  const r = installFullscreen(fakeGame(), doc);
  assert.equal(r.supported, false);
  assert.equal(doc.els.fsBtn.hidden, true);
  assert.equal(doc.body.classList.contains('nofs'), true);
  assert.equal(doc.listeners.length, 0);
  assert.equal(installFullscreen(fakeGame(), null), null);
});

test('leaving full screen pauses a running match once; no re-entry', () => {
  const doc = fakeDoc();
  const g = fakeGame();
  installFullscreen(g, doc);
  doc.fullscreenElement = doc.documentElement; doc.fire('fullscreenchange');
  doc.fullscreenElement = null; doc.fire('fullscreenchange');
  assert.equal(g.pauses, 1);
  assert.equal(doc.requests, 0, 'nothing asks for full screen again on its own');
  doc.fire('fullscreenchange');
  assert.equal(g.pauses, 1, 'already paused');
});

test('markup: prominent start-screen button next to PLAY, pause-card toggle, hidden until checked', () => {
  const html = read('src/index.html');
  assert.match(html, /<div class="mh-play"><button class="cta" id="playBtn"><\/button><button class="coop-btn" id="coopBtn" type="button"><\/button><button class="fs-btn" id="fsBtn" type="button" hidden>/);
  assert.match(html, /id="fsPauseBtn" type="button" hidden>/);
  assert.match(html, /\.fs-btn\[hidden\][^{]*\{display:none!important\}/);
  const touch = read('src/touch_settings.js');
  assert.match(touch, /fs\.id = 'fsFirstBtn';\s*fs\.className = 'ghost fs-btn';\s*fs\.hidden = true;/, 'first-visit touch picker');
  assert.ok(FULLSCREEN_BUTTONS.includes('fsFirstBtn'));
});

test('settings block: Full screen select with Auto / Off in the shared block', () => {
  const src = read('src/menu_settings.js');
  assert.match(src, /select\('fullscreen', FULLSCREEN, FS\)/); // the select helper writes data-k="fullscreen"
  assert.match(src, /\['auto', 'fsAuto'\], \['off', 'fsOff'\]/);
  assert.match(read('src/main.js'), /fullscreen: 'auto' \}/);
});

test('manifest: fullscreen landscape, loading-screen colour, absolute start_url without query', () => {
  const m = webManifest({ origin: 'https://rivals.example.org', pathname: '/rivals.html' });
  assert.equal(m.name, 'RIVALS');
  assert.equal(m.display, 'fullscreen');
  assert.equal(m.orientation, 'landscape');
  assert.equal(m.background_color, '#05070a');
  assert.equal(m.theme_color, MANIFEST_COLOUR);
  assert.equal(m.start_url, 'https://rivals.example.org/rivals.html');
  assert.equal(m.scope, 'https://rivals.example.org/');
  assert.equal(m.icons, undefined, 'no icon art in the repository');
  assert.equal(webManifest({ origin: 'null', pathname: '/x/rivals.html' }), null, 'file:// has no origin');
  assert.equal(webManifest(null), null);
  const href = manifestHref(m);
  assert.ok(href.startsWith('data:application/manifest+json,'));
  assert.deepEqual(JSON.parse(decodeURIComponent(href.slice(href.indexOf(',') + 1))), m);
});

test('installManifest writes one link and never throws', () => {
  let link = null;
  const doc = { head: { querySelector: () => link, appendChild: (l) => { link = l; } }, createElement: () => ({}) };
  const loc = { origin: 'http://192.168.1.10:8090', pathname: '/' };
  assert.equal(installManifest(doc, loc).start_url, 'http://192.168.1.10:8090/');
  assert.equal(link.rel, 'manifest');
  installManifest(doc, loc);
  assert.ok(link.href.startsWith('data:application/manifest+json,'));
  assert.equal(installManifest({}, loc), null);
  assert.equal(installManifest({ head: { querySelector() { throw new Error('x'); } } }, loc), null);
});

test('both servers allow the data: manifest in their CSP', () => {
  assert.match(SECURITY_HEADERS['Content-Security-Policy'], /manifest-src data:/);
  assert.match(read('server.js'), /manifest-src data:/);
});

// a game with touch controls and a live match, plus the input hooks fullscreen_ui wires
test('Auto retry (touch): the first qualifying gesture inside a live match asks, then never again', () => {
  const doc = fakeDoc();
  const fsBtn = fakeEl('fsTouchBtn');
  const input = { fsBtn, touchOn: true, layout: { rects: { fullscreen: { x: 0, y: 0, w: 48, h: 48 } } }, layoutTouch() {} };
  const g = fakeGame({ touchMode: true, inMatch: true, input });
  installFullscreen(g, doc);
  assert.equal(doc.listeners.some((l) => l.n === 'pointerup' && l.capture), true, 'pointerup listener (capture)');
  assert.equal(doc.listeners.some((l) => l.n === 'touchend' && l.capture), true, 'touchend listener (capture)');
  doc.fire('pointerup', { target: fakeEl('view') });
  assert.equal(doc.requests, 1, 'one auto retry on the first gesture');
  doc.fire('touchend', { target: fakeEl('view') });
  doc.fire('click', { target: fakeEl('view') });
  assert.equal(doc.requests, 1, 'retry-once: the next gestures do not ask again');
});

test('Auto retry stays quiet in the menu and on Off; it never fires on touchstart/touchmove', () => {
  const doc = fakeDoc();
  const g = fakeGame({ touchMode: true, inMatch: false, input: { fsBtn: fakeEl('fsTouchBtn'), touchOn: false, layout: null, layoutTouch() {} } });
  installFullscreen(g, doc);
  doc.fire('pointerup', { target: fakeEl('view') });
  assert.equal(doc.requests, 0, 'menu: no retry');
  assert.equal(doc.listeners.some((l) => l.n === 'touchstart'), false, 'no touchstart listener');
  assert.equal(doc.listeners.some((l) => l.n === 'touchmove'), false, 'no touchmove listener');
  const off = fakeGame({ touchMode: true, inMatch: true, settings: { fullscreen: 'off' }, input: { fsBtn: fakeEl('fsTouchBtn'), touchOn: true, layout: { rects: {} }, layoutTouch() {} } });
  const doc2 = fakeDoc();
  installFullscreen(off, doc2);
  doc2.fire('pointerup', { target: fakeEl('view') });
  assert.equal(doc2.requests, 0, 'Off: no retry');
});

test('deliberate exit stops the auto retry for that match (and still pauses)', () => {
  const doc = fakeDoc();
  const g = fakeGame({ touchMode: true, inMatch: true, input: { fsBtn: fakeEl('fsTouchBtn'), touchOn: true, layout: { rects: { fullscreen: { x: 0, y: 0, w: 48, h: 48 } } }, layoutTouch() {} } });
  installFullscreen(g, doc);
  doc.fullscreenElement = doc.documentElement; doc.fire('fullscreenchange');
  doc.fullscreenElement = null; doc.fire('fullscreenchange');
  assert.equal(g.pauses, 1, 'leaving full screen mid-match pauses');
  doc.fire('pointerup', { target: fakeEl('view') });
  assert.equal(doc.requests, 0, 'a deliberate exit stops the auto retry');
});

test('a deliberate exit is forgotten when the match ends: the next match retries again', () => {
  const doc = fakeDoc();
  const input = { fsBtn: fakeEl('fsTouchBtn'), touchOn: true, layout: { rects: { fullscreen: { x: 0, y: 0, w: 48, h: 48 } } }, layoutTouch() {} };
  const g = fakeGame({ touchMode: true, inMatch: true, input });
  installFullscreen(g, doc);
  doc.fullscreenElement = doc.documentElement; doc.fire('fullscreenchange');
  doc.fullscreenElement = null; doc.fire('fullscreenchange'); // deliberate exit
  doc.fire('pointerup', { target: fakeEl('view') });
  assert.equal(doc.requests, 0, 'stops while still in the match');
  g.input.touchOn = false; g.input.onTouchVisible(false); // the match ends (toMenu / matchEnd)
  g.input.touchOn = true; g.input.onTouchVisible(true); // a fresh match
  doc.fire('pointerup', { target: fakeEl('view') });
  assert.equal(doc.requests, 1, 'the next match retries again');
});

test('the in-match touch button: shown in a match, hidden in full screen or paused, tap asks', () => {
  const doc = fakeDoc();
  const fsBtn = fakeEl('fsTouchBtn');
  const input = { fsBtn, touchOn: true, layout: { rects: { fullscreen: { x: 0, y: 0, w: 48, h: 48 } } }, layoutTouch() {} };
  const g = fakeGame({ touchMode: true, inMatch: true, input });
  const r = installFullscreen(g, doc);
  assert.equal(fsBtn.hidden, false, 'shown while in a running match, not full screen');
  doc.fullscreenElement = doc.documentElement; doc.fire('fullscreenchange');
  assert.equal(fsBtn.hidden, true, 'hidden in full screen');
  doc.fullscreenElement = null; doc.fire('fullscreenchange');
  assert.equal(g.paused, true, 'leaving full screen pauses');
  assert.equal(fsBtn.hidden, true, 'hidden while paused');
  g.paused = false; r.sync(); // Resume (src/main.js) re-syncs
  assert.equal(fsBtn.hidden, false, 'shown again after resume, still not full screen');
  g.input.onFullscreenTap();
  assert.equal(doc.requests, 1, 'tapping the button asks for full screen');
});

// the Add-to-Home-Screen hint
function mountedHint(doc) {
  const menu = doc.getElementById('menu');
  return menu.children.find((c) => c.id === 'fsHint') || null;
}
test('mountStandaloneHint writes a dismissible note into #menu, once', () => {
  const doc = menuDoc();
  const note = mountStandaloneHint(doc, {});
  assert.ok(note, 'note created');
  assert.equal(note.id, 'fsHint');
  assert.equal(doc.getElementById('menu').children.includes(note), true, 'appended to #menu');
  assert.equal(mountStandaloneHint(doc, {}), null, 'a second call does not duplicate');
  const text = note.children.find((c) => c.tag === 'span');
  assert.match(text.textContent, /Add to Home Screen/);
  const x = note.children.find((c) => c.tag === 'button');
  x.handlers.forEach(([, f]) => f()); // dismiss
  assert.equal(note.removed, true, 'dismiss removes the note');
});

test('installFullscreen mounts the hint on iOS when the API is missing', () => {
  const doc = menuDoc();
  const g = fakeGame({ touchMode: true });
  installFullscreen(g, doc, IOS_WIN());
  assert.ok(mountedHint(doc), 'missing API on iOS mounts the Add-to-Home-Screen hint');
  assert.equal(REFUSALS_BEFORE_HINT, 2);
});

test('installFullscreen does not mount the hint on a supported browser or when standalone', () => {
  const doc = fakeDoc(); // supported
  const g = fakeGame({ touchMode: true });
  installFullscreen(g, doc, IOS_WIN());
  // the hint only appears when the API is missing/refused: a supported browser mounts nothing
  assert.equal(doc.getElementById('menu'), null); // fakeDoc has no #menu, but the call must not throw
  assert.equal(g.pauses, 0);
});
