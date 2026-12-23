// Regression tests for network trust & validation defects found during release 2026-12-09zc bughunt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LobbyPart, BUILD } from '../src/lobby.js';
import { maxDamage } from '../src/net_validate.js';
import { NetSync } from '../src/net_sync.js';
import { SnapBuffer } from '../src/net_interp.js';
import { Roster } from '../src/combatants.js';
import { NET } from '../src/config_net.js';
import { RULE_PRESETS } from '../src/config_rules.js';
import { matchRules } from '../src/rules.js';

function makeRealisticNetSync(rules) {
  const R = new Roster();
  R.reset(1);
  const ent1 = { life: 1, alive: true, hp: 100, protectedUntil: 0, snaps: new SnapBuffer(NET), view: {} };
  const ent2 = { life: 1, alive: true, hp: 100, protectedUntil: 0, snaps: new SnapBuffer(NET), view: {} };
  R.add({ id: 1, team: 0, kind: 'local', owner: 1, name: 'ME', ent: ent1 });
  R.add({ id: 2, team: 1, kind: 'remote', owner: 2, name: 'FOE', ent: ent2 });
  const game = {
    net: { ping: 20, peer: {}, clock: { offset: 0, n: 5 }, serverNow: () => 1_000_000, measure() {} },
    roster: R,
    hud: { setNet() {} },
    mode: 'tdm',
    state: 'live',
    round: 1,
    time: 10,
    mp: true,
    matchRules: rules,
  };
  return { ns: new NetSync(game), local: R.get(1) };
}

test('Defect 1: maxDamage and NetSync.acceptHit respect Realistic preset damage table', () => {
  // Standard preset caps remain untouched
  assert.ok(maxDamage('ar', false) < 100, 'standard AR maxDamage stays below 100');
  assert.ok(maxDamage('minigun', false) < 40, 'standard minigun maxDamage stays below 40');

  // Realistic preset caps follow the Realistic table (src/config_rules.js REAL_DAMAGE): the best zone of every
  // weapon there must be accepted, whatever its numbers are tuned to.
  const real = RULE_PRESETS.realistic, table = real.damage;
  const headshot = (w) => Math.round(table[w].dmg * Math.max(1, table[w].head) * 10) / 10; // sent rounded to 0.1
  for (const w of ['ar', 'minigun', 'm82']) {
    assert.ok(maxDamage(w, false, real) >= headshot(w), `realistic ${w} accepts its ${headshot(w)} headshot`);
  }
  assert.equal(maxDamage('__proto__', false, real), 0, 'prototype keys still return 0');
  assert.equal(maxDamage('toString', false, real), 0, 'Object.prototype keys still return 0');

  const realSync = makeRealisticNetSync(matchRules('realistic'));
  const hit = (sync, w, dmg, head) => sync.ns.acceptHit({ v: 1, s: 2, l: 1, dmg, w, head, lethal: false, ts: 1_000_000 }, sync.local);
  assert.equal(hit(realSync, 'ar', headshot('ar'), true), true, 'realistic match accepts an AR headshot from the table');
  assert.equal(hit(realSync, 'minigun', table.minigun.dmg, false), true, 'realistic match accepts a minigun body hit from the table');
  const overCap = Math.ceil(maxDamage('ar', false, real)) + 1;
  assert.equal(hit(realSync, 'ar', overCap, true), false, 'realistic match still refuses fabricated AR damage above the realistic cap');

  // Standard match still refuses realistic-level AR hits
  const stdSync = makeRealisticNetSync(matchRules('standard'));
  assert.ok(headshot('ar') > maxDamage('ar', false), 'a realistic AR headshot is above the standard cap');
  assert.equal(hit(stdSync, 'ar', headshot('ar'), true), false, 'standard match refuses a realistic AR headshot');
});

test('Defect 11: a duel peer with an old revision is refused, a same-revision peer is accepted', () => {
  const sent = []; const notes = [];
  const peer = Object.create(LobbyPart.prototype);
  Object.assign(peer, {
    teamCtx: null,
    net: { peer: true, other: 2, send: (message) => sent.push(message) },
    hud: { setLan: (line) => notes.push(line), toast: (line) => notes.push(line) },
  });
  const oldRevision = BUILD === 'dev' ? '0000-0000-combat1-m5-r1' : BUILD.replace(/r\d+$/, 'r1');
  peer._verTries = 1;
  peer._peerVer = oldRevision;
  peer._verCheck();
  assert.match(notes[0], /Different game versions/, 'an old-revision peer is refused');
  assert.equal(peer._startPending, false, 'a refused peer cannot start a pending match');

  notes.length = 0;
  const accepted = Object.create(LobbyPart.prototype);
  Object.assign(accepted, {
    teamCtx: null,
    net: { peer: true, other: 2, send: (message) => sent.push(message) },
    hud: { setLan: (line) => notes.push(line), toast: (line) => notes.push(line) },
  });
  accepted._verTries = 1;
  accepted._peerVer = BUILD;
  accepted._verCheck(true);
  assert.equal(notes.length, 0, 'a same-revision peer is accepted without a mismatch message');
});
