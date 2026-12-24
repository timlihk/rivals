// The end card's buttons take no click for a moment after it appears (src/end_guard.js): a shot still being
// fired when the match ends must not press Play again or Main menu.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { holdEndButtons, dropFocusIn } from '../src/end_guard.js';
import { MATCHEND } from '../src/config_matchend.js';

function fakeEl() {
  const set = new Set();
  return { classList: { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) } };
}
function fakeTimers() {
  const list = [];
  return { list, setTimer: (fn, ms) => { const t = { fn, ms, live: true }; list.push(t); return t; }, clearTimer: (t) => { if (t) t.live = false; },
    run() { for (const t of list.splice(0)) if (t.live) t.fn(); } };
}

test('a card that comes up holds its buttons for the guard time, then lets go', () => {
  const el = fakeEl(), tm = fakeTimers();
  assert.equal(holdEndButtons(el, true, tm), true);
  assert.equal(el.classList.contains('end-hold'), true);
  assert.equal(tm.list.length, 1);
  assert.equal(tm.list[0].ms, MATCHEND.clickGuardMs);
  tm.run();
  assert.equal(el.classList.contains('end-hold'), false);
});

test('a refresh of a card that is already up does not lock it again', () => {
  const el = fakeEl(), tm = fakeTimers();
  assert.equal(holdEndButtons(el, false, tm), false);
  assert.equal(el.classList.contains('end-hold'), false);
  assert.equal(tm.list.length, 0);
});

test('shown again before the first hold ran out: one timer, the full time again', () => {
  const el = fakeEl(), tm = fakeTimers();
  holdEndButtons(el, true, tm); holdEndButtons(el, true, tm);
  assert.equal(tm.list.filter((t) => t.live).length, 1);
  tm.run();
  assert.equal(el.classList.contains('end-hold'), false);
});

test('no element: nothing happens', () => {
  assert.equal(holdEndButtons(null, true), false);
});

test('the guard is long enough to outlast a burst and shorter than the focus delay', () => {
  assert.ok(MATCHEND.clickGuardMs >= 600 && MATCHEND.clickGuardMs < MATCHEND.focusDelayMs);
});

test('both end cards call the guard and the page has its style', () => {
  const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
  assert.match(read('hud.js'), /id === 'end' && v\) holdEndButtons\(/);
  assert.match(read('hud_end_team.js'), /holdEndButtons\(this\.el, !!o\.show && this\.el\.classList\.contains\('hidden'\)\)/);
  assert.match(read('index.html'), /\.end-hold button \{ pointer-events: none; \}/);
});

test('pausing hides the click-to-capture hint that Esc brought up', () => {
  const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const body = main.slice(main.indexOf('\n  pause() {'), main.indexOf('\n  resume() {'));
  assert.match(body, /resumehint'\)\.classList\.add\('hidden'\)/);
});

test('the pause card takes the focus off the button pressed on the last pause, and off nothing outside it', () => {
  let blurred = 0;
  const inside = { blur() { blurred++; } }, outside = { blur() { blurred += 10; } }, body = {};
  const card = { contains: (e) => e === inside };
  assert.equal(dropFocusIn(card, { activeElement: inside, body }), true);
  assert.equal(blurred, 1);
  assert.equal(dropFocusIn(card, { activeElement: outside, body }), false);
  assert.equal(dropFocusIn(card, { activeElement: body, body }), false);
  assert.equal(dropFocusIn(card, { activeElement: null, body }), false);
  assert.equal(dropFocusIn(null, { activeElement: inside, body }), false);
  assert.equal(blurred, 1);
  const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main.slice(main.indexOf('\n  pause() {'), main.indexOf('\n  resume() {')), /dropFocusIn\(\$\('pause'\)\)/);
});
