// Rule presets (src/config_rules.js, src/rules.js): validation and fallback, the options' round trip host -> guest,
// late joiner and reconnect, the HUD flags, the respawn delay, reflected friendly fire and the AI damage scale.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanRuleId, matchRules, setMatchRules, rulesOf, wireRules, settingsRules, respawnDelay, reflectFF, STANDARD } from '../src/rules.js';
import { RULE_IDS, RULE_PRESETS, AMMO_PEEK } from '../src/config_rules.js';
import { cleanMsg } from '../src/net_validate.js';
import { cleanRules, cleanLobbyMsg } from '../src/net_validate_lobby.js';
import { normRules } from '../src/tdm_rules.js';
import { newLobby, applySet, lobbyMessage } from '../src/lobby_state.js';
import { readSettings } from '../src/settings_load.js';
import { crosshairShown, ammoShown, tagRange } from '../src/hud_rules.js';
import { Roster } from '../src/combatants.js';
import { TEAM } from '../src/config_team.js';
import { botDmgMul } from '../src/bot_rules.js';

const src = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');

test('preset ids: known ids pass, anything else falls back to standard', () => {
  assert.deepEqual(RULE_IDS, ['standard', 'realistic']);
  for (const id of RULE_IDS) assert.equal(cleanRuleId(id), id);
  for (const bad of [undefined, null, '', 'REALISTIC', 'hardcore', 'toString', '__proto__', 'constructor', 1, true, {}, ['realistic']])
    assert.equal(cleanRuleId(bad), 'standard', String(bad));
  assert.equal(matchRules('nope', true), STANDARD);
  assert.equal(matchRules('standard', true).reflectFF, false, 'friendly fire reflection exists only under a non-standard preset');
  assert.equal(matchRules('realistic').reflectFF, false, 'reflection defaults off');
  assert.equal(matchRules('realistic', true).reflectFF, true);
  assert.equal(matchRules('realistic', 'yes').reflectFF, false);
  assert.ok(Object.isFrozen(matchRules('realistic', true)) && Object.isFrozen(RULE_PRESETS.realistic));
  assert.equal(rulesOf(undefined), STANDARD);
  assert.equal(rulesOf({}), STANDARD);
});

test('standard adds nothing to the wire; realistic adds rp (and rff only when on)', () => {
  assert.deepEqual(wireRules({}), {});
  assert.deepEqual(wireRules({ rp: 'standard', rff: true }), {});
  assert.deepEqual(wireRules({ rp: 'bogus', rff: true }), {});
  assert.deepEqual(wireRules({ rp: 'realistic' }), { rp: 'realistic' });
  assert.deepEqual(wireRules({ rp: 'realistic', rff: true }), { rp: 'realistic', rff: true });
  assert.deepEqual(settingsRules({ rules: 'realistic', rulesFF: false }), { rp: 'realistic' });
  assert.deepEqual(settingsRules(undefined), {});
});

test('the host\'s choice is remembered locally and a bad saved value falls back', () => {
  const d = { map: 'pier', rules: 'standard', rulesFF: false };
  assert.equal(readSettings(d, JSON.stringify({ rules: 'realistic', rulesFF: true })).rules, 'realistic');
  assert.equal(readSettings(d, JSON.stringify({ rules: 'realistic', rulesFF: true })).rulesFF, true);
  assert.equal(readSettings(d, JSON.stringify({ rules: 'arcade', rulesFF: 'true' })).rules, 'standard');
  assert.equal(readSettings(d, JSON.stringify({ rules: 'arcade', rulesFF: 'true' })).rulesFF, false);
  assert.equal(readSettings(d, '{broken').rules, 'standard');
});

