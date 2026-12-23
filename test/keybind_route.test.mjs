// Rebound keys through the real src/input.js (src/keybind_route.js + src/input_keys.js), and stored bindings
// that are malformed, unknown or conflicting.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/input.js';
import { DEFAULT_BINDINGS, KEYBIND_ACTIONS, KEYBIND_CONFIG } from '../src/config_keybind.js';
import { rebindAction, loadKeybinds, findConflicts, isValidToken } from '../src/keybind_table.js';
import { buildRoutes, routeToken } from '../src/keybind_route.js';

function harness(binds) {
  const bag = { window: {}, document: {} };
  const target = (b) => ({ addEventListener: (t, f) => { (b[t] = b[t] || []).push(f); }, removeEventListener() {} });
  const win = target(bag.window), doc = target(bag.document);
  doc.pointerLockElement = null; doc.exitPointerLock = () => {};
  globalThis.window = win; globalThis.document = doc;
  const canvas = { tagName: 'CANVAS', requestPointerLock() {} };
  const input = new Input(canvas);
  input._now = () => 0; input._storage = null;
  input.setBindings(binds);
  const fire = (where, type, e) => (bag[where][type] || []).forEach((f) => f(e));
  const ev = (extra) => ({ prevented: false, preventDefault() { this.prevented = true; }, target: canvas, ...extra });
  const h = {
    input,
    kd: (code) => { const e = ev({ code, repeat: false }); fire('window', 'keydown', e); return e; },
    ku: (code) => fire('window', 'keyup', ev({ code })),
    md: (button) => { const e = ev({ button }); fire('document', 'mousedown', e); return e; },
    mu: (button) => { const e = ev({ button }); fire('document', 'mouseup', e); return e; },
    aux: (button) => { const e = ev({ button }); fire('document', 'auxclick', e); return e; },
    lock: (on) => { doc.pointerLockElement = on ? canvas : null; fire('document', 'pointerlockchange', ev({})); },
  };
  h.lock(true);
  return h;
}

const bind = (pairs) => pairs.reduce((b, [id, tok]) => {
  const r = rebindAction(b, id, tok);
  assert.equal(r.ok, true, `${id} -> ${tok}: ${r.reason}`);
  return r.bindings;
}, DEFAULT_BINDINGS);

test('with the shipped bindings every token routes to itself, on foot and in the drone', () => {
  const routes = buildRoutes(DEFAULT_BINDINGS);
  const tokens = [...KEYBIND_ACTIONS.map((a) => a.def), 'ArrowUp', 'ShiftRight', 'BracketLeft', 'KeyQ', 'KeyZ', 'Mouse1', 'Mouse3', 'Mouse4'];
  for (const tok of tokens) {
    assert.deepEqual(routeToken(routes, tok, false), [tok], tok + ' on foot');
    assert.deepEqual(routeToken(routes, tok, true), [tok], tok + ' in the drone');
  }
});

test('a rebound key drives the action and its old key goes quiet; arrow keys stay until claimed', () => {
  const h = harness(bind([['moveForward', 'KeyI'], ['reload', 'ArrowDown']]));
  h.kd('KeyW');
  assert.equal(h.input.down('KeyW'), false, 'W no longer moves forward');
  h.ku('KeyW');
  h.kd('KeyI');
  assert.equal(h.input.down('KeyW'), true);
  h.ku('KeyI');
  assert.equal(h.input.down('KeyW'), false);
  h.kd('ArrowUp');
  assert.equal(h.input.down('ArrowUp'), true, 'an unclaimed arrow still moves');
  h.ku('ArrowUp');
  h.kd('ArrowDown');
  assert.equal(h.input.hit('KeyR'), true, 'a claimed arrow reloads');
  assert.equal(h.input.down('ArrowDown'), false, 'and no longer walks back');
});

test('keyboard actions on mouse buttons 4 and 5, fire and aim on keys, and no page navigation', () => {
  const h = harness(bind([['reload', 'Mouse3'], ['grenade', 'Mouse4'], ['fire', 'KeyV'], ['aim', 'KeyZ'], ['jump', 'Mouse1']]));
  h.md(3);
  assert.equal(h.input.hit('KeyR'), true);
  assert.equal(h.mu(3).prevented, true, 'back button does not navigate away');
  assert.equal(h.aux(3).prevented, true);
  h.md(4);
  assert.equal(h.input.down('KeyG'), true);
  h.mu(4);
  assert.equal(h.input.down('KeyG'), false);
  h.kd('KeyV');
  assert.equal(h.input.btn[0], true);
  assert.equal(h.input.btnPressed[0], true);
  h.ku('KeyV');
  assert.equal(h.input.btn[0], false);
  h.md(0);
  assert.equal(h.input.btn[0], false, 'left button freed from fire');
  h.mu(0);
  h.kd('KeyZ');
  assert.equal(h.input.btn[2], true);
  h.ku('KeyZ');
  assert.equal(h.input.btn[2], false);
  h.md(1);
  assert.equal(h.input.hit('Space'), true, 'middle button jumps');
  assert.equal(h.input.btn[1], false);
});

