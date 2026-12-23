// Remote reload flag: the reloading bit inside the state message's existing flag word fx (src/net_reload.js),
// its validation on receipt and the puppet-side progress the soldier animation can read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RELOAD_BIT, applyReload, reloadFlag } from '../src/net_reload.js';
import { cleanMsg, ST_DEFAULTS } from '../src/net_validate.js';
import { botFx } from '../src/net_states.js';
import { stateFx } from '../src/net_special.js';
import { NET_LIMITS } from '../src/config_net.js';

const USED = [1, 2, 4, 8, 16, 32, 64, 128, 256]; // minigun, flame, glint, lightning, locking, locked, crouch, slide, protect
const st = (fx, extra = {}) => ({ t: 'st', x: 1.5, y: 0, z: -3.25, yaw: 0.5, w: 'ar', l: 3, fx, ts: 1, ...extra });
test('the reload flag uses the one spare bit and stays inside NET_LIMITS.fx (no message growth)', () => {
  assert.equal(RELOAD_BIT, 512);
  assert.equal(RELOAD_BIT & (RELOAD_BIT - 1), 0, 'exactly one bit');
  for (const b of USED) assert.equal(RELOAD_BIT & b, 0, 'bit ' + b + ' is already taken');
  assert.ok(RELOAD_BIT <= NET_LIMITS.fx, 'the validator ceiling still covers it');
  assert.equal(ST_DEFAULTS.fx, 0, 'a trimmed team state means "not reloading"');
});

test('reloadFlag reads the bit and ignores hostile flags instead of throwing', () => {
  assert.equal(reloadFlag(RELOAD_BIT), true);
  assert.equal(reloadFlag(RELOAD_BIT | 64), true);
  assert.equal(reloadFlag(0), false);
  assert.equal(reloadFlag(511), false);
  assert.equal(reloadFlag(NET_LIMITS.fx), true);
  for (const bad of [NaN, Infinity, 512.5, -512, '512', null, undefined, {}, [512], true]) {
    assert.equal(reloadFlag(bad), false, 'hostile flag ' + String(bad));
  }
});

test('sampled progress clears on stop and rejects invalid phases', () => {
  const p = {};
  applyReload(p, 1420);
  assert.equal(p.reloadStage, 'out'); assert.equal(p.reloadF, .42);
  for (const value of [undefined, NaN, -1, 5000, 1.5]) {
    applyReload(p, value);
    assert.equal(p.reloading, false); assert.equal(p.reloadF, -1);
  }
});

test('the flag survives validation, and old senders with fx 0..255 still decode safely', () => {  assert.equal(cleanMsg(st(RELOAD_BIT | 64, {rl:0})).fx, 576);
  // backwards safe: every value an older build could send keeps its meaning and is never rejected
  for (const fx of [0, 1, 2, 4, 8, 64, 128, 255, 256, 511, NET_LIMITS.fx]) {
    const m = cleanMsg(st(fx, reloadFlag(fx) ? {rl:0} : {}));
    assert.ok(m, 'fx ' + fx + ' still validates');
    assert.equal(m.fx, fx, 'fx ' + fx + ' passes through unchanged');
  }
  // and a value outside the ceiling is still dropped, as before
  assert.equal(cleanMsg(st(NET_LIMITS.fx + 1)), null);
  assert.equal(cleanMsg(st(-1)), null);
  assert.equal(cleanMsg(st(RELOAD_BIT + 0.5)), null, 'a fractional wait word is rejected');
  // the trimmed team-mode message carries no fx at all: the default means "not reloading"
  assert.equal(cleanMsg({ t: 'st', x: 1, y: 0, z: 0, yaw: 0, w: 'ar', l: 0, ts: 1 }).fx, 0);
});

test('the sender sets the bit from its own weapon state, and the other bits are untouched', () => {
  const game = {
    arsenal: { current: 'ar', states: { ar: { reloading: false } }, spin: { spin: 0 }, flameT: 0, ads: 0, arcT: 0 },
    gadgets: { lock: { locking: false, locked: false } },
    player: { crouching: false, sliding: false, protectedUntil: 0 },
    time: 0,
  };
  assert.equal(stateFx(game), 0, 'idle: nothing set');
  game.arsenal.states.ar.reloading = true;
  assert.equal(stateFx(game), RELOAD_BIT, 'reloading alone');
  game.player.crouching = true;
  assert.equal(stateFx(game), RELOAD_BIT | 64, 'reloading plus crouch');
  game.arsenal.states = undefined; // a partial arsenal must not throw
  assert.equal(stateFx(game), 64);

  const bot = {
    current: 'ar', weapons: { ar: { reloading: true } }, lock: {}, spin: { spin: 0 },
    gun: { tracking: false, settleT: 0 }, flameT: 0, arcT: 0, protectedUntil: 0,
    crouching: false, sliding: false,
  };
  assert.equal(botFx({ time: 0 }, bot), RELOAD_BIT, 'the host\'s bots are flagged the same way');
  bot.weapons.ar.reloading = false;
  assert.equal(botFx({ time: 0 }, bot), 0);
});
