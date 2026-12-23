// The real touch handlers of src/input.js driven finger by finger through a fake DOM (test/touch_dom_stub.mjs):
// several fingers at once, fingers that slide off a button, lost touches, backgrounding, death and the drone.
// Each case is a bug a tablet player can meet: a stuck trigger, a stuck stick or a lost look finger.
import test from 'node:test';
import assert from 'node:assert/strict';
import { touchPage } from './touch_dom_stub.mjs';

const VIEW = { x: 900, y: 300 };   // the right half of the view, clear of every button
const STICK = { x: 160, y: 600 };  // inside the stick zone

test('move, look and fire at the same time, then every finger lifts cleanly', () => {
  const p = touchPage();
  const i = p.input;
  p.down(1, STICK.x, STICK.y);
  p.move(1, STICK.x, STICK.y - 50);
  p.down(2, VIEW.x, VIEW.y);
  p.press('fire', 3);
  p.advance(16); p.move(2, VIEW.x + 40, VIEW.y);
  assert.ok(i.moveY > 0.5, 'the stick moves forward');
  assert.ok(i.mdx > 0, 'the look finger turns');
  assert.equal(i.btn[0], true, 'FIRE is held');
  p.up(3); p.up(2); p.up(1);
  assert.equal(i.btn[0], false);
  assert.equal(i.moveY, 0);
  assert.equal(i._look.size + i._tbtn.size, 0);
  assert.equal(i._joy, null);
});

test('a second finger landing on the view while FIRE is held looks, and does not release FIRE', () => {
  const p = touchPage();
  const i = p.input;
  p.press('fire', 1);
  p.down(2, VIEW.x, VIEW.y);
  p.advance(16); p.move(2, VIEW.x - 30, VIEW.y + 10);
  assert.equal(i.btn[0], true);
  assert.ok(i.mdx < 0);
  p.up(2);
  assert.equal(i.btn[0], true, 'the look finger lifting leaves the trigger alone');
  p.up(1);
  assert.equal(i.btn[0], false);
});

test('a finger that slides off FIRE and lifts elsewhere still lets go of the trigger', () => {
  const p = touchPage();
  const i = p.input;
  p.press('fire', 1);
  p.move(1, 500, 200);
  p.up(1);
  assert.equal(i.btn[0], false);
  assert.equal(p.doc.getElementById('touch') === null || !p.input.tb.fire.classList.contains('on'), true);
});

test('touchcancel (a system gesture) releases every finger', () => {
  const p = touchPage();
  const i = p.input;
  p.down(1, STICK.x, STICK.y); p.move(1, STICK.x + 40, STICK.y);
  p.press('fire', 2);
  p.press('nade', 3);
  p.cancel();
  assert.equal(i.btn[0], false);
  assert.equal(i.moveX, 0);
  assert.equal(i.vkeys.has('KeyG'), false);
  assert.equal(i._tbtn.size, 0);
});

test('hiding the controls (death) releases everything; a finger still down from before does nothing after respawn', () => {
  const p = touchPage();
  const i = p.input;
  p.press('fire', 1);
  p.down(2, STICK.x, STICK.y); p.move(2, STICK.x, STICK.y - 60);
  i.setTouchVisible(false);
  assert.equal(i.btn[0], false);
  assert.equal(i.moveY, 0);
  i.setTouchVisible(true);
  p.move(2, STICK.x, STICK.y - 70);
  assert.equal(i.moveY, 0, 'the old stick finger is not revived');
  p.up(1); p.up(2);
  assert.equal(i.btn[0], false);
  p.down(3, STICK.x, STICK.y); p.move(3, STICK.x, STICK.y - 60);
  assert.ok(i.moveY > 0.5, 'a new stick touch works');
});

test('drone: JUMP holds UP and CROUCH holds DOWN without the body jumping or crouching, and the labels come back', () => {
  const p = touchPage();
  const i = p.input;
  i.setFlyMode(true);
  assert.equal(i.tb.jump.textContent, 'UP');
  assert.equal(i.tb.crouch.textContent, 'DOWN');
  assert.equal(i.tb.reload.textContent, 'DIVE');
  p.press('jump', 1);
  assert.equal(i.flyUp, true);
  assert.equal(i.hit('Space'), false);
  p.up(1);
  assert.equal(i.flyUp, false);
  p.press('crouch', 2);
  assert.equal(i.flyDown, true);
  assert.equal(i.down('KeyC'), false);
  p.up(2);
  assert.equal(i.flyDown, false);
  i.setFlyMode(false);
  assert.equal(i.tb.jump.textContent, 'JUMP');
  assert.equal(i.tb.crouch.textContent, 'CROUCH');
  assert.equal(i.tb.reload.textContent, 'RELOAD');
  assert.equal(i.down('KeyC'), false, 'flying never left the body crouched');
});

test('drone recalled while UP is held: the body does not jump when that finger lifts', () => {
  const p = touchPage();
  const i = p.input;
  i.setFlyMode(true);
  p.press('jump', 1);
  i.setFlyMode(false);
  assert.equal(i.flyUp, false);
  i.endFrame();
  p.up(1);
  assert.equal(i.hit('Space'), false);
  assert.equal(i.tb.jump.classList.contains('on'), false);
});
