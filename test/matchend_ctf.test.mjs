// The match-end screen for Capture the Flag (src/matchend_ctf.js): captures, returns and
// carrier kills counted on the host from the rules' own events and kills, carried in the existing 'mx' row,
// shown as CTF columns, and used by the Flag Runner award; no number that the match did not produce.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, step, FLAG } from '../src/ctf_rules.js';
import { CTF } from '../src/config_ctf.js';
import { newCtfTally, tallyCtfEvents, tallyCarrierKill, carriesFlag, ctfBoard, ctfRow } from '../src/matchend_ctf.js';
import { packExtraRows, cleanExtraRows, extraById } from '../src/matchend_net.js';
import { mergeTeamRow } from '../src/matchend_rows.js';
import { pickAwards } from '../src/matchend_awards.js';
import { evaluatePersonalBest, emptyPersonalBests } from '../src/matchend_pb.js';
import { setMatchendLang, mt, MATCHEND_TEXT } from '../src/matchend_text.js';

const bases = [[-30, 0, 0], [30, 0, 0]];
const at = (id, team, x, alive = true) => ({ id, team, alive, can: true, x, y: 0, z: 0 });
const tick = (st, inputs, tally) => { step(st, inputs, CTF.step); return tallyCtfEvents(tally, st); };

test('captures and touch returns are counted per player from the rules events; the timer return is nobody\'s', () => {
  const st = createState({ bases, rules: { caps: 3, dur: 600 } });
  let tally = newCtfTally();
  // blue 1 takes the red flag and carries it home: one capture for 1
  tally = tick(st, [at(1, 0, 30), at(2, 1, 0)], tally);
  assert.equal(st.flags[1].s, FLAG.carried);
  tally = tick(st, [at(1, 0, -30), at(2, 1, 0)], tally);
  assert.equal(st.score[0], 1);
  assert.deepEqual(tally.cap, { 1: 1 });
  // red 2 takes the blue flag, dies away from home; red's own player cannot return it, blue 3 returns it by touch
  tally = tick(st, [at(1, 0, 0), at(2, 1, -30), at(3, 0, 10)], tally);
  tally = tick(st, [at(1, 0, 0), at(2, 1, 5, false), at(3, 0, 10)], tally);
  assert.equal(st.flags[0].s, FLAG.dropped);
  tally = tick(st, [at(1, 0, 0), at(3, 0, st.flags[0].x)], tally);
  assert.equal(st.flags[0].s, FLAG.home);
  assert.deepEqual(tally.ret, { 3: 1 });
  // a flag that goes home on the timer gives nobody a return
  tally = tick(st, [at(1, 0, 30), at(2, 1, 0)], tally);
  tally = tick(st, [at(1, 0, 20, false), at(2, 1, 0)], tally);
  assert.equal(st.flags[1].s, FLAG.dropped);
  st.us = st.flags[1].back;
  tally = tick(st, [at(2, 1, 0)], tally);
  assert.equal(st.flags[1].s, FLAG.home);
  assert.deepEqual(tally.ret, { 3: 1 });
});

test('a carrier kill counts only when the victim carried a flag and the killer was an enemy', () => {
  const st = createState({ bases, rules: {} });
  step(st, [at(1, 0, 30)], CTF.step);
  assert.ok(carriesFlag(st, 1) && !carriesFlag(st, 2) && !carriesFlag(st, 0));
  let tally = newCtfTally();
  tally = tallyCarrierKill(tally, st, { v: 1, s: 2 }, true);
  tally = tallyCarrierKill(tally, st, { v: 1, s: 4 }, false); // a teammate (friendly fire): no credit
  tally = tallyCarrierKill(tally, st, { v: 1, s: 1 }, true);  // own blast: no credit
  tally = tallyCarrierKill(tally, st, { v: 5, s: 2 }, true);  // not a carrier
  tally = tallyCarrierKill(tally, st, { v: 1, s: 0 }, true);  // a fall
  assert.deepEqual(tally.ck, { 2: 1 });
});

test('the numbers ride the existing mx row (Hold slots) and come back as CTF columns', () => {
  const tally = { cap: { 1: 2 }, ret: { 3: 1 }, ck: { 2: 4, 1: 1 } };
  const mx = packExtraRows({ ids: [1, 2, 3], tracker: null, holdBoard: ctfBoard(tally) });
  assert.deepEqual(cleanExtraRows(mx), mx, 'the row passes the existing wire check unchanged');
  const ex = extraById(mx);
  const row = ctfRow(mergeTeamRow({ id: 1, name: 'A', team: 0, k: 3, d: 1 }, {}, ex));
  assert.equal(row.cap, 2); assert.equal(row.ret, 0); assert.equal(row.ck, 1);
  const row2 = ctfRow(mergeTeamRow({ id: 2, name: 'B', team: 1, k: 1, d: 2 }, {}, ex));
  assert.equal(row2.ck, 4); assert.equal(row2.cap, 0);
  assert.equal(ctfBoard(null), null);
});

test('Flag Runner goes to the objective leader; nobody gets it in a match with no flag play', () => {
  setMatchendLang('en');
  const rows = [
    { id: 1, name: 'A', team: 0, k: 9, d: 2, cap: 0, def: 0, holdS: 0, shots: 30, hits: 10 },
    { id: 2, name: 'B', team: 0, k: 1, d: 5, cap: 2, def: 1, holdS: 0, shots: 10, hits: 3 },
    { id: 3, name: 'C', team: 1, k: 2, d: 3, cap: 0, def: 0, holdS: 3, shots: 10, hits: 4, bot: true },
  ];
  const { awards } = pickAwards(rows, { mode: 'ctf', localId: 1 });
  const fr = awards.find((a) => a.id === 'flagRunner');
  assert.ok(fr, 'Flag Runner is awarded');
  assert.equal(fr.playerId, 2);
  assert.match(fr.proof, /Captures 2 · returns 1 · carrier kills 0/);
  const none = pickAwards(rows.map((r) => ({ ...r, cap: 0, def: 0, holdS: 0 })), { mode: 'ctf', localId: 1 }).awards;
  assert.ok(!none.some((a) => a.title === mt('aw_flagRunner')));
  const tdm = pickAwards(rows, { mode: 'tdm', localId: 1 }).awards;
  assert.ok(!tdm.some((a) => a.title === mt('aw_flagRunner')), 'only in Capture the Flag');
  setMatchendLang(null);
});

test('personal bests keep a Capture the Flag bucket; the CTF words exist in both languages', () => {
  const res = evaluatePersonalBest(emptyPersonalBests(), { k: 3, dmg: 200 }, { mode: 'ctf', lang: 'zh' });
  assert.equal(res.nextPb.byMode.ctf.matches, 1);
  assert.equal(res.nextPb.byMode.tdm.matches, 0);
  assert.match(res.highlight.text, /夺旗/);
  for (const k of ['modeCtf', 'colFlagCap', 'colFlagRet', 'colCarrierKill', 'aw_flagRunner', 'proof_flagRunner', 'proof_teamSpiritCtf']) {
    assert.ok(MATCHEND_TEXT.en[k] && MATCHEND_TEXT.zh[k], k);
  }
  assert.equal(mt('modeCtf', null, 'zh'), '夺旗');
});
