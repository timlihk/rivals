// Career additions: weapon-class stickers, goals with a friend, practice drills kept in the
// profile, and the goal the start screen names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CAREER, CAREER_CLASSES, CAREER_MODES } from '../src/config_career.js';
import { emptyCareer, cleanCareer, cleanRun, applyMatch, applyDrill, STICKERS } from '../src/career_rules.js';
import { pickGoal, goalProgress, goalPool, nextGoal } from '../src/career_goals.js';
import { DRILL_IDS } from '../src/practice_yard.js';
import { CAREER_TEXT } from '../src/text_career.js';

const K = CAREER.sticker, G = CAREER.goal;
const run = (o = {}) => ({ mode: 'tdm', map: 'pier', won: false, kills: 0, humans: 1, goal: { id: 'kills', done: false }, ...o });

test('a profile stored before these additions still loads, with nothing lost', () => {
  const old = { v: 1, stars: 420, matches: 9, wins: 4, bestWave: 5, totals: { kills: 80, heads: 9, assists: 3, waves: 12, revives: 2, bosses: 1, goals: 3 }, stickers: { firstMatch: 1, wave3: 1 }, maps: { pier: 1 }, modes: { duel: 1 }, medals: { DOUBLE: 1 } };
  const c = cleanCareer(JSON.stringify(old));
  assert.equal(c.stars, 420); assert.equal(c.matches, 9); assert.deepEqual(c.stickers, { firstMatch: 1, wave3: 1 });
  assert.deepEqual(c.classes, Object.fromEntries(CAREER_CLASSES.map((k) => [k, 0])));
  assert.deepEqual(c.drills, {});
  assert.equal(CAREER.version, 1, 'the stored version did not move: nobody starts again');
});

test('the new fields are checked like the old ones', () => {
  const c = cleanCareer({ v: 1, classes: { rifle: 7, heavy: -3, laser: 99, special: 'x' }, drills: { down3: 1, hacked: 1 } });
  assert.equal(c.classes.rifle, 7); assert.equal(c.classes.heavy, 0); assert.equal(c.classes.special, 0); assert.ok(!('laser' in c.classes));
  assert.deepEqual(c.drills, { down3: 1 });
  const r = cleanRun({ classes: { rifle: 5000, moon: 2 }, lifts: 1e9 });
  assert.equal(r.classes.rifle, 999); assert.ok(!('moon' in r.classes)); assert.equal(r.lifts, 99);
  assert.deepEqual(cleanCareer(JSON.stringify(c)), c);
});

test('weapon-class stickers: enemies beaten with a class add up over matches', () => {
  assert.equal(CAREER_CLASSES.length, 5);
  let c = emptyCareer(), got = [];
  const half = Math.ceil(K.classKills / 2);
  let o = applyMatch(c, run({ classes: { rifle: half } })); c = o.career; got.push(...o.stickers);
  assert.ok(!got.includes('gunRifle')); assert.equal(c.classes.rifle, half);
  o = applyMatch(c, run({ classes: { rifle: half, heavy: 1 } })); c = o.career;
  assert.ok(o.stickers.includes('gunRifle')); assert.ok(!o.stickers.includes('gunHeavy'));
  o = applyMatch(c, run({ classes: { rifle: 3 } }));
  assert.ok(!o.stickers.includes('gunRifle'), 'earned once');
  for (const k of CAREER_CLASSES) assert.ok(STICKERS.some((s) => s.id === 'gun' + k[0].toUpperCase() + k.slice(1)), k);
});

test('stickers with a friend need a second person in a co-op mission', () => {
  const alone = applyMatch(emptyCareer(), run({ mode: 'coop', humans: 1, lifts: 5, wave: 9 }));
  assert.ok(!alone.stickers.includes('liftEach') && !alone.stickers.includes('waveTogether'));
  const two = applyMatch(emptyCareer(), run({ mode: 'coop', humans: 2, lifts: K.friendLifts, wave: K.friendWave }));
  assert.ok(two.stickers.includes('liftEach') && two.stickers.includes('waveTogether'));
  const short = applyMatch(emptyCareer(), run({ mode: 'coop', humans: 2, lifts: K.friendLifts - 1, wave: K.friendWave - 1 }));
  assert.ok(!short.stickers.includes('liftEach') && !short.stickers.includes('waveTogether'));
});

