// Every kill medal, the timing edges, and the two-deep queue.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MEDAL, createMedalState, noteAllyHurt, noteForeignKill, noteDeath, noteKill,
  emptyQueue, enqueueMedals, tickQueue,
} from '../src/medal_rules.js';

const kill = (state, over = {}) => noteKill(state, { t: 0, victim: 9, enemy: true, hp: 100, dist: 10, ...over });

function chain(n, gap, over = {}) {
  let state = createMedalState();
  let medals = [];
  for (let i = 0; i < n; i++) {
    const out = kill(state, { t: i * gap, victim: 50 + i, ...over });
    state = out.state;
    medals = out.medals;
  }
  return { state, medals };
}

test('first blood is only the first scoring kill', () => {
  const a = kill(createMedalState());
  assert.ok(a.medals.includes('FIRST_BLOOD'));
  const b = kill(a.state, { t: 10, victim: 8 });
  assert.equal(b.medals.includes('FIRST_BLOOD'), false);
  assert.equal(b.state.medals.FIRST_BLOOD, 1);
});

test('a foreign kill or a death to a player spends first blood; a fall does not', () => {
  let state = noteForeignKill(createMedalState());
  const a = kill(state, { t: 1 });
  assert.equal(a.medals.includes('FIRST_BLOOD'), false);
  state = noteDeath(createMedalState(), { by: 4 });
  assert.equal(kill(state).medals.includes('FIRST_BLOOD'), false);
  state = noteDeath(createMedalState(), { by: 0 });
  assert.ok(kill(state).medals.includes('FIRST_BLOOD'));
});

test('comeback is a kill after 3 or more deaths, and any kill clears the row', () => {
  let state = createMedalState();
  for (let i = 0; i < 2; i++) state = noteDeath(state, { by: 3 });
  assert.equal(kill(state).medals.includes('COMEBACK'), false);
  state = noteDeath(kill(state).state, { by: 3 });
  state = noteDeath(state, { by: 3 });
  state = noteDeath(state, { by: 0 });
  const back = kill(state, { t: 5, victim: 3 });
  assert.ok(back.medals.includes('COMEBACK'));
  assert.equal(back.state.deathsRow, 0);
  const four = [0, 0, 0, 0].reduce((s) => noteDeath(s, { by: 2 }), createMedalState());
  assert.ok(kill(four, { t: 9 }).medals.includes('COMEBACK'));
});

test('multi-kill window is inclusive at 4s and a gap or a death starts again', () => {
  const two = chain(2, MEDAL.WINDOW);
  assert.deepEqual(two.medals.filter((id) => id === 'DOUBLE' || id === 'TRIPLE' || id === 'MULTI'), ['DOUBLE']);
  const justOver = chain(2, MEDAL.WINDOW + 0.0001);
  assert.equal(justOver.medals.includes('DOUBLE'), false);
  assert.equal(justOver.state.chain, 1);
  const three = chain(3, 1);
  assert.ok(three.medals.includes('TRIPLE'));
  assert.equal(three.medals.includes('DOUBLE'), false);
  const four = chain(4, 1);
  assert.ok(four.medals.includes('MULTI'));
  assert.equal(four.medals.includes('TRIPLE'), false);
  const five = chain(5, 1);
  assert.ok(five.medals.includes('MULTI'));
  assert.equal(five.state.medals.MULTI, 2);
  let state = chain(2, 1).state;
  state = noteDeath(state, { by: 7 });
  const after = kill(state, { t: 1.5, victim: 8 });
  assert.equal(after.medals.includes('DOUBLE'), false);
  assert.equal(after.state.chain, 1);
});

test('streak medals fire only at 3, 5 and 8, and a death breaks the streak', () => {
  const got = new Set();
  let state = createMedalState();
  for (let i = 1; i <= 9; i++) {
    const out = kill(state, { t: i * 10, victim: i });
    state = out.state;
    for (const id of out.medals) if (id.startsWith('STREAK')) got.add(i + ':' + id);
  }
  assert.deepEqual([...got], ['3:STREAK_3', '5:STREAK_5', '8:STREAK_8']);
  assert.equal(state.bestStreak, 9);
  state = noteDeath(state, { by: 4 });
  assert.equal(state.streak, 0);
  const again = kill(state, { t: 100, victim: 2 });
  assert.equal(again.state.streak, 1);
  assert.equal(again.state.bestStreak, 9);
  assert.equal(again.medals.some((id) => id.startsWith('STREAK')), false);
});

test('long shot is strictly over 60m and close call is 20hp or less', () => {
  assert.equal(kill(createMedalState(), { dist: 60 }).medals.includes('LONG'), false);
  const far = kill(createMedalState(), { dist: 60.001 });
  assert.ok(far.medals.includes('LONG'));
  assert.ok(far.state.longest > 60);
  assert.equal(kill(createMedalState(), { dist: 0 }).state.longest, 0);
  assert.equal(kill(createMedalState(), { dist: Number.NaN }).medals.includes('LONG'), false);
  assert.equal(kill(createMedalState(), { hp: 20.001 }).medals.includes('CLOSE'), false);
  assert.ok(kill(createMedalState(), { hp: 20 }).medals.includes('CLOSE'));
  assert.ok(kill(createMedalState(), { hp: 0 }).medals.includes('CLOSE'));
  assert.equal(kill(createMedalState(), { hp: Number.NaN }).medals.includes('CLOSE'), false);
});

