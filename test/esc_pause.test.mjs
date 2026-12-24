// Esc pauses a match whose mouse is not captured (src/lock_hint.js escPauses). With the mouse captured the
// browser handles Esc itself and the page never sees the key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { escPauses } from '../src/lock_hint.js';

const game = (o = {}) => ({ paused: false, deploying: false, state: 'live', _inMatch() { return ['countdown', 'live', 'roundEnd'].includes(this.state); },
  ...o, input: { touch: false, locked: false, quietUnlock: false, ...(o.input || {}) } });
const esc = (o = {}) => ({ code: 'Escape', repeat: false, defaultPrevented: false, ...o });

test('Esc in a match with the mouse free pauses', () => {
  assert.equal(escPauses(game(), esc()), true);
  assert.equal(escPauses(game({ state: 'countdown' }), esc()), true);
  assert.equal(escPauses(game({ state: 'roundEnd' }), esc()), true);
});

test('not outside a match, when already paused or while the match is still loading', () => {
  assert.equal(escPauses(game({ state: 'menu' }), esc()), false);
  assert.equal(escPauses(game({ state: 'matchEnd' }), esc()), false);
  assert.equal(escPauses(game({ paused: true }), esc()), false);
  assert.equal(escPauses(game({ deploying: true }), esc()), false);
});

test('not on touch, not with the mouse captured, not while the respawn picker holds the freed mouse', () => {
  assert.equal(escPauses(game({ input: { touch: true } }), esc()), false);
  assert.equal(escPauses(game({ input: { locked: true } }), esc()), false);
  assert.equal(escPauses(game({ input: { quietUnlock: true }, hudTeam: { respawnView: { visible: true } } }), esc()), false);
  // the new life began with the mouse still free (the picker let it go): Esc pauses like anywhere else
  assert.equal(escPauses(game({ input: { quietUnlock: true }, hudTeam: { respawnView: { visible: false } } }), esc()), true);
  assert.equal(escPauses(game({ input: { quietUnlock: true } }), esc()), true);
});

test('only Esc, only the first press, only when nothing else took it', () => {
  assert.equal(escPauses(game(), esc({ code: 'KeyP' })), false);
  assert.equal(escPauses(game(), esc({ repeat: true })), false);
  assert.equal(escPauses(game(), esc({ defaultPrevented: true })), false);
  assert.equal(escPauses(game(), null), false);
  assert.equal(escPauses(null, esc()), false);
});

test('the page listens for it', () => {
  const main = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /addEventListener\('keydown', \(e\) => \{ if \(escPauses\(this, e\)\) this\.pause\(\); \}\)/);
});
