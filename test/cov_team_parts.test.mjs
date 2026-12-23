// Unit tests for src/team_parts.js: team/hold/lobby composition and override precedence.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mixTeam } from '../src/team_parts.js';
import { HoldPart } from '../src/mode_hold.js';
import { CoopPart } from '../src/mode_coop.js';
import { CtfPart } from '../src/mode_ctf.js';
import { TdmScorePart } from '../src/mode_tdm_score.js';
import { TdmDebugPart } from '../src/mode_tdm_debug.js';
import { TeamLobbyPart } from '../src/lobby_team.js';

test('mixTeam attaches all expected team, hold, debug and lobby methods', () => {
  class FakeGame {
    constructor() { this.base = true; }
    existing() { return 'base'; }
  }
  mixTeam(FakeGame);

  const proto = FakeGame.prototype;
  assert.equal(proto.constructor, FakeGame);
  assert.equal(new FakeGame().existing(), 'base');

  // Representative methods from each mixed part
  for (const name of [
    'teamStart',
    'teamStop',
    'teamDebug',
    'tdmTestScore',
    '_holdBegin',
    '_holdOffers',
    'teamHost',
    'teamJoin',
    'teamOffline',
    'teamLeave',
    '_onLobbyMsg',
  ]) {
    assert.equal(typeof proto[name], 'function', `expected ${name} on prototype`);
  }
});

test('mixTeam gives HoldPart, CtfPart, then CoopPart, precedence over TdmScorePart on shared hooks', () => {
  class FakeGame {}
  mixTeam(FakeGame);

  // CoopPart is mixed last: its hook wins and hands every mode but 'coop' to CtfPart's, which hands on to Hold's
  assert.equal(FakeGame.prototype._tdmScore, CoopPart.prototype._tdmScore);
  assert.notEqual(CtfPart.prototype._tdmScore, HoldPart.prototype._tdmScore);
  assert.notEqual(HoldPart.prototype._tdmScore, TdmScorePart.prototype._tdmScore);
  assert.equal(FakeGame.prototype.teamDebug, TdmDebugPart.prototype.teamDebug);
  assert.equal(FakeGame.prototype.teamHost, TeamLobbyPart.prototype.teamHost);
});

test('mixTeam overrides duel methods with the same name when applied after them', () => {
  class FakeGame {
    teamStop() { return 'duel-stub'; }
  }
  mixTeam(FakeGame);
  assert.notEqual(FakeGame.prototype.teamStop, undefined);
  assert.notEqual(FakeGame.prototype.teamStop.toString().includes('duel-stub'), true);
});
