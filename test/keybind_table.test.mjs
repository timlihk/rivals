// Pure unit tests for keybind table logic, conflict resolution (swap vs refuse), reset and storage validation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KEYBIND_CONFIG, KEYBIND_ACTIONS, DEFAULT_BINDINGS } from '../src/config_keybind.js';
import {
  isValidToken,
  isReservedToken,
  actionsConflict,
  findConflicts,
  rebindAction,
  resetAction,
  resetAllBindings,
  isModified,
  validateBindings,
  loadKeybinds,
  saveKeybinds,
} from '../src/keybind_table.js';

function mockStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    raw: map,
  };
}

test('default bindings table has zero internal conflicts and valid tokens for every action', () => {
  assert.ok(KEYBIND_ACTIONS.length >= 25);
  for (const a of KEYBIND_ACTIONS) {
    assert.equal(isValidToken(a.def), true, `${a.id} default ${a.def} is valid`);
    assert.deepEqual(findConflicts(DEFAULT_BINDINGS, a.id, a.def), [], `${a.id} has no default conflict`);
  }
  assert.equal(isModified(DEFAULT_BINDINGS), false);
});

test('token validator accepts keyboard codes and Mouse0..Mouse4, rejects reserved and bogus values', () => {
  for (const good of ['KeyW', 'Digit1', 'Space', 'ShiftLeft', 'ArrowUp', 'F6', 'Backquote', 'BracketLeft', 'Numpad0', 'Mouse0', 'Mouse1', 'Mouse2', 'Mouse3', 'Mouse4']) {
    assert.equal(isValidToken(good), true, good);
  }
  for (const bad of ['', null, undefined, 42, 'Mouse5', 'Mouse-1', 'MetaLeft', 'MetaRight', 'OSLeft', 'ContextMenu', 'Escape', 'F5', 'F11', 'F12', 'CapsLock', 'ControlLeft', 'ControlRight', 'toString', 'KeyAA', 'Spacebar']) {
    assert.equal(isValidToken(bad), false, String(bad));
  }
  assert.equal(isReservedToken('MetaLeft'), true);
  assert.equal(isReservedToken('Escape'), true, 'Esc always frees the mouse and pauses');
  assert.equal(isReservedToken('KeyW'), false);
});

test('context rules: on-foot and drone actions do not conflict; shared foot+drone actions conflict with both', () => {
  assert.equal(actionsConflict('jump', 'reload'), true);
  assert.equal(actionsConflict('jump', 'droneClimb'), false);
  assert.equal(actionsConflict('crouch', 'droneDescend'), false);
  assert.equal(actionsConflict('leanRight', 'droneDive'), false);
  assert.equal(actionsConflict('aim', 'droneRecall'), false);
  assert.equal(actionsConflict('moveForward', 'jump'), true);
  assert.equal(actionsConflict('moveForward', 'droneClimb'), true);
  assert.equal(actionsConflict('respawnWeapon', 'jump'), false);
  assert.equal(actionsConflict('respawnWeapon', 'deploy'), true);
  assert.equal(actionsConflict('scoreboard', 'jump'), true);
  assert.equal(actionsConflict('scoreboard', 'droneDive'), true);
  assert.equal(actionsConflict('scoreboard', 'deploy'), true);
  assert.equal(actionsConflict('deploy', 'reload'), false, 'dead and on-foot keys may share');
});

test('rebindAction: free key binds immutably without touching other bindings', () => {
  const before = { ...DEFAULT_BINDINGS };
  const res = rebindAction(before, 'reload', 'KeyV');
  assert.equal(res.ok, true);
  assert.equal(res.reason, 'bound');
  assert.equal(res.swapped, null);
  assert.equal(res.bindings.reload, 'KeyV');
  assert.equal(before.reload, 'KeyR', 'original bindings object not mutated');
  assert.equal(isModified(res.bindings, 'reload'), true);
  assert.equal(isModified(res.bindings, 'jump'), false);
  assert.equal(isModified(res.bindings), true);
});

test('rebindAction: single conflict swaps cleanly (including keyboard <-> mouse swaps)', () => {
  const res1 = rebindAction(DEFAULT_BINDINGS, 'jump', 'KeyR');
  assert.equal(res1.ok, true);
  assert.equal(res1.reason, 'swapped');
  assert.deepEqual(res1.swapped, { id: 'reload', from: 'KeyR', to: 'Space' });
  assert.equal(res1.bindings.jump, 'KeyR');
  assert.equal(res1.bindings.reload, 'Space');

  // Keyboard <-> mouse swap (e.g. fire <-> jump)
  const res2 = rebindAction(DEFAULT_BINDINGS, 'fire', 'KeyV');
  assert.equal(res2.ok, true);
  assert.equal(res2.bindings.fire, 'KeyV');

  const res3 = rebindAction(DEFAULT_BINDINGS, 'reload', 'Mouse2');
  assert.equal(res3.ok, true);
  assert.equal(res3.reason, 'swapped');
  assert.equal(res3.bindings.reload, 'Mouse2');
  assert.equal(res3.bindings.aim, 'KeyR');
});

