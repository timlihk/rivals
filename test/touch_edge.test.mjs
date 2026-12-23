// Palms and gripping fingers at the side edges of a tablet (src/input.js, TOUCH.edgeGuard): a touch that starts
// in the thin band along the left or right edge is ignored, so it cannot take the stick before the thumb lands
// or turn the view. A button reaching into the band still works: buttons are hit-tested first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { touchPage } from './touch_dom_stub.mjs';
import { TOUCH } from '../src/config_touch.js';

test('a palm resting on the left edge does not take the stick from the thumb', () => {
  const p = touchPage();
  const i = p.input;
  p.down(1, 3, 400);
  p.down(2, 200, 600);
  p.move(2, 200, 540);
  assert.ok(i.moveY > 0.5, 'the thumb drives the stick');
  p.up(1); p.up(2);
  assert.equal(i.moveY, 0);
});

test('a palm on the right edge neither looks nor fires', () => {
  const p = touchPage();
  const i = p.input;
  p.down(1, p.win.innerWidth - 2, 300);
  p.move(1, p.win.innerWidth - 40, 320);
  assert.equal(i.mdx, 0);
  assert.equal(i._look.size, 0);
  p.up(1);
});

test('a button reaching into the band still presses there', () => {
  const p = touchPage({ prefs: { mirror: false } });
  const i = p.input;
  const r = p.rect('fire');
  assert.ok(r.x + r.w > p.win.innerWidth - TOUCH.edgeGuard, 'FIRE reaches into the right band');
  p.down(1, r.x + r.w - 2, r.y + r.h / 2);
  assert.equal(i.btn[0], true);
  p.up(1);
  assert.equal(i.btn[0], false);
});

test('a thumb just inside the band still starts the stick', () => {
  const p = touchPage();
  p.down(1, TOUCH.edgeGuard + 2, 600);
  p.move(1, TOUCH.edgeGuard + 2, 540);
  assert.ok(p.input.moveY > 0.5);
});
