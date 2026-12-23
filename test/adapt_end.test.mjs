// The host's adaptive-bots offer on the team end screen (src/mode_tdm_end.js with src/adapt_diff.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

const { TdmEndPart } = await import('../src/mode_tdm_end.js');
const { newLobby, withMember } = await import('../src/lobby_state.js');

// a host with the humans on blue (lobby with bots), and a finished match with score k
function host(over = {}) {
  const g = Object.create(TdmEndPart.prototype);
  const lobby = withMember(newLobby({ map: 'pier' }), { id: 1, ver: 'B' });
  Object.assign(g, {
    isHost: true, mode: 'tdm', teamCtx: { online: false }, lobby,
    roster: { list: [{ team: 0, kind: 'local' }, ...lobby.bots.map((b) => ({ team: b.team, kind: 'bot' }))] },
    _lobbySet(l) { g.lobby = l; },
    _tdmEndScreen() { g.redrawn = (g.redrawn || 0) + 1; },
    ...over,
  });
  return g;
}
const finish = (g, k, kills = 25) => { g.tdm = { score: { k }, rules: { kills }, over: { win: 0 } }; g._adaptRecord(); return g._adaptView(); };

test('two one-sided losses in a row offer "Make bots easier"; the press moves the red bots one level', () => {
  const g = host();
  assert.equal(finish(g, [3, 25]), null, 'one match is not enough');
  const v = finish(g, [4, 25]);
  assert.equal(v.label, 'Make bots easier');
  assert.match(v.note, /Red bots: VETERAN → ROOKIE/);
  assert.equal(g.lobby.diff[1], 'normal', 'nothing changes without the press');
  v.onPress();
  assert.equal(g.lobby.diff[1], 'easy');
  assert.ok(g.lobby.bots.filter((b) => b.team === 1).every((b) => b.diff === 'easy'));
  assert.equal(g.lobby.diff[0], 'normal', 'the humans side bots stay');
  assert.equal(g.redrawn, 1);
  assert.equal(g._adaptView().done, true);
  assert.equal(finish(g, [5, 25]), null, 'the streak started over after the press');
});

test('two big wins offer "Make bots harder"; a close match, a mixed match or a guest gets nothing', () => {
  const g = host();
  finish(g, [25, 6]);
  assert.equal(finish(g, [25, 10]).label, 'Make bots harder');
  const c = host();
  finish(c, [25, 6]);
  assert.equal(finish(c, [25, 20]), null, 'a close match resets');
  const mixed = host({ roster: { list: [{ team: 0, kind: 'local' }, { team: 1, kind: 'remote' }, { team: 1, kind: 'bot' }] } });
  finish(mixed, [25, 2]);
  assert.equal(finish(mixed, [25, 2]), null, 'humans on both sides');
  const guest = host({ isHost: false });
  assert.equal(guest._adaptView(), null);
  const hold = host({ mode: 'hold' });
  finish(hold, [150, 10]);
  assert.equal(finish(hold, [150, 10]), null, 'Hold is scored in points, not kills');
});
