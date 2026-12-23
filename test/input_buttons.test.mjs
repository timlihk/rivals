// Keyboard / mouse state, the fire lock and the touch action API of src/input.js, driven through the DOM
// event handlers with a stub window / document (no browser needed). Guards the two things the touch work
// added to the shared mouse / keyboard path: the btn / btnPressed lock and the optional-action events.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Input } from '../src/input.js';
import { TOUCH } from '../src/config_touch.js';

function harness() {
  const bag = { window: {}, document: {} };
  const target = (b) => ({ addEventListener: (t, f) => { (b[t] = b[t] || []).push(f); } });
  const win = target(bag.window), doc = target(bag.document);
  doc.pointerLockElement = null;
  doc.defaultView = win;
  globalThis.window = win;
  globalThis.document = doc;
  const fire = (where, type, e) => (bag[where][type] || []).forEach((f) => f(e));
  const canvas = { requestPointerLock() {}, };
  const input = new Input(canvas);
  const ev = (extra) => Object.assign({ preventDefault() {}, stopPropagation() {} }, extra);
  return {
    input, canvas, doc,
    keyDown: (code, repeat) => fire('window', 'keydown', ev({ code, repeat: !!repeat })),
    keyUp: (code) => fire('window', 'keyup', ev({ code })),
    blur: () => fire('window', 'blur', ev()),
    mouseDown: (button, target) => fire('document', 'mousedown', ev({ button, target: target === undefined ? canvas : target })),
    mouseUp: (button) => fire('document', 'mouseup', ev({ button })),
    mouseMove: (x, y) => fire('document', 'mousemove', ev({ movementX: x, movementY: y })),
    wheel: (d) => fire('document', 'wheel', ev({ deltaY: d })),
    lock: (on) => { doc.pointerLockElement = on ? canvas : null; fire('document', 'pointerlockchange', ev()); },
  };
}

test('mouse: fire and aim follow the buttons while the pointer is locked', () => {
  const h = harness();
  h.lock(true);
  assert.equal(h.input.locked, true);
  h.mouseDown(0);
  assert.equal(h.input.btn[0], true);
  assert.equal(h.input.btnPressed[0], true);
  h.mouseDown(2);
  assert.equal(h.input.btn[2], true);
  assert.equal(h.input.btnPressed[2], true);
  h.mouseUp(0);
  assert.equal(h.input.btn[0], false);
  assert.equal(h.input.btn[2], true, 'the other button is untouched');
  h.input.endFrame();
  assert.equal(h.input.btnPressed[0], false);
  assert.equal(h.input.btnPressed[2], false);
  assert.equal(h.input.btn[2], true, 'endFrame only clears the presses');
});

test('mouse: nothing is recorded without pointer lock, and a click on the canvas only asks to spectate', () => {
  const h = harness();
  h.mouseDown(0, {});
  assert.equal(h.input.btn[0], false);
  assert.equal(h.input.spectateNext, false);
  h.mouseDown(0, h.canvas);
  assert.equal(h.input.btn[0], false, 'no pointer lock: no fire');
  assert.equal(h.input.spectateNext, true);
  h.mouseMove(40, 10);
  assert.equal(h.input.mdx, 0, 'no pointer lock: no look');
  h.lock(true);
  h.mouseMove(40, -10);
  assert.equal(h.input.mdx, 40);
  assert.equal(h.input.mdy, -10);
  h.input.endFrame();
  assert.equal(h.input.mdx, 0);
  h.wheel(-1);
  assert.equal(h.input.wheel, -1);
  h.input.endFrame();
  assert.equal(h.input.wheel, 0);
});

test('keyboard: keys and presses, auto-repeat ignored, cleared at the end of the frame', () => {
  const h = harness();
  h.keyDown('KeyW');
  h.keyDown('KeyR');
  assert.equal(h.input.down('KeyW'), true);
  assert.equal(h.input.hit('KeyR'), true);
  h.keyDown('KeyR', true);
  assert.equal(h.input.hit('KeyR'), true, 'a repeat is not a second press');
  h.input.endFrame();
  assert.equal(h.input.hit('KeyR'), false);
  assert.equal(h.input.down('KeyW'), true, 'a held key stays down');
  h.keyUp('KeyW');
  assert.equal(h.input.down('KeyW'), false);
  assert.equal(h.input.down('KeyQ'), false);
});