test('headshot, revenge that sticks, and a fall that does not replace the killer', () => {
  assert.ok(kill(createMedalState(), { head: true }).medals.includes('HEADSHOT'));
  assert.equal(kill(createMedalState(), { head: false }).medals.includes('HEADSHOT'), false);
  let state = noteDeath(createMedalState(), { by: 4 });
  const rev = kill(state, { victim: 4, t: 3 });
  assert.ok(rev.medals.includes('REVENGE'));
  const again = kill(rev.state, { victim: 4, t: 20 });
  assert.ok(again.medals.includes('REVENGE'));
  state = noteDeath(again.state, { by: 0 });
  assert.equal(state.revengeId, 4);
  state = noteDeath(state, { by: 6 });
  assert.equal(state.revengeId, 6);
  assert.equal(kill(state, { victim: 4, t: 30 }).medals.includes('REVENGE'), false);
});

test('saviour is inclusive at 2s and ignores a hurt after the kill', () => {
  let state = noteAllyHurt(createMedalState(), { t: 10, by: 5 });
  assert.ok(kill(state, { t: 12, victim: 5 }).medals.includes('SAVIOUR'));
  assert.equal(kill(state, { t: 12.0001, victim: 5 }).medals.includes('SAVIOUR'), false);
  assert.equal(kill(state, { t: 9.9, victim: 5 }).medals.includes('SAVIOUR'), false);
  const same = noteAllyHurt(state, { t: 10, by: 5 });
  assert.equal(same, state);
  assert.equal(noteAllyHurt(state, { t: 10, by: 0 }), state);
});

test('a team hit changes nothing and the input state is left untouched', () => {
  const state = createMedalState();
  const out = noteKill(state, { enemy: false, t: 1, victim: 2, head: true, dist: 90, hp: 5 });
  assert.equal(out.state, state);
  assert.deepEqual(out.medals, []);
  const scored = kill(state, { head: true });
  assert.equal(state.kills, 0);
  assert.equal(state.medals.HEADSHOT, undefined);
  assert.equal(scored.state.kills, 1);
  assert.ok(scored.medals.indexOf('FIRST_BLOOD') < scored.medals.indexOf('HEADSHOT'));
});

test('the queue shows one then the next, and exactly 1.4s retires the head', () => {
  let q = enqueueMedals(emptyQueue(), ['HEADSHOT', 'LONG']);
  assert.equal(q.items[0].id, 'HEADSHOT');
  assert.equal(q.items[1].id, 'LONG');
  assert.equal(q.items[0].left, MEDAL.SHOW_S);
  const hold = tickQueue(q, 1.399);
  assert.equal(hold.items[0].id, 'HEADSHOT');
  assert.ok(hold.items[0].left > 0);
  const next = tickQueue(q, MEDAL.SHOW_S);
  assert.equal(next.items.length, 1);
  assert.equal(next.items[0].id, 'LONG');
  assert.equal(next.items[0].left, MEDAL.SHOW_S);
  assert.equal(tickQueue(q, 0), q);
  assert.equal(tickQueue(q, -1), q);
  const done = tickQueue(q, MEDAL.SHOW_S * 2);
  assert.equal(done.items.length, 0);
});

test('a full queue keeps the showing medal and replaces the waiting one only when the new one ranks higher', () => {
  let q = enqueueMedals(emptyQueue(), ['CLOSE', 'LONG', 'REVENGE', 'HEADSHOT', 'FIRST_BLOOD']);
  assert.deepEqual(q.items.map((it) => it.id), ['FIRST_BLOOD', 'HEADSHOT']);
  assert.notEqual(q.items[0].token, q.items[1].token);
  const worse = enqueueMedals(q, ['CLOSE']);
  assert.equal(worse, q);
  const better = enqueueMedals(q, ['MULTI']);
  assert.equal(better.items[0].id, 'FIRST_BLOOD');
  assert.equal(better.items[1].id, 'MULTI');
  const same = enqueueMedals(emptyQueue(), []);
  assert.equal(same.items.length, 0);
});

// A remote teammate's health arrives in its state messages with no attacker (src/net_states.js writeBody),
// and this module is never fed health: the only way in is an attributed hurt. So a teammate who lost health
// cannot arm the medal, and the next kill the player happens to score earns nothing.
test('saviour is never awarded without an attacker (no guesswork)', () => {
  const fresh = createMedalState();
  for (const by of [0, -1, 2.5, NaN, Infinity, undefined, null, '', 'x', 'unknown']) {
    assert.equal(noteAllyHurt(fresh, { t: 10, by }), fresh, `by ${String(by)} is not an attribution`);
  }
  assert.deepEqual(fresh.allyHurt, {});
  assert.equal(kill(fresh, { t: 10.1, victim: 5 }).medals.includes('SAVIOUR'), false);
  assert.equal(noteAllyHurt(fresh, { t: NaN, by: 5 }), fresh, 'a hurt needs a time');
  assert.equal(noteAllyHurt(fresh, {}), fresh);
  // an attributed hurt of a different enemy, a hurt after the kill, and a team hit earn nothing
  const hurt = noteAllyHurt(fresh, { t: 10, by: 5 });
  assert.equal(kill(hurt, { t: 11, victim: 6 }).medals.includes('SAVIOUR'), false);
  assert.equal(kill(hurt, { t: 9.9, victim: 5 }).medals.includes('SAVIOUR'), false);
  assert.deepEqual(noteKill(hurt, { t: 11, victim: 5, enemy: false }).medals, []);
  // the latest hurt of the same enemy is the one that counts
  const later = noteAllyHurt(hurt, { t: 11.5, by: 5 });
  assert.equal(later.allyHurt[5], 11.5);
  assert.ok(kill(later, { t: 13.5, victim: 5 }).medals.includes('SAVIOUR'));
  assert.equal(kill(later, { t: 13.6, victim: 5 }).medals.includes('SAVIOUR'), false);
  // a string id from a wire message is read as the integer it names
  assert.equal(noteAllyHurt(fresh, { t: 4, by: '7' }).allyHurt[7], 4);
});
