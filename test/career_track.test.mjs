// The career on a running page (src/career_track.js): one goal a match, settled once at its end, without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAREER } from '../src/config_career.js';
import { CareerTracker } from '../src/career_track.js';
import { readCareer, writeCareer } from '../src/career_store.js';
import { emptyCareer } from '../src/career_rules.js';
import { registerAllText } from '../src/text_all.js';

registerAllText();
const S = CAREER.stars;
function fakeGame(o = {}) {
  const snap = { kills: 0, heads: 0, bestStreak: 0, shots: 0, hits: 0, medals: {} };
  return { state: 'live', mode: 'duel', tdm: null, coop: null, _me: { key: '1:duel' }, snap, hud: { medals: { snapshot: () => ({ ...snap }) } }, ...o };
}
const fresh = () => writeCareer(emptyCareer());

test('a new match picks a goal; the next match picks the next one', () => {
  fresh();
  const g = fakeGame(), tr = new CareerTracker(g);
  tr.update(0.016);
  assert.equal(tr.goal.id, 'kills');
  tr.finish({ k: 0 }, { mode: 'duel', won: false, map: 'pier', humans: 1 });
  g._me = { key: '2:duel' }; g.state = 'countdown';
  tr.update(0.016);
  assert.equal(tr.goal.id, 'heads');
});

test('the goal is reached during play and pays once at the end, however often the end screen is drawn', () => {
  fresh();
  const g = fakeGame(), tr = new CareerTracker(g);
  tr.update(0.016);
  g.snap.kills = 2; tr.update(0.016);
  assert.equal(tr.done, false);
  g.snap.kills = 3; tr.update(0.016);
  assert.equal(tr.done, true);
  g.state = 'matchEnd'; tr.update(0.016);
  const a = tr.finish({ k: 3, heads: 1 }, { mode: 'duel', won: true, map: 'pier', humans: 1 });
  const want = S.play + S.win + 3 * S.kill + S.head + S.goal;
  assert.equal(a.gained.total, want); assert.equal(a.goal.done, true);
  const b = tr.finish({ k: 3, heads: 1 }, { mode: 'duel', won: true, map: 'pier', humans: 1 });
  assert.equal(b.career.stars, want); assert.equal(b.career.matches, 1);
  assert.equal(readCareer().stars, want);
  assert.ok(a.stickers.includes('firstWin') && a.stickers.includes('goal'));
});

test('the host\'s late table can still raise the count of the same match', () => {
  fresh();
  const g = fakeGame({ state: 'matchEnd' }), tr = new CareerTracker(g);
  const a = tr.finish({ k: 1 }, { mode: 'duel', won: false, map: 'pier' });
  const b = tr.finish({ k: 4 }, { mode: 'duel', won: false, map: 'pier' });
  assert.equal(a.career.matches, 1); assert.equal(b.career.matches, 1);
  assert.equal(b.career.stars, S.play + 4 * S.kill + S.goal, 'four kills reach the goal of three');
});

test('a co-op run counts its waves, a friend lifted up and a beaten leader; practice counts nothing', () => {
  fresh();
  const g = fakeGame({ mode: 'coop', tdm: {}, coop: { st: { wave: 6 }, best: { wave: 0 } }, _me: { key: '3:coop' } }), tr = new CareerTracker(g);
  tr.update(0.016);
  assert.deepEqual(tr.goal, { id: 'wave', need: CAREER.goal.waveMin });
  tr.note('revive'); tr.note('boss'); tr.note('nonsense');
  const out = tr.finish({ k: 12 }, { mode: 'coop', won: false, map: 'pier', humans: 2 }); // the run ended in wave 6: five were cleared
  const by = Object.fromEntries(out.gained.parts.map((p) => [p.id, p.n]));
  assert.equal(by.waves, 5 * S.wave); assert.equal(by.revives, S.revive); assert.equal(by.bosses, S.boss); assert.equal(by.goal, S.goal); assert.equal(by.win, undefined);
  assert.equal(out.career.bestWave, 6);
  assert.ok(['together', 'wave3', 'wave5', 'lifesaver', 'boss'].every((id) => out.stickers.includes(id)), out.stickers.join());
  // a won mission: every wave counts, and the win
  fresh();
  const w = new CareerTracker(fakeGame({ mode: 'coop', tdm: {}, coop: { st: { wave: 10, won: true }, best: { wave: 0 } }, _me: { key: '5:coop' } }));
  w.update(0.016);
  const won = w.finish({ k: 30 }, { mode: 'coop', won: true, map: 'pier', humans: 2 }), wb = Object.fromEntries(won.gained.parts.map((p) => [p.id, p.n]));
  assert.equal(wb.waves, 10 * S.wave); assert.equal(wb.win, S.win);
  assert.ok(won.stickers.includes('mission') && won.career.wins === 1, won.stickers.join());
  const p = new CareerTracker(fakeGame({ tdm: { practice: true }, _me: { key: '4:tdm' } }));
  assert.equal(p.finish({ k: 9 }, { mode: 'tdm', won: true }), null);
});