test('mouse-bound keys act only while the mouse is captured', () => {
  const h = harness(bind([['jump', 'Mouse3']]));
  h.lock(false);
  h.md(3);
  assert.equal(h.input.hit('Space'), false, 'a click on the menu with the side button does not jump');
});

test('toggle aim works from a rebound aim key', () => {
  const h = harness(bind([['aim', 'KeyZ']]));
  h.input.setAimToggle(true);
  h.kd('KeyZ'); h.ku('KeyZ');
  assert.equal(h.input.btn[2], true);
  h.kd('KeyZ'); h.ku('KeyZ');
  assert.equal(h.input.btn[2], false);
});

test('drone: rebound drone keys drive the drone; on-foot keys moved elsewhere never climb, dive or recall', () => {
  const h = harness(bind([['jump', 'KeyV'], ['leanLeft', 'KeyZ'], ['leanRight', 'KeyT'], ['droneClimb', 'KeyU'], ['reload', 'KeyY']]));
  h.input.setFlyMode(true);
  h.kd('KeyU');
  assert.equal(h.input.keys.has('Space'), true, 'U climbs (the drone reads Space)');
  h.ku('KeyU');
  h.kd('Space');
  assert.equal(h.input.keys.has('Space'), false, 'Space was moved to U: no climb');
  h.ku('Space');
  h.kd('KeyV');
  assert.equal(h.input.keys.has('Space'), false, 'the jump key does not climb');
  h.ku('KeyV');
  h.kd('KeyZ');
  assert.equal(h.input.hit('KeyQ'), false, 'the lean-left key does not recall');
  h.ku('KeyZ');
  h.kd('KeyQ');
  assert.equal(h.input.hit('KeyQ'), true, 'Q still recalls in the drone');
  h.ku('KeyQ');
  h.kd('KeyT');
  assert.equal(h.input.hit('KeyE'), false, 'the lean-right key does not dive');
  h.ku('KeyT');
  h.kd('KeyE');
  assert.equal(h.input.hit('KeyE'), true, 'E still dives');
  h.input.endFrame();
  h.kd('KeyR');
  assert.equal(h.input.hit('KeyR'), false, 'the old reload key stays quiet in the drone too');
  h.input.setFlyMode(false);
  h.kd('KeyV');
  assert.equal(h.input.hit('Space'), true, 'back on foot V jumps');
});

test('a key held across the drone launch is released correctly', () => {
  const h = harness(bind([['jump', 'KeyV']]));
  h.kd('KeyV');
  h.input.setFlyMode(true);
  h.kd('Space'); // the drone climb key, still Space
  h.ku('KeyV');
  assert.equal(h.input.keys.has('Space'), true, 'Space (climb) is still held');
  h.ku('Space');
  assert.equal(h.input.keys.has('Space'), false);
});

test('one key for a dead-screen action and an on-foot action presses both', () => {
  const h = harness(bind([['deploy', 'KeyR']]));
  h.kd('KeyR');
  assert.equal(h.input.hit('KeyR'), true);
  assert.equal(h.input.hit('Enter'), true, 'the team respawn reads Enter (src/mode_tdm_life.js)');
  h.input.endFrame();
  h.kd('Enter');
  assert.equal(h.input.hit('Enter'), false, 'old deploy key quiet');
});

test('the scoreboard key never moves the browser focus, bound or not', () => {
  const h = harness(bind([['scoreboard', 'KeyZ']]));
  h.input.matchActive = true;
  h.lock(false);
  assert.equal(h.kd('KeyZ').prevented, true);
  assert.equal(h.input.scoreHeld, true);
  h.ku('KeyZ');
  assert.equal(h.kd('Tab').prevented, true);
  assert.equal(h.input.scoreHeld, false);
});

