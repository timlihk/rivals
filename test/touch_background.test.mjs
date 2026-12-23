// A tablet sent to the background with fingers on the glass (src/input.js): iPadOS need not deliver touchend,
// touchcancel or blur for them, so the page hiding must let go of every held control itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import { touchPage } from './touch_dom_stub.mjs';

const VIEW = { x: 900, y: 300 };
const STICK = { x: 160, y: 600 };

test('backgrounding the app with fingers down releases them even when no touchend or blur arrives', () => {
  const p = touchPage();
  const i = p.input;
  p.down(1, STICK.x, STICK.y); p.move(1, STICK.x, STICK.y - 60);
  p.press('fire', 2);
  p.down(3, VIEW.x, VIEW.y);
  p.doc.hidden = true;
  p.docEvent('visibilitychange');
  assert.equal(i.btn[0], false, 'the trigger is not held while the app is away');
  assert.equal(i.moveY, 0, 'the stick is at rest');
  assert.equal(i._tbtn.size + i._look.size, 0);
  assert.equal(i._joy, null);
  assert.equal(i.tb.fire.classList.contains('on'), false);
  p.doc.hidden = false;
  p.docEvent('visibilitychange');
  // the fingers of before are gone: their late events do nothing, and a new touch works at once
  p.up(2); p.up(1); p.up(3);
  p.press('fire', 4);
  assert.equal(i.btn[0], true);
  p.up(4);
  assert.equal(i.btn[0], false);
});

test('pagehide also releases held touches', () => {
  const p = touchPage();
  const i = p.input;
  p.press('fire', 1);
  p.winEvent('pagehide');
  assert.equal(i.btn[0], false);
});