test('goals with a friend are offered only when a friend is there', () => {
  assert.ok(!goalPool('coop', 9, 1).includes('lift') && !goalPool('coop', 9, 1).includes('waveFriend'));
  const pool = goalPool('coop', 9, 2);
  assert.ok(pool.includes('lift') && pool.includes('waveFriend') && !pool.includes('wave'));
  assert.ok(!goalPool('tdm', 0, 4).includes('lift'));
  const at = (bestWave) => pickGoal({ mode: 'coop', seq: pool.indexOf('waveFriend'), bestWave: Math.max(bestWave, G.bossFrom), humans: 2 });
  assert.equal(at(0).id, 'waveFriend');
  assert.equal(pickGoal({ mode: 'coop', seq: goalPool('coop', 0, 2).indexOf('waveFriend'), bestWave: 0, humans: 2 }).need, G.friendWaveMin);
  assert.equal(at(99).need, G.friendWave, 'never further than the friend wave');
  const lift = { id: 'lift', need: G.friendLifts };
  assert.deepEqual(goalProgress(lift, { lifts: 1 }), { have: 1, need: G.friendLifts, done: false });
  assert.ok(goalProgress(lift, { lifts: G.friendLifts }).done);
  assert.ok(goalProgress({ id: 'waveFriend', need: 5 }, { wave: 5 }).done);
});

test('the hits goal: easy, counted as it happens, in every mode that has it', () => {
  for (const m of CAREER_MODES) if (goalPool(m, 9).includes('hits')) assert.ok(G.hits[m] >= 5 && G.hits[m] <= 30, m);
  assert.ok(goalPool('duel').includes('hits'));
  const g = pickGoal({ mode: 'duel', seq: goalPool('duel').indexOf('hits') });
  assert.deepEqual(g, { id: 'hits', need: G.hits.duel });
  assert.ok(goalProgress(g, { hits: G.hits.duel, shots: 40 }).done);
});

test('every goal a pool can offer has words in both languages', () => {
  for (const lang of ['en', 'zh']) {
    for (const m of CAREER_MODES) for (const humans of [1, 2]) for (const id of goalPool(m, 99, humans)) assert.ok(CAREER_TEXT[lang]['career.g.' + id], lang + ' goal ' + id);
    for (const k of ['career.nextGoal', 'career.book.practice', 'career.book.drillTodo']) assert.ok(CAREER_TEXT[lang][k], lang + ' ' + k);
  }
});

test('the start screen names the goal the next match will have', () => {
  const c = { ...emptyCareer(), matches: 3, bestWave: 2 };
  assert.deepEqual(nextGoal(c, 'solo'), pickGoal({ mode: 'duel', seq: 3 }));
  assert.deepEqual(nextGoal(c, 'lan'), pickGoal({ mode: 'duel', seq: 3 }));
  assert.deepEqual(nextGoal(c, 'coop'), pickGoal({ mode: 'coop', seq: 3, bestWave: 2 }));
  assert.deepEqual(nextGoal(c, 'team', 'ctf'), pickGoal({ mode: 'ctf', seq: 3 }));
  assert.deepEqual(nextGoal(c, 'team'), pickGoal({ mode: 'tdm', seq: 3 }));
  assert.deepEqual(nextGoal(null, 'whatever'), pickGoal({ mode: 'duel', seq: 0 }));
});

test('a practice drill is kept once, gives no stars and no match, and brings its stickers', () => {
  const c0 = emptyCareer(), a = applyDrill(c0, DRILL_IDS[0]);
  assert.ok(a.fresh); assert.deepEqual(a.career.drills, { [DRILL_IDS[0]]: 1 });
  assert.equal(a.career.stars, 0); assert.equal(a.career.matches, 0);
  assert.deepEqual(a.stickers, ['drill1']);
  assert.deepEqual(c0.drills, {}, 'the input is left alone');
  const b = applyDrill(a.career, DRILL_IDS[0]);
  assert.ok(!b.fresh); assert.deepEqual(b.stickers, []); assert.deepEqual(b.career, a.career);
  assert.ok(!applyDrill(a.career, 'hacked').fresh);
  let c = a.career, last = [];
  for (const id of DRILL_IDS) { const o = applyDrill(c, id); c = o.career; last = o.stickers; }
  assert.deepEqual(last, ['drillAll']);
  assert.ok(!c.stickers.firstMatch, 'practice is not a match');
  assert.deepEqual(cleanCareer(JSON.stringify(c)), c);
});

test('a match does not hand out the practice stickers, and the book has no double ids', () => {
  const o = applyMatch(emptyCareer(), run({ won: true }));
  assert.ok(!o.stickers.includes('drill1') && !o.stickers.includes('drillAll'));
  assert.equal(new Set(STICKERS.map((s) => s.id)).size, STICKERS.length);
  for (const lang of ['en', 'zh']) for (const s of STICKERS) { assert.ok(CAREER_TEXT[lang]['career.s.' + s.id], lang + ' ' + s.id); assert.ok(CAREER_TEXT[lang]['career.h.' + s.id], lang + ' hint ' + s.id); }
});