test('duel: host start -> guest, and the reconnect snapshot carries the same fields', () => {
  const host = { map: 'pier', wx: 'rain', ws: 7, ...settingsRules({ rules: 'realistic' }) };
  const msg = cleanMsg({ t: 'start', id: 3, map: host.map, wx: host.wx, ws: host.ws, ts: 1, ...wireRules(host) });
  assert.ok(msg, 'the start message validates');
  const guest = { rp: cleanRuleId(msg.rp) };
  assert.equal(setMatchRules({}, guest).id, 'realistic');
  const std = cleanMsg({ t: 'start', id: 3, map: 'pier', ts: 1, ...wireRules({ rp: 'standard' }) });
  assert.equal(std.rp, undefined, 'standard start has no rp');
  assert.equal(setMatchRules({}, { rp: cleanRuleId(std.rp) }).id, 'standard');
  const forged = cleanMsg({ t: 'start', id: 3, map: 'pier', ts: 1, rp: 'godmode' });
  assert.equal(cleanRuleId(forged && forged.rp), 'standard', 'unknown id from the wire plays standard');
  // the host's start and the reconnect snapshot both spread wireRules(mp); the guest reads d.rp
  assert.match(src('main.js'), /t: 'start'[^\n]*\.\.\.wireRules\(mp\)/);
  assert.match(src('lobby_recovery.js'), /t: 'start'[^\n]*\.\.\.wireRules\(g\.mp\)/);
  assert.match(src('net_game.js'), /rp: cleanRuleId\(d\.rp\)/);
});

test('team: lobby -> guest, start -> late joiner / resume, host edits', () => {
  let lobby = newLobby({ map: 'pier', ...settingsRules({ rules: 'realistic', rulesFF: true }) });
  assert.equal(lobby.rules.rp, 'realistic'); assert.equal(lobby.rules.rff, true);
  const seen = cleanLobbyMsg(JSON.parse(JSON.stringify(lobbyMessage(lobby))), 1, 1);
  assert.equal(seen.rules.rp, 'realistic'); assert.equal(seen.rules.rff, true);
  // the late joiner / reconnect gets the team 'start' with the same rules object
  const start = cleanMsg({ t: 'start', mode: 'tdm', id: 2, map: 'pier', ts: 1, rules: lobby.rules, roster: [{ id: 1, n: 'A', team: 0 }] });
  const r = cleanRules(start.rules);
  assert.equal(setMatchRules({}, r).id, 'realistic');
  assert.equal(setMatchRules({ mode: 'tdm' }, r).reflectFF, true);
  lobby = applySet(lobby, 'rff', false);
  assert.equal(lobby.rules.rff, undefined);
  lobby = applySet(lobby, 'rp', 'standard');
  assert.equal(lobby.rules.rp, undefined, 'standard lobby rules carry no preset fields');
  assert.deepEqual(Object.keys(newLobby({ map: 'pier' }).rules).sort(), Object.keys(normRules({})).sort());
  assert.equal(cleanRules({ ...normRules({}), rp: 'what' }).rp, undefined);
  lobby = applySet(lobby, 'rp', 'xyz');
  assert.equal(lobby.rules.rp, undefined);
});

test('HUD flags: standard shows everything; realistic hides the listed aids', () => {
  const S = RULE_PRESETS.standard.hud, R = RULE_PRESETS.realistic.hud;
  for (const k of ['numbers', 'markers', 'medals', 'foeHealth', 'minimapEnemies', 'seek', 'enemyTags']) { assert.equal(S[k], true, k); assert.equal(R[k], false, k); }
  const live = { ads: 0, alive: true, roundEnd: false, throwing: false };
  assert.equal(crosshairShown(S, live), true);
  assert.equal(crosshairShown(R, live), false);
  assert.equal(crosshairShown(R, { ...live, throwing: true }), true, 'a throwable shows the arc crosshair');
  assert.equal(ammoShown(S, { now: 100, peekAt: -1e9 }), true);
  assert.equal(ammoShown(R, { now: 100, peekAt: 99 }), true);
  assert.equal(ammoShown(R, { now: 100, peekAt: 100 - AMMO_PEEK - 0.01 }), false);
  assert.equal(ammoShown(R, { now: 100, peekAt: 0, reloading: true }), true);
  assert.equal(tagRange(S, 60), 60); assert.equal(tagRange(R, 60), 25);
});