test('rebindAction: multi-conflict or unsafe swap refuses cleanly and reports conflicting actions', () => {
  // moveForward is ['foot','drone']; Space is bound to both jump ('foot') and droneClimb ('drone')
  const res = rebindAction(DEFAULT_BINDINGS, 'moveForward', 'Space');
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'conflict');
  assert.deepEqual(res.conflicts.sort(), ['droneClimb', 'jump']);
  assert.equal(res.bindings, DEFAULT_BINDINGS);

  // Reserved OS key refused
  const res2 = rebindAction(DEFAULT_BINDINGS, 'jump', 'MetaLeft');
  assert.equal(res2.ok, false);
  assert.equal(res2.reason, 'reserved');

  // Ctrl is never bindable (by design): both sides are refused as reserved, nothing changes
  for (const ctrl of ['ControlLeft', 'ControlRight']) {
    assert.equal(isReservedToken(ctrl), true, ctrl);
    const r = rebindAction(DEFAULT_BINDINGS, 'crouch', ctrl);
    assert.equal(r.ok, false, ctrl);
    assert.equal(r.reason, 'reserved', ctrl);
    assert.equal(r.bindings, DEFAULT_BINDINGS, ctrl);
  }
});

test('resetAction restores one action (swapping if its default was taken) and resetAllBindings restores all', () => {
  const s1 = rebindAction(DEFAULT_BINDINGS, 'jump', 'KeyR').bindings; // jump=KeyR, reload=Space
  const r1 = resetAction(s1, 'jump');
  assert.equal(r1.ok, true);
  assert.equal(r1.bindings.jump, 'Space');
  assert.equal(r1.bindings.reload, 'KeyR');

  const s2 = rebindAction(rebindAction(DEFAULT_BINDINGS, 'reload', 'KeyV').bindings, 'grenade', 'Mouse3').bindings;
  const all = resetAllBindings();
  assert.deepEqual(all, DEFAULT_BINDINGS);
  assert.equal(isModified(all), false);
  assert.equal(s2.reload, 'KeyV');
});

test('validateBindings rejects corrupt/old/prototype data and resolves conflicting stored payloads', () => {
  // Null, garbage JSON, wrong version, legacy flat object without schema version
  assert.deepEqual(validateBindings(null), DEFAULT_BINDINGS);
  assert.deepEqual(validateBindings('{broken json'), DEFAULT_BINDINGS);
  assert.deepEqual(validateBindings(JSON.stringify({ v: 0, binds: { reload: 'KeyV' } })), DEFAULT_BINDINGS);
  assert.deepEqual(validateBindings(JSON.stringify({ v: 99, binds: { reload: 'KeyV' } })), DEFAULT_BINDINGS);
  assert.deepEqual(validateBindings(JSON.stringify({ reload: 'KeyV' })), DEFAULT_BINDINGS);
  assert.deepEqual(validateBindings(JSON.stringify([1, 2, 3])), DEFAULT_BINDINGS);

  // Valid partial payload + invalid field + unknown action + prototype key
  const partial = validateBindings(JSON.stringify({
    v: KEYBIND_CONFIG.schemaVersion,
    binds: {
      reload: 'KeyV',
      grenade: 'Mouse3',
      jump: 'MetaLeft',
      crouch: 999,
      unknownAction: 'KeyZ',
      toString: 'KeyH',
    },
  }));
  assert.equal(partial.reload, 'KeyV');
  assert.equal(partial.grenade, 'Mouse3');
  assert.equal(partial.jump, DEFAULT_BINDINGS.jump);
  assert.equal(partial.crouch, DEFAULT_BINDINGS.crouch);
  assert.equal('unknownAction' in partial, false);

  // Hand-edited conflicting storage: jump and reload both set to KeyV -> validated result has ZERO conflicts
  const dup = validateBindings(JSON.stringify({
    v: KEYBIND_CONFIG.schemaVersion,
    binds: { jump: 'KeyV', reload: 'KeyV' },
  }));
  for (const a of KEYBIND_ACTIONS) {
    assert.deepEqual(findConflicts(dup, a.id, dup[a.id]), [], `no conflict left on ${a.id}`);
  }
});

test('loadKeybinds and saveKeybinds round-trip through localStorage and survive storage errors', () => {
  const st = mockStorage();
  const custom = rebindAction(DEFAULT_BINDINGS, 'reload', 'Mouse4').bindings;
  assert.equal(saveKeybinds(st, custom), true);
  const loaded = loadKeybinds(st);
  assert.equal(loaded.reload, 'Mouse4');
  assert.equal(loaded.jump, 'Space');

  const broken = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
  };
  assert.deepEqual(loadKeybinds(broken), DEFAULT_BINDINGS);
  assert.equal(saveKeybinds(broken, custom), false);
});
