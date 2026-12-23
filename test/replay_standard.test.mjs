// The standard rule preset with the legacy movement profile (what Standard played until 2026-12-13, selected here
// through the test hook) plays exactly as the release did. The golden
// trace was recorded on the release commit by tools/replay-golden.mjs: the same recorded player inputs drive a
// duel, a team round and a shotgun-against-sniper duel through the game logic here, and every shot (origin and
// direction to the last bit), hit (damage to the last bit), death and network message must match.
// Bit-exact holds on the Node major version that recorded the golden (its metadata 'node'). Another V8 may round a
// Math function differently in the last bit (Node 22 gave one shot origin 1 ulp apart), so on another major the
// numbers are compared to a relative 1e-9 and everything else (event order, kinds, ids, weapons, strings) exactly.
import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { runReplay, SCENES } from './helpers/replay_sim.mjs';
import { setMatchRules, rulesOf } from '../src/rules.js';
import { BOT_HOOKS } from '../src/bot_hooks.js';
import { useLegacyStandardProfile, useDefaultStandardProfile } from './helpers/standard_profile.mjs';

// Pins the legacy movement profile (Standard played it until 2026-12-13); Realistic is unaffected.
useLegacyStandardProfile();
before(() => { BOT_HOOKS.alertRealism = false; });
after(() => { BOT_HOOKS.alertRealism = true; });

const golden = JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('./fixtures/replay_standard.json.gz', import.meta.url))));

const major = (v) => String(v).split('.')[0];
const EXACT = major(golden.node) === major(process.versions.node);
const REL = 1e-9;
const MODE = EXACT ? 'exactly' : `numbers to ${REL} relative, the rest exactly (golden on Node ${golden.node}, running ${process.versions.node})`;

const close = (a, b) => {
  if (typeof a === 'number' && typeof b === 'number') return a === b || Math.abs(a - b) <= REL * Math.max(Math.abs(a), Math.abs(b));
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => close(x, b[i]));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k, i) => k === kb[i] && close(a[k], b[k]));
  }
  return a === b;
};
const same = EXACT ? (a, b) => JSON.stringify(a) === JSON.stringify(b) : close;

const firstDiff = (a, b) => {
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (!same(a[i], b[i])) return { i, release: a[i], branch: b[i] };
  return null;
};

test('replay: the golden records the Node version it was made on', () => {
  assert.match(String(golden.node), /^\d+\.\d+\.\d+$/);
});

for (const name of Object.keys(SCENES)) {
  test(`replay ${name}: the standard preset on the legacy movement profile matches release ${golden.commit} ${MODE}`, () => {
    const g0 = golden.scenarios[name];
    assert.ok(g0, 'golden trace for ' + name);
    const run = runReplay({ scenario: name, inputs: g0.inputs, prepare: (g) => setMatchRules(g, { rp: 'standard' }) });
    const d = firstDiff(g0.trace, run.trace);
    assert.equal(d, null, 'first difference: ' + JSON.stringify(d));
    const kinds = new Set(run.trace.map((e) => e[0]));
    for (const k of ['shot', 'hit', 'death', 'net']) assert.ok(kinds.has(k), name + ' exercises ' + k);
  });
}

test(`replay: an unknown preset id from the wire also plays as standard (legacy movement profile), ${MODE}`, () => {
  const g0 = golden.scenarios.duel;
  const run = runReplay({ scenario: 'duel', inputs: g0.inputs, prepare: (g) => setMatchRules(g, { rp: 'hardcore', rff: true }) });
  assert.equal(firstDiff(g0.trace, run.trace), null);
});

for (const name of ['duel', 'team']) {
  test(`replay ${name} under the realistic preset: bots fight and the round finishes`, () => {
    let rules = null;
    const run = runReplay({ scenario: name, inputs: golden.scenarios[name].inputs, prepare: (g) => { rules = setMatchRules(g, { rp: 'realistic' }); } });
    assert.equal(rules.id, 'realistic');
    const n = (k) => run.trace.filter((e) => e[0] === k).length;
    assert.ok(n('shot') > 50, 'shots fired ' + n('shot'));
    assert.ok(n('hit') > 3, 'hits landed ' + n('hit'));
    assert.ok(n('death') >= 1, 'someone died ' + n('death'));
    for (const e of run.trace) if (e[0] === 'hit') assert.ok(Number.isFinite(e[6]) && e[6] > 0, 'finite damage');
    assert.notEqual(JSON.stringify(run.trace), JSON.stringify(golden.scenarios[name].trace), 'the preset changes play');
    assert.equal(rulesOf({ matchRules: rules }).id, 'realistic');
  });
}

describe('replay on the default (natural) Standard profile', () => {
  useDefaultStandardProfile();
  before(() => { BOT_HOOKS.alertRealism = true; });
  after(() => { BOT_HOOKS.alertRealism = false; });
  test('replay: an unknown preset id from the wire plays exactly as standard on the natural profile too', () => {
    const inputs = golden.scenarios.duel.inputs;
    const std = runReplay({ scenario: 'duel', inputs, prepare: (g) => setMatchRules(g, { rp: 'standard' }) });
    const unknown = runReplay({ scenario: 'duel', inputs, prepare: (g) => setMatchRules(g, { rp: 'hardcore', rff: true }) });
    assert.equal(JSON.stringify(unknown.trace), JSON.stringify(std.trace));
    assert.notEqual(JSON.stringify(std.trace), JSON.stringify(golden.scenarios.duel.trace), 'natural movement changes play');
  });

  for (const name of ['duel', 'team']) {
    test(`replay ${name} under the standard preset on the natural profile: bots fight and the round finishes`, () => {
      const run = runReplay({ scenario: name, inputs: golden.scenarios[name].inputs, prepare: (g) => setMatchRules(g, { rp: 'standard' }) });
      const n = (k) => run.trace.filter((e) => e[0] === k).length;
      assert.ok(n('shot') > 50, 'shots fired ' + n('shot'));
      assert.ok(n('hit') > 3, 'hits landed ' + n('hit'));
      assert.ok(n('death') >= 1, 'someone died ' + n('death'));
      for (const e of run.trace) if (e[0] === 'hit') assert.ok(Number.isFinite(e[6]) && e[6] > 0, 'finite damage');
    });
  }
});