test('respawn: realistic waits 60% of the standard delay', () => {
  assert.equal(respawnDelay({}), TEAM.respawn);
  assert.equal(respawnDelay({ matchRules: matchRules('standard') }), TEAM.respawn);
  assert.ok(Math.abs(respawnDelay({ matchRules: matchRules('realistic') }) - 0.6 * TEAM.respawn) < 1e-12);
});

test('AI damage: a difficulty outside the Realistic table keeps its discount in standard and deals full damage in realistic', () => {
  const D = { dmgMul: 0.55 };
  assert.equal(botDmgMul({}, D), 0.55);
  assert.equal(botDmgMul({ matchRules: matchRules('realistic') }, D), 1);
  const R = new Roster(); R.reset(1);
  R.add({ id: 100, team: 1, kind: 'bot', owner: 1, ent: { diff: D } });
  assert.equal(R.dmgMul(100), 0.55);
  setMatchRules({ roster: R }, { rp: 'realistic' });
  assert.equal(R.dmgMul(100), 1);
});

test('reflected friendly fire: off by default, never in a duel, a teammate\'s round hurts the shooter', async () => {
  assert.equal(reflectFF({ mode: 'tdm' }), false);
  assert.equal(reflectFF({ mode: 'tdm', matchRules: matchRules('realistic') }), false);
  assert.equal(reflectFF({ mode: 'duel', matchRules: matchRules('realistic', true) }), false);
  assert.equal(reflectFF({ mode: 'hold', matchRules: matchRules('realistic', true) }), true);
  await import('./helpers/bot_sim.mjs'); // stubs the embedded assets ballistics.js pulls in
  const { Ballistics } = await import('../src/ballistics.js');
  const calls = [];
  const game = { mode: 'tdm', myId: 1, state: 'live', matchRules: matchRules('realistic', true),
    roster: { hostile: (a, b) => a === 1 && b === 9 }, hit: (...a) => calls.push(a), arsenal: { hits: 0, heads: 0, dealt: 0 } };
  const self = { game, _flesh() {}, _reflect: Ballistics.prototype._reflect };
  const round = () => ({ def: { id: 'm4a1', dmg: 34, head: 2, limb: 0.6 }, dist: 10, frac: 1, dmgMul: 1, owner: 1, on: true });
  const point = { x: 1, y: 1, z: 1 };
  Ballistics.prototype._hit.call(self, round(), { c: { id: 5, kind: 'bot', ent: { alive: true } }, zone: 'body', t: 0, point }, 0, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 1, 'the shooter is the victim'); assert.equal(calls[0][5], 1);
  assert.deepEqual(calls[0][6], { reflected: true });
  assert.equal(calls[0][1], 56, 'realistic M4A1 body damage');
  game.matchRules = matchRules('realistic');
  game.roster.ff = false;
  Ballistics.prototype._hit.call(self, round(), { c: { id: 5, kind: 'bot', ent: { alive: true } }, zone: 'body', t: 0, point }, 0, 1);
  assert.equal(calls[1][0], 5, 'off: the old path (the roster ray already skips teammates when friendly fire is off)');
  // the beam and the knife go through the same check
  assert.match(src('weapons.js'), /reflectFF\(g\) && !g\.roster\.hostile\(g\.myId, best\.c\.id, false\)/);
  assert.match(src('weapons.js'), /bh && reflect && !R\.hostile\(g\.myId, bh\.c\.id, false\)/);
});

test('bots already hold fire when a teammate is in the line of fire', () => {
  assert.match(src('bot_team_math.js'), /teammate's chest within r of the line of fire/);
  assert.match(src('bot_aim.js'), /laneClear|teammate/);
});