test('the fire lock only hides fire and aim while the hands are busy, and loses nothing', () => {
  const h = harness();
  h.lock(true);
  const before = h.input.btn; // a reference taken before the lock must respect it too
  h.mouseDown(0);
  h.mouseDown(2);
  h.input.setFireLock(true);
  assert.equal(h.input.btn[0], false, 'fire reads as released');
  assert.equal(h.input.btn[2], false, 'aim reads as released');
  assert.equal(h.input.btnPressed[0], false);
  assert.equal(before[0], false, 'a reference taken earlier reads through the lock as well');
  assert.equal(h.input.btn.length, 3);
  assert.ok(Array.isArray(h.input.btn));
  h.mouseUp(0);
  assert.equal(h.input.btn[0], false);
  h.input.setFireLock(false);
  assert.equal(h.input.btn[0], false, 'the release during the lock was kept');
  assert.equal(h.input.btn[2], true, 'a button held through the lock is still held');
  assert.equal(before[2], true);
  // the middle button and the keys are never touched by the lock
  h.mouseDown(1);
  h.input.setFireLock(true);
  assert.equal(h.input.btn[1], true);
  h.keyDown('KeyW');
  assert.equal(h.input.down('KeyW'), true);
});

test('a press made during the lock fires when the hands are free again', () => {
  const h = harness();
  h.lock(true);
  h.input.setFireLock(true);
  h.mouseDown(0);
  assert.equal(h.input.btnPressed[0], false);
  h.input.setFireLock(false);
  assert.equal(h.input.btn[0], true);
  assert.equal(h.input.btnPressed[0], true);
  h.input.endFrame();
  assert.equal(h.input.btnPressed[0], false);
});

test('losing the pointer lock or the window releases everything', () => {
  const h = harness();
  h.lock(true);
  h.mouseDown(0);
  h.keyDown('KeyW');
  h.lock(false);
  assert.equal(h.input.btn[0], false);
  assert.equal(h.input.keys.size, 0);
  h.lock(true);
  h.mouseDown(2);
  h.keyDown('ShiftLeft');
  h.blur();
  assert.equal(h.input.btn[2], false);
  assert.equal(h.input.down('ShiftLeft'), false);
  assert.equal(h.input.moveX, 0);
  assert.equal(h.input.moveY, 0);
});

test('touch: the core buttons drive the same state the keyboard does', () => {
  const h = harness();
  const i = h.input;
  const seen = [];
  i.onAction = (name, phase) => seen.push(name + ':' + phase);
  i._act('fire', true);
  assert.equal(i.btn[0], true);
  assert.equal(i.btnPressed[0], true);
  i._act('fire', false);
  assert.equal(i.btn[0], false);
  i._act('ads', true);
  assert.equal(i.adsOn, true);
  assert.equal(i.btn[2], true);
  i._act('ads', true);
  assert.equal(i.adsOn, false);
  assert.equal(i.btn[2], false);
  i._act('jump', true);
  assert.equal(i.hit('Space'), true);
  i._act('reload', true);
  assert.equal(i.hit('KeyR'), true);
  i._act('nade', true);
  assert.equal(i.hit('KeyG'), true);
  i._act('swap', true);
  assert.equal(i.hit('swap'), true, 'SWAP presses the key weapons.js reads');
  i._act('crouch', true);
  assert.equal(i.down('KeyC'), true);
  i._act('crouch', true);
  assert.equal(i.down('KeyC'), false, 'crouch toggles');
  let paused = 0;
  i.onPause = () => { paused++; };
  i._act('pause', true);
  assert.equal(paused, 1);
  i._act('score', true);
  assert.equal(i.scoreHeld, true, 'the SCORE button toggles the scoreboard');
  i._act('score', true);
  assert.equal(i.scoreHeld, false);
  // every button reports down and up; a tap that is only pressed (as a tap does) reports the press alone
  assert.deepEqual(seen, ['fire:down', 'fire:up', 'ads:down', 'ads:down', 'jump:down', 'reload:down', 'nade:down', 'swap:down', 'crouch:down', 'crouch:down', 'pause:down', 'score:down', 'score:down']);
});

test('touch: the optional actions report through onAction and hold their key', () => {
  const h = harness();
  const i = h.input;
  const seen = [];
  i.onAction = (name, phase) => seen.push(name + ':' + phase);
  i._act('leanL', true);
  assert.equal(i.down('KeyQ'), true, 'the lean button holds the key the game already reads');
  assert.equal(i.touchHeld.leanL, true);
  i._act('leanR', true);
  assert.equal(i.down('KeyE'), true);
  i._act('breath', true);
  assert.equal(i.down('ShiftLeft'), true);
  i._act('leanL', false);
  assert.equal(i.down('KeyQ'), false);
  assert.equal(i.touchHeld.leanL, false);
  i._act('zoomIn', true);
  assert.equal(i.hit('zoomIn'), true, 'a tap action also presses its key: aim_controls.zoomDirection reads it');
  i._act('zoomIn', false);
  i._act('optic', true);
  i._act('optic', false);
  assert.deepEqual(seen, ['leanL:down', 'leanR:down', 'breath:down', 'leanL:up', 'zoomIn:tap', 'zoomIn:up', 'optic:tap', 'optic:up']);
  // letting go of everything (a pause, a lost window) releases the held actions and reports them
  seen.length = 0;
  i._act('leanR', false);
  i.releaseAll();
  assert.equal(i.down('KeyE'), false);
  assert.equal(i.down('ShiftLeft'), false);
  assert.deepEqual(seen, ['leanR:up', 'breath:up']);
});

