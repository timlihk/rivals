// Review rank 11: a desktop player whose pointer lock is refused after the asynchronous loading must not
// enter the first life of a match unable to aim and without a hint. The respawn picker already shows the
// click-to-capture hint (src/mode_tdm_life.js _tdmPickRelock); the first spawn of a team match
// (src/mode_tdm.js _tdmUi) and of a duel (src/main.js beginDuel / the first round) must show it too.
//
// The lock request is the real Input's (src/input.js lock), the hint the real showLockHint
// (src/lock_hint.js), and the team start the real TdmPart._tdmUi. Chrome's refusal is simulated the way
// Chrome reports it: the promise rejects and the document gets a 'pointerlockerror' event.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/input.js';
import { showLockHint } from '../src/lock_hint.js';
import { TdmPart } from '../src/mode_tdm.js';

// a stub window / document that records listeners, so the real Input can be driven without a browser
function harness() {
  const bag = { window: {}, document: {} };
  const target = (b) => ({ addEventListener: (t, f) => { (b[t] = b[t] || []).push(f); } });
  const win = target(bag.window), doc = target(bag.document);
  doc.pointerLockElement = null;
  doc.defaultView = win;
  globalThis.window = win;
  globalThis.document = doc;
  const fire = (where, type, e) => (bag[where][type] || []).forEach((f) => f(e));
  const ev = (extra) => Object.assign({ preventDefault() {}, stopPropagation() {} }, extra);
  // Chrome refuses: the request rejects (both the unadjustedMovement one and the plain retry)
  let requests = 0;
  const canvas = { requestPointerLock() { requests++; return Promise.reject(new Error('refused')); } };
  const input = new Input(canvas);
  const refused = () => fire('document', 'pointerlockerror', ev());
  return { input, canvas, doc, win, ev, fire, refused, requests: () => requests };
}

// the hint element of src/index.html: classList only
function hintEl() {
  const classes = new Set(['hidden']);
  return {
    classes,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
    appendChild() {},
  };
}

test('the Input reports a refused pointer lock through onLockRefused', async () => {
  const h = harness();
  let refused = 0;
  h.input.onLockRefused = () => { refused++; };
  h.input.lock();
  await Promise.resolve(); // the request and its retry settle
  assert.equal(refused, 0, 'nothing is reported before the browser answers');
  h.refused();             // the browser's pointerlockerror
  assert.equal(refused, 1, 'main.js shows the hint from this callback');
});

test('team: the first spawn shows the click-to-capture hint when the lock is refused', async () => {
  const h = harness();
  const hint = hintEl();
  const el = (id) => (id === 'resumehint' ? hint : { classList: { add() {}, remove() {} }, appendChild() {} });
  h.doc.getElementById = el;
  const g = Object.create(TdmPart.prototype);
  Object.assign(g, {
    hud: { show() {}, hideBanner() {}, banner() {}, setFoe() {}, settingsEl: {} },
    hudLobby: { hide() {} }, teamCtx: { screen: true },
    arsenal: { setLoadout() {}, reset() {}, root: { visible: false } },
    settings: { primary: 'ar' },
    roster: { local: { name: 'ME', team: 0 } },
    hudTeam: { reset() {}, show() {}, setMe() {} },
    audio: { say() {} },
    seek: { reset() {} },
    input: h.input, touchMode: false, noLock: false, paused: false, state: 'menu',
    _inMatch() { return this.state === 'countdown' || this.state === 'live' || this.state === 'roundEnd'; },
  });
  h.input.onLockRefused = () => showLockHint(g, h.doc); // src/main.js: input.onLockRefused
  g._tdmUi({ practice: false, kills: 15 });             // the team match asks for the pointer here
  assert.ok(h.requests() >= 1, 'the team start asked for pointer lock');
  g.state = 'live';                                     // what teamStart does right after _tdmUi
  await Promise.resolve();
  h.refused();
  assert.equal(hint.classList.contains('hidden'), false, 'the hint is on screen for the first life');
});

test('duel: the first round shows the click-to-capture hint when the lock is refused', async () => {
  const h = harness();
  const hint = hintEl();
  h.doc.getElementById = (id) => (id === 'resumehint' ? hint : null);
  const g = {
    input: h.input, noLock: false, paused: false, state: 'countdown',
    _inMatch() { return this.state === 'countdown' || this.state === 'live' || this.state === 'roundEnd'; },
  };
  h.input.onLockRefused = () => showLockHint(g, h.doc);
  h.input.lock();                                       // src/main.js beginDuel: nextRound() then lock()
  await Promise.resolve();
  h.refused();
  assert.equal(hint.classList.contains('hidden'), false, 'the hint is on screen for the first round');
});

test('no hint on a tablet, without a match, with ?nolock, or while paused', () => {
  const hint = hintEl();
  const doc = { getElementById: (id) => (id === 'resumehint' ? hint : null) };
  const g = (o) => ({ input: { touch: false, locked: false }, noLock: false, paused: false, state: 'live', _inMatch() { return this.state === 'live'; }, ...o });
  assert.equal(showLockHint(g({ input: { touch: true, locked: false } }), doc), false, 'a tablet never needs the mouse');
  assert.equal(showLockHint(g({ state: 'menu' }), doc), false, 'the menu is not a match');
  assert.equal(showLockHint(g({ noLock: true }), doc), false, '?nolock');
  assert.equal(showLockHint(g({ paused: true }), doc), false, 'the pause screen has its own resume button');
  assert.equal(showLockHint(g({ input: { touch: false, locked: true } }), doc), false, 'already locked');
  assert.equal(hint.classList.contains('hidden'), true, 'none of them showed it');
});
