// onNetSpecial: each projectile message reaches the right pool. stateFx's missing-weapon throw is
// already a todo in test/cov_net_states.test.mjs and is not repeated here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { onNetSpecial } from '../src/net_special.js';

function game() {
  const calls = [];
  const bot = { id: 4, shotT: -1, throwT: -1, recoil: 0, drum: 0 };
  const spawned = [];
  return {
    calls, bot, time: 8,
    nades: {
      boom(s, id, p) { calls.push(['boom', s, id, p]); },
      advance(g) { calls.push(['nade', g]); },
    },
    proj: {
      boom(s, id, p) { calls.push(['pboom', s, id, p]); },
      advance(g) { calls.push(['proj', g]); },
    },
    gadgets: { stickies: {
      boom(s, id, p) { calls.push(['stkb', s, id, p]); },
      spawn(p, v, s, def, id) { calls.push(['stk', s, id, def.id]); return { id }; },
      advance(g) { calls.push(['stkAdv', g.id]); },
    } },
    netSync: { ffSeconds(d) { calls.push(['ff', d.t]); return 0.05; } },
    puppet() { return bot; },
    spawnProjectile(k, p, v, def, s, tg, id) { calls.push(['spawnP', k, s, tg, id]); return { k }; },
    spawnGrenade(p, v, s, def, id) { calls.push(['spawnG', s, def && def.id, id]); return { id }; },
    audio: {
      gunshot(id) { calls.push(['gun', id]); },
      pin() { calls.push(['pin']); },
    },
    distTo() { return 3; },
    panTo() { return 0.2; },
    fx: { shot(o) { calls.push(['flash', o.weapon]); }, spawn(o) { spawned.push(o); }, S: { glow: { k: 1 }, smoke: { k: 2 } } },
    spawned,
  };
}

const P = [1, 2, 3], V = [0, 1, -4];

test('boom, pboom and stkb detonate and return without flying a new projectile', () => {
  const g = game();
  onNetSpecial(g, { t: 'boom', id: 3, p: P });
  onNetSpecial(g, { t: 'pboom', id: 4, p: P, s: 9 });
  onNetSpecial(g, { t: 'stkb', id: 5, p: P, s: 9 });
  assert.deepEqual(g.calls, [
    ['boom', g.bot.id, 3, P],
    ['pboom', 9, 4, P],
    ['stkb', 9, 5, P],
  ]);
});

test('a sticky throw is advanced by the message age and plays the throw', () => {
  const g = game();
  onNetSpecial(g, { t: 'stk', id: 6, p: P, v: V, s: 2 });
  assert.deepEqual(g.calls[0], ['ff', 'stk']);
  assert.deepEqual(g.calls[1], ['stk', 2, 6, 'sticky']);
  assert.deepEqual(g.calls[2], ['stkAdv', 6]);
  assert.deepEqual(g.calls[3], ['gun', 'sticky']);
  assert.equal(g.bot.shotT, g.time);
});

test('a rocket gets a back-blast; a frag only pins; a launched grenade flashes', () => {
  const g = game();
  onNetSpecial(g, { t: 'proj', k: 'rocket', w: 'bazooka', p: P, v: V, s: 2, id: 8, tg: 1 });
  assert.deepEqual(g.calls.find((c) => c[0] === 'spawnP'), ['spawnP', 'rocket', 2, 1, 8]);
  assert.ok(g.spawned.length > 0, 'back-blast spawned');
  assert.equal(g.bot.recoil, 1);
  assert.equal(g.bot.shotT, g.time);
  assert.deepEqual(g.calls.find((c) => c[0] === 'gun'), ['gun', 'bazooka']);
  assert.deepEqual(g.calls.find((c) => c[0] === 'flash'), ['flash', 'bazooka']);

  const frag = game();
  onNetSpecial(frag, { t: 'nade', p: P, v: V, id: 1 });
  assert.ok(frag.calls.some((c) => c[0] === 'pin'));
  assert.equal(frag.bot.throwT, frag.time);
  assert.equal(frag.calls.some((c) => c[0] === 'gun'), false);
  assert.equal(frag.spawned.length, 0);

  const drum = game();
  const before = drum.bot.drum;
  onNetSpecial(drum, { t: 'nade', k: 'gl', p: P, v: V, s: 2, id: 2 });
  assert.ok(drum.bot.drum > before);
  assert.deepEqual(drum.calls.find((c) => c[0] === 'gun'), ['gun', 'gl']);
  assert.deepEqual(drum.calls.find((c) => c[0] === 'spawnG'), ['spawnG', 2, 'gl', 2]);
});

test('a non-integer lock target is dropped, and a plasma bolt does not back-blast', () => {
  const g = game();
  onNetSpecial(g, { t: 'proj', k: 'bolt', w: 'plasma', p: P, v: V, s: 2, tg: 1.5 });
  assert.equal(g.calls.find((c) => c[0] === 'spawnP')[3], null);
  assert.equal(g.spawned.length, 0);
});

// v3 indexed d.p / d.v with no guard, so a proj / stk / nade whose position or velocity was missing, not an
// array or non-finite threw (cleanMsg drops those on the wire; a direct call must not). Now the message is ignored.
test('onNetSpecial ignores a projectile whose position or velocity is missing or non-finite', () => {
  const bad = [
    { p: undefined }, { p: null }, { p: 'x' }, { p: {} }, { p: [1, 2] }, { p: [1, 2, 3, 4] }, { p: [1, NaN, 3] }, { p: [1, Infinity, 3] }, { p: [1, '2', 3] },
    { v: undefined }, { v: null }, { v: 'x' }, { v: [0, 1] }, { v: [0, 1, NaN] }, { v: [0, -Infinity, 1] },
    { p: undefined, v: undefined },
  ];
  for (const t of ['proj', 'nade', 'stk']) {
    for (const patch of bad) {
      const g = game();
      const msg = { t, id: 7, p: P, v: V, s: 2, w: 'bazooka', k: 'rocket', ...patch };
      assert.doesNotThrow(() => onNetSpecial(g, msg), `${t} ${JSON.stringify(patch)}`);
      assert.deepEqual(g.calls, [], `${t} ${JSON.stringify(patch)}: nothing spawned, nothing played`);
      assert.equal(g.bot.shotT, -1);
    }
  }
  // a well-formed message is untouched
  for (const [t, extra] of [['proj', { k: 'rocket', w: 'bazooka' }], ['nade', {}], ['stk', {}]]) {
    const g = game();
    onNetSpecial(g, { t, id: 7, p: P, v: V, s: 2, ...extra });
    assert.ok(g.calls.length > 0, `${t} still spawns`);
  }
  // a detonation message carries no velocity and is not affected by the guard
  const boom = game();
  onNetSpecial(boom, { t: 'boom', id: 3, p: P });
  assert.deepEqual(boom.calls, [['boom', boom.bot.id, 3, P]]);
});

test('late projectile launches retain the replica without replaying the old flash, throw or gunshot', () => {
  const g = game();
  for (const d of [{t:'stk'}, {t:'proj',k:'rocket',w:'bazooka'}, {t:'nade'}])
    onNetSpecial(g,{...d,s:2,id:1,p:P,v:V},true);
  assert.deepEqual(g.calls.map(c=>c[0]),['ff','stk','stkAdv','ff','spawnP','proj','ff','spawnG','nade']);
  assert.equal(g.spawned.length,0);
  assert.equal(g.bot.shotT,-1);
});
