// The crouch toggle (Controls: "Crouch key" = Toggle) through the rebindable key router of
// src/input_keys.js: a press flips crouch, a release keeps it, and a rebound crouch key flips it too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Input } from '../src/input.js';
import { DEFAULT_BINDINGS } from '../src/config_keybind.js';
import { rebindAction } from '../src/keybind_table.js';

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
  const ev = (extra) => ({ preventDefault() {}, target: canvas, ...extra });
  const h = {
    input,
    kd: (code) => fire('window', 'keydown', ev({ code, repeat: false })),
    ku: (code) => fire('window', 'keyup', ev({ code })),
    lock: (on) => { doc.pointerLockElement = on ? canvas : null; fire('document', 'pointerlockchange', ev({})); },
  };
  h.lock(true);
  return h;
}

test('crouch toggle: C flips crouch on press and keeps it after release', () => {
  const h = harness(DEFAULT_BINDINGS);
  h.input.setCrouchToggle(true);
  h.kd('KeyC'); h.ku('KeyC');
  assert.equal(h.input.down('KeyC'), true);
  h.kd('KeyC'); h.ku('KeyC');
  assert.equal(h.input.down('KeyC'), false);
});

test('crouch toggle follows a rebound crouch key', () => {
  const r = rebindAction(DEFAULT_BINDINGS, 'crouch', 'KeyZ');
  assert.equal(r.ok, true);
  const h = harness(r.bindings);
  h.input.setCrouchToggle(true);
  h.kd('KeyZ'); h.ku('KeyZ');
  assert.equal(h.input.down('KeyC'), true);
});

test('crouch hold (default) is unchanged: crouch only while C is held', () => {
  const h = harness(DEFAULT_BINDINGS);
  h.kd('KeyC');
  assert.equal(h.input.down('KeyC'), true);
  h.ku('KeyC');
  assert.equal(h.input.down('KeyC'), false);
});

test('losing pointer lock ends a toggled crouch', () => {
  const h = harness(DEFAULT_BINDINGS);
  h.input.setCrouchToggle(true);
  h.kd('KeyC'); h.ku('KeyC');
  h.lock(false);
  assert.equal(h.input.down('KeyC'), false);
});