test('touch: the optional buttons exist only when switched on, and zoom / breath only while aiming', () => {
  const h = harness();
  const i = h.input;
  // every optional action is behind a config flag: the button exists only while its flag (or
  // setActionEnabled) is on, so a feature can be switched on when it lands
  for (const name of Object.keys(TOUCH.actions)) {
    const def = TOUCH.actions[name];
    assert.equal(typeof def.enabled, 'boolean', name + ' needs an enabled flag');
    if (!def.label) { assert.equal(def.kind, 'hint', name + ' is a hook, not a button'); continue; }
    assert.equal(i._visible(name), false, name + ' is off until it is switched on');
    i.setActionEnabled(name, true);
    assert.equal(i._visible(name), !['zoomIn', 'zoomOut', 'breath'].includes(name), name + ' once switched on');
    i.setActionEnabled(name, false);
    assert.equal(i._visible(name), false);
  }
  i.setActionEnabled('zoomIn', true);
  i.setActionEnabled('zoomOut', true);
  i.setActionEnabled('breath', true);
  i.setActionEnabled('leanL', true);
  assert.equal(i.features.zoomIn, true);
  assert.equal(i.features.leanL, true);
  assert.equal(i.features.optic, false);
  assert.equal(i._visible('leanL'), true, 'lean is always there once switched on');
  assert.equal(i._visible('zoomIn'), false, 'zoom needs a variable scope');
  i.setAimContext({ variableZoom: true, scoped: true });
  assert.equal(i._visible('zoomIn'), false, 'zoom needs aiming as well');
  i._act('ads', true);
  assert.equal(i.adsOn, true);
  assert.equal(i._visible('zoomIn'), true);
  assert.equal(i._visible('zoomOut'), true);
  assert.equal(i._visible('breath'), true);
  i.setAimContext({ variableZoom: false, scoped: true });
  assert.equal(i._visible('zoomIn'), false);
  assert.equal(i._visible('breath'), true);
  i._act('ads', true);
  assert.equal(i._visible('breath'), false, 'not aiming: no hold breath');
  // switching an action off while it is held lets go of it
  i._act('leanL', true);
  i.setActionEnabled('leanL', false);
  assert.equal(i.down('KeyQ'), false);
  assert.equal(i.touchHeld.leanL, false);
});

test('touch: the vault hint only lights the JUMP button', () => {
  const h = harness();
  const i = h.input;
  const calls = [];
  i.tb = { jump: { classList: { toggle: (c, on) => calls.push([c, on]) } } };
  i.setVaultHint(true);
  i.setVaultHint(false);
  assert.deepEqual(calls, [['hint', true], ['hint', false]]);
  i._act('jump', true);
  assert.equal(i.hit('Space'), true, 'the tap still presses Space: the vault detector decides');
});

test('touch: the stick drives the movement keys and the look scale follows the zoom and the setting', () => {
  const h = harness();
  const i = h.input;
  i.touch = true;
  i.moveY = 0.8;
  assert.equal(i.down('KeyW'), true);
  assert.equal(i.down('ShiftLeft'), false);
  i.moveY = 0.96;
  assert.equal(i.down('ShiftLeft'), true, 'a full push forward sprints');
  i.moveX = -0.5;
  assert.equal(i.down('KeyA'), true);
  i.moveX = 0; i.moveY = 0;
  assert.equal(i.down('KeyW'), false);
  assert.equal(i._lookMul(), 1, 'no context: 1');
  i.lookContext = () => ({ sens: 1 });
  assert.equal(i._lookMul(), 1);
  i.lookContext = () => ({ sens: 2 });
  assert.equal(i._lookMul(), 2, 'the touch sensitivity setting scales the look');
  i.lookContext = () => ({ sens: 0.5 });
  assert.equal(i._lookMul(), 0.5);
  i.lookContext = () => ({ sens: NaN });
  assert.equal(i._lookMul(), 1, 'a broken setting falls back to 1');
  // the zoom-dependent scale is applied once, in player.js, to every look input: the touch side adds none
  i.lookContext = () => ({ fov: 12, baseFov: 80, sens: 1 });
  assert.equal(i._lookMul(), 1);
});

test('input.js does not depend on the vault module', () => {
  const src = fs.readFileSync(new URL('../src/input.js', import.meta.url), 'utf8');
  const imports = src.split('\n').filter((l) => /^\s*import\s/.test(l));
  assert.ok(imports.length > 0);
  for (const line of imports) {
    assert.equal(/player_vault|player_lean|move_vault|move_lean/.test(line), false, 'input.js must not import the vault / lean modules: ' + line);
  }
  // the lock is a plain flag the game sets; nothing in input.js reads the vault state
  const h = harness();
  assert.equal(typeof h.input.setFireLock, 'function');
  h.input.setFireLock(true);
  assert.equal(h.input._fireLock, true);
  h.input.setFireLock(false);
  assert.equal(h.input._fireLock, false);
});