test('changing bindings releases everything held', () => {
  const h = harness(DEFAULT_BINDINGS);
  h.kd('KeyW'); h.md(0);
  h.input.setBindings(bind([['moveForward', 'KeyI']]));
  assert.equal(h.input.down('KeyW'), false);
  assert.equal(h.input.btn[0], false);
});

test('stored bindings: malformed, unknown, reserved or conflicting entries never leave an action unbound', () => {
  const store = (v) => ({ getItem: () => v });
  const cases = [
    null, '', '{', '[]', 'null', '42', JSON.stringify({ v: 2, binds: { jump: 'KeyV' } }),
    JSON.stringify({ v: 1, binds: [] }), JSON.stringify({ v: 1, binds: 'x' }),
    JSON.stringify({ v: 1, binds: { jump: 'Escape', fire: 'F5', crouch: 'CapsLock', aim: 'MetaLeft' } }),
    JSON.stringify({ v: 1, binds: { nope: 'KeyV', __proto__: { jump: 'KeyV' }, constructor: 'KeyV' } }),
    JSON.stringify({ v: 1, binds: { jump: 'KeyW', reload: 'KeyW', grenade: 'KeyW' } }),
    JSON.stringify({ v: 1, binds: { moveForward: 'Space', droneClimb: 'KeyW', jump: 7, fire: { a: 1 } } }),
    JSON.stringify({ v: 1, binds: { scoreboard: 'Mouse5', deploy: 'Mouse-1', slot1: 'Digit1 ' } }),
  ];
  let seed = 3;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const toks = ['KeyW', 'KeyQ', 'Space', 'Mouse0', 'Mouse2', 'Mouse4', 'Tab', 'Enter', 'KeyB', 'Escape', 'F5', 'x', 3];
  for (let n = 0; n < 300; n++) {
    const binds = {};
    for (const a of KEYBIND_ACTIONS) if (rnd() < 0.4) binds[a.id] = toks[Math.floor(rnd() * toks.length)];
    cases.push(JSON.stringify({ v: KEYBIND_CONFIG.schemaVersion, binds }));
  }
  const throwing = { getItem: () => { throw new Error('denied'); } };
  for (const raw of cases) {
    for (const st of [store(raw), throwing, null]) {
      const b = loadKeybinds(st);
      for (const a of KEYBIND_ACTIONS) {
        assert.equal(isValidToken(b[a.id]), true, `${a.id} bound after loading ${raw}`);
        assert.deepEqual(findConflicts(b, a.id, b[a.id]), [], `${a.id} conflict-free after loading ${raw}`);
      }
      assert.doesNotThrow(() => buildRoutes(b));
    }
  }
});

test('stored bindings from an earlier version that use Ctrl fall back to the default; other saved keys stay', () => {
  const raw = JSON.stringify({ v: KEYBIND_CONFIG.schemaVersion,
    binds: { crouch: 'ControlLeft', lastWeapon: 'ControlRight', jump: 'KeyV', reload: 'Mouse3', slot1: 'KeyZ' } });
  const b = loadKeybinds({ getItem: () => raw });
  assert.equal(b.crouch, DEFAULT_BINDINGS.crouch, 'Ctrl crouch falls back to its default');
  assert.equal(b.lastWeapon, DEFAULT_BINDINGS.lastWeapon, 'Right Ctrl falls back to its default');
  assert.equal(b.jump, 'KeyV', 'other saved bindings survive');
  assert.equal(b.reload, 'Mouse3');
  assert.equal(b.slot1, 'KeyZ');
  for (const a of KEYBIND_ACTIONS) assert.deepEqual(findConflicts(b, a.id, b[a.id]), [], a.id);
});

test('drone grenade drop: its own key while piloting; the on-foot grenade key never drops', () => {
  const h = harness(bind([['grenade', 'Mouse3'], ['droneBomb', 'KeyB']]));
  h.input.setFlyMode(true);
  h.md(3);
  assert.equal(h.input.hit('KeyG'), false, 'the grenade button does not drop the drone grenade');
  h.mu(3); h.input.endFrame();
  h.kd('KeyG');
  assert.equal(h.input.hit('KeyG'), false, 'G was moved to B: quiet in the drone');
  h.ku('KeyG'); h.input.endFrame();
  h.kd('KeyB');
  assert.equal(h.input.hit('KeyG'), true, 'B drops (the drone reads KeyG)');
  h.ku('KeyB'); h.input.endFrame();
  h.input.setFlyMode(false);
  h.md(3);
  assert.equal(h.input.down('KeyG'), true, 'on foot the grenade button throws');
});
