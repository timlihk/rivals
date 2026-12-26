import test from 'node:test';
import assert from 'node:assert/strict';
import { DIFFICULTY } from '../src/config.js';
import { RULE_PRESETS, REAL_BOT_DMG } from '../src/config_rules.js';
import { matchRules, setMatchRules, botDamageScale } from '../src/rules.js';
import { botDmgMul } from '../src/bot_rules.js';
import { Roster } from '../src/combatants.js';

test('Realistic bot damage: ROOKIE 0.55, VETERAN 0.75, ELITE 1.0 (design decision 2026-12-09)', () => {
  assert.deepEqual({ ...REAL_BOT_DMG }, { trainee: 0.4, easy: 0.55, normal: 0.75, hard: 1 });
  const real = { matchRules: matchRules('realistic') };
  for (const [k, v] of Object.entries(REAL_BOT_DMG)) {
    assert.equal(botDmgMul(real, DIFFICULTY[k]), v, k);
    assert.equal(botDmgMul(real, { ...DIFFICULTY[k] }), v, k + ' (a copy that kept its label)');
  }
  assert.equal(botDmgMul({ matchRules: matchRules('realistic', true) }, DIFFICULTY.easy), 0.55, 'reflected friendly fire keeps the table');
});

test('Standard bot damage is the difficulty discount, unchanged', () => {
  assert.equal(RULE_PRESETS.standard.botDmgMul, null);
  for (const k of Object.keys(DIFFICULTY)) {
    assert.equal(botDmgMul({}, DIFFICULTY[k]), DIFFICULTY[k].dmgMul, k);
    assert.equal(botDmgMul({ matchRules: matchRules('standard') }, DIFFICULTY[k]), DIFFICULTY[k].dmgMul, k);
  }
  assert.equal(botDamageScale(null, undefined), 1);
});

test('Roster.dmgMul follows the preset for bots and stays 1 for humans', () => {
  const R = new Roster(); R.reset(1);
  R.add({ id: 100, team: 1, kind: 'bot', owner: 1, ent: { diff: DIFFICULTY.easy } });
  R.add({ id: 101, team: 1, kind: 'bot', owner: 1, ent: { diff: DIFFICULTY.hard } });
  R.add({ id: 1, team: 0, kind: 'local', owner: 1, ent: {} });
  assert.equal(R.dmgMul(100), DIFFICULTY.easy.dmgMul);
  assert.equal(R.dmgMul(1), 1);
  setMatchRules({ roster: R }, { rp: 'realistic' });
  assert.equal(R.dmgMul(100), 0.55);
  assert.equal(R.dmgMul(101), 1);
  assert.equal(R.dmgMul(1), 1);
  assert.equal(R.dmgMul(999), 1, 'an unknown shooter');
});
