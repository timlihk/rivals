// Personal-best storage validation and highlight line comparison (src/matchend_pb.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyPersonalBests, validatePersonalBests, loadPersonalBests, savePersonalBests, evaluatePersonalBest,
} from '../src/matchend_pb.js';
import { MATCHEND } from '../src/config_matchend.js';

function memStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    raw: map,
  };
}

test('validatePersonalBests rejects corrupt, hostile, oversized, NaN, and prototype-pollution payloads safely', () => {
  for (const bad of [null, undefined, '', '{bad json', '[]', '123', '"str"', '{}', { v: 999 }, { v: 1, matches: -5 }]) {
    const clean = validatePersonalBests(bad);
    assert.equal(clean.v, MATCHEND.pbVersion);
    assert.equal(clean.matches, 0);
    assert.equal(clean.byMode.tdm.matches, 0);
    assert.equal(clean.byMode.duel.best.kills, 0);
  }
  const hostile = JSON.stringify({
    v: 1,
    matches: 1e12,
    wins: -3,
    best: { kills: NaN, dmg: 1e9, acc: 150, heads: 3.7, longest: -10, bestStreak: '5', aliveS: 9999999, assists: 2 },
    byMode: {
      __proto__: { polluted: true },
      tdm: { matches: 4, wins: 2, best: { kills: 11, dmg: 950, acc: 48, heads: 3, longest: 52, bestStreak: 4, aliveS: 210, assists: 5 } },
      duel: 'bad',
    },
  });
  const out = validatePersonalBests(hostile);
  assert.equal(({}).polluted, undefined, 'no prototype pollution');
  assert.equal(out.matches, 0, 'oversized matches clamped/rejected to 0');
  assert.equal(out.wins, 0);
  assert.equal(out.best.acc, 0, 'acc > 100 rejected');
  assert.equal(out.best.heads, 0, 'non-integer rejected');
  assert.equal(out.best.assists, 2);
  assert.equal(out.byMode.tdm.matches, 4);
  assert.equal(out.byMode.tdm.best.kills, 11);
  assert.equal(out.byMode.duel.matches, 0);
});

test('loadPersonalBests and savePersonalBests round-trip and tolerate storage exceptions', () => {
  const store = memStorage();
  const pb0 = loadPersonalBests(store);
  assert.equal(pb0.matches, 0);
  const ev = evaluatePersonalBest(pb0, { k: 9, d: 3, a: 2, shots: 25, hits: 12, heads: 3, dmg: 880, longest: 54, bestStreak: 4, aliveS: 195 }, { mode: 'tdm', won: true, lang: 'en' });
  assert.equal(savePersonalBests(ev.nextPb, store), true);
  const reloaded = loadPersonalBests(store);
  assert.equal(reloaded.matches, 1);
  assert.equal(reloaded.wins, 1);
  assert.equal(reloaded.byMode.tdm.best.kills, 9);
  assert.equal(reloaded.byMode.tdm.best.acc, 48);
  assert.equal(reloaded.byMode.tdm.best.longest, 54);

  const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  assert.equal(loadPersonalBests(throwing).matches, 0);
  assert.equal(savePersonalBests(reloaded, throwing), false);
});

test('evaluatePersonalBest handles first match, new PB, tied PB, and progress comparison without mutating input', () => {
  const pb0 = Object.freeze(emptyPersonalBests());
  // 1st match
  const r1 = evaluatePersonalBest(pb0, { k: 6, d: 4, a: 1, shots: 20, hits: 8, heads: 1, dmg: 600, longest: 35, bestStreak: 2, aliveS: 140 }, { mode: 'tdm', won: false, lang: 'en' });
  assert.equal(r1.isFirst, true);
  assert.equal(r1.highlight.kind, 'first');
  assert.equal(pb0.matches, 0, 'input not mutated');

  // 2nd match beats kills and longest
  const r2 = evaluatePersonalBest(r1.nextPb, { k: 11, d: 2, a: 1, shots: 20, hits: 7, heads: 1, dmg: 550, longest: 64, bestStreak: 2, aliveS: 130 }, { mode: 'tdm', won: true, lang: 'en' });
  assert.equal(r2.isFirst, false);
  assert.equal(r2.highlight.kind, 'new_pb');
  assert.ok(r2.records.some((x) => x.key === 'kills' && x.prev === 6 && x.value === 11));
  assert.ok(r2.records.some((x) => x.key === 'longest' && x.prev === 35 && x.value === 64));
  assert.match(r2.highlight.text, /11/);
  assert.match(r2.highlight.text, /6/);

  // 3rd match ties kills (11) without beating anything
  const r3 = evaluatePersonalBest(r2.nextPb, { k: 11, d: 5, a: 0, shots: 20, hits: 6, heads: 0, dmg: 500, longest: 20, bestStreak: 1, aliveS: 100 }, { mode: 'tdm', won: false, lang: 'en' });
  assert.equal(r3.highlight.kind, 'tied_pb');
  assert.ok(r3.tied.some((x) => x.key === 'kills' && x.value === 11));

  // 4th match below all records -> encouraging progress comparison
  const r4 = evaluatePersonalBest(r3.nextPb, { k: 5, d: 4, a: 0, shots: 20, hits: 7, heads: 0, dmg: 510, longest: 30, bestStreak: 1, aliveS: 120 }, { mode: 'tdm', won: false, lang: 'en' });
  assert.equal(r4.highlight.kind, 'progress');
  assert.match(r4.highlight.text, /4|best/i);

  // Chinese localization check
  const rZh = evaluatePersonalBest(r1.nextPb, { k: 12, d: 2, a: 2, shots: 20, hits: 10, heads: 2, dmg: 900, longest: 70, bestStreak: 4, aliveS: 180 }, { mode: 'tdm', won: true, lang: 'zh' });
  assert.equal(rZh.highlight.kind, 'new_pb');
  assert.ok(/[\u4e00-\u9fff]/.test(rZh.highlight.badge));
  assert.ok(/[\u4e00-\u9fff]/.test(rZh.highlight.text));
});

test('modes keep separate personal bests so Duel and TDM records do not crowd each other out', () => {
  const pb0 = emptyPersonalBests();
  const tdm = evaluatePersonalBest(pb0, { k: 22, d: 5, shots: 50, hits: 25, dmg: 2100, longest: 60, bestStreak: 6, aliveS: 240 }, { mode: 'tdm', won: true, lang: 'en' });
  const duel1 = evaluatePersonalBest(tdm.nextPb, { k: 3, d: 2, shots: 12, hits: 6, dmg: 310, longest: 25, bestStreak: 2, aliveS: 90 }, { mode: 'duel', won: true, lang: 'en' });
  assert.equal(duel1.isFirst, true, 'first duel match is still first for duel');
  const duel2 = evaluatePersonalBest(duel1.nextPb, { k: 5, d: 1, shots: 15, hits: 9, dmg: 480, longest: 40, bestStreak: 4, aliveS: 110 }, { mode: 'duel', won: true, lang: 'en' });
  assert.equal(duel2.highlight.kind, 'new_pb', '5 kills in duel beats duel PB of 3 despite 22 in TDM');
});
