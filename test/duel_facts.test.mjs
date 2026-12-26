// The facts line of a duel's round banner (src/duel_facts.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { roundFacts } from '../src/duel_facts.js';
import { t } from '../src/menu_text.js';

test('a lost round says what you did and what the opponent had left', () => {
  const f = roundFacts({ win: false, dealt: 63.6, hits: 5, shots: 21, myHp: 0, foeHp: 36.2 });
  assert.deepEqual(f, { key: 'duel.factsLost', vars: { d: 64, h: 5, s: 21, hp: 37 } });
  assert.equal(t(f.key, f.vars), 'You dealt 64 damage · 5 of 21 shots hit · they had 37 health left');
});

test('a won round says how you shot and what you had left', () => {
  const f = roundFacts({ win: true, dealt: 100, hits: 9, shots: 14, myHp: 22.4, foeHp: 0 });
  assert.deepEqual(f, { key: 'duel.factsWon', vars: { h: 9, s: 14, hp: 23 } });
  assert.equal(roundFacts({ win: true, shots: 0, myHp: 80 }), null, 'won without a shot (a fall): nothing to add');
});

test('odd counters never print nonsense', () => {
  assert.deepEqual(roundFacts({ win: false, shots: 0, foeHp: 100 }), { key: 'duel.factsNoShots', vars: { hp: 100 } });
  assert.equal(roundFacts({ win: false, hits: 30, shots: 12, dealt: -5, foeHp: 0.2 }).vars.h, 12, 'pellets: never more hits than shots');
  assert.equal(roundFacts({ win: false, hits: 1, shots: 2, dealt: NaN, foeHp: 0.2 }).vars.d, 0);
  assert.equal(roundFacts({ win: false, hits: 1, shots: 2, foeHp: 0.2 }).vars.hp, 1, 'alive is never shown as 0');
  assert.equal(roundFacts().key, 'duel.factsNoShots');
});
