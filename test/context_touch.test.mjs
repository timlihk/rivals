// The context slot through the real touch handlers of src/input.js (fake DOM, test/touch_dom_stub.mjs): a tap on
// the slot fires the claim once and never starts a look drag, a hold confirms, lost touches cancel, the keyboard
// key fires in a match, SWAP stays inert while the drone flies and FRAG stays the drone grenade drop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { touchPage } from './touch_dom_stub.mjs';
import { CONTEXT } from '../src/config_context.js';
import { DRONE_BOOST_KEY } from '../src/config_drone_sortie.js';

function withClaim(spec = {}) {
  const p = touchPage();
  const fired = [];
  const h = p.input.context.claim({ id: 'test', label: 'ctxTest', priority: CONTEXT.priority.test, onFire: (e) => fired.push(e.via), ...spec });
  p.input.tb.context.classList.remove('hidden'); // what src/context_slot_ui.js does on the claim
  p.advance(CONTEXT.armMs + 1);
  return { p, h, fired };
}

test('the context slot is laid out, a tap fires once and is not a look drag', () => {
  const { p, fired } = withClaim();
  const r = p.rect('context');
  assert.ok(r && r.w >= 48, 'laid out with a finger-sized rectangle');
  assert.equal(parseFloat(p.input.tb.context.style.left), r.x);
  p.press('context', 1);
  p.advance(16); p.move(1, p.centre('context').x + 5, p.centre('context').y);
  assert.equal(p.input.mdx, 0, 'the finger on the slot does not turn the view');
  p.up(1);
  assert.deepEqual(fired, ['touch']);
  assert.equal(p.input._tbtn.size, 0);
});

test('a hidden slot is not a button: the touch there looks', () => {
  const p = touchPage();
  p.press('context', 1);
  assert.equal(p.input._tbtn.size, 0);
  assert.equal(p.input._look.size, 1);
  p.up(1);
});

test('hold-to-confirm through touch: fires while held after the hold time; a lost touch cancels', () => {
  const { p, fired } = withClaim({ hold: 400 });
  p.press('context', 1);
  p.advance(200); p.input.endFrame();
  assert.equal(fired.length, 0);
  p.advance(250); p.input.endFrame();
  assert.deepEqual(fired, ['touch']);
  p.up(1);
  p.press('context', 2);
  p.advance(100);
  p.cancel();
  p.advance(500); p.input.endFrame();
  assert.equal(fired.length, 1, 'touchcancel released the hold without firing');
  p.press('context', 3);
  p.advance(100);
  p.docEvent('visibilitychange');
  p.input.releaseAll();
  p.advance(500); p.input.endFrame();
  assert.equal(fired.length, 1, 'backgrounding released the hold without firing');
});

test('the keyboard key fires the claim during a match', () => {
  const { p, fired } = withClaim();
  p.input.pressed.add(CONTEXT.key); p.input.keys.add(CONTEXT.key);
  p.input.endFrame();
  assert.deepEqual(fired, ['key']);
});

test('SWAP is inert while the drone flies and a tap on it is not a look; FRAG still drops the grenade', () => {
  const p = touchPage();
  const i = p.input;
  i.setFlyMode(true);
  p.press('swap', 1);
  assert.equal(i._look.size, 0, 'the tap stays on the dimmed button');
  p.up(1);
  i.endFrame();
  assert.equal(i.pressed.has('swap'), false);
  p.press('nade', 2);
  assert.equal(i.vkeys.has('KeyG'), true, 'FRAG (BOMB) holds G in flight, as released');
  p.up(2);
  i.setFlyMode(false);
  p.press('nade', 3);
  assert.equal(i.vkeys.has('KeyG'), true, 'FRAG works again after the flight');
  p.up(3);
});

test('a sortie: SWAP is the drone\'s BOOST in flight, never a recall, and SWAP again after it', () => {
  const p = touchPage(), i = p.input;
  i.setFlyMode(true, true);
  p.press('swap', 1);
  assert.equal(i.pressed.has(DRONE_BOOST_KEY), true);
  assert.equal(i.pressed.has('swap'), false, 'swap would recall the drone');
  p.up(1); i.endFrame();
  i.setFlyMode(false);
  p.press('swap', 2);
  assert.equal(i.pressed.has(DRONE_BOOST_KEY), false);
  p.up(2);
});

test('the keyboard hint shows the key the player bound to the context action', async () => {
  const { boundKeyLabel } = await import('../src/context_slot_ui.js');
  const { DEFAULT_BINDINGS } = await import('../src/config_keybind.js');
  assert.equal(boundKeyLabel(DEFAULT_BINDINGS, CONTEXT.key), 'L');
  assert.equal(boundKeyLabel({ ...DEFAULT_BINDINGS, contextAction: 'KeyN' }, CONTEXT.key), 'N');
  assert.equal(boundKeyLabel(DEFAULT_BINDINGS, 'KeyT'), 'T', 'a claim on a feature action shows that action\'s key');
});
