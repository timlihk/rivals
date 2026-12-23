// The two ways out of a finished match that nothing else calls: back to the lobby, and an abort.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

const { TdmEndPart } = await import('../src/mode_tdm_end.js');
const { newLobby } = await import('../src/lobby_state.js');

function part(over = {}) {
  const g = Object.create(TdmEndPart.prototype);
  Object.assign(g, {
    isHost: true, mode: 'tdm', tdm: { over: null },
    lobby: { ...newLobby(), live: true },
    teamCtx: { status: '' },
    hud: { toast(text, ms) { g.toast = { text, ms }; } },
    _lobbySet(lobby) { g.set = lobby; },
    _teamToLobby() { g.toLobby = (g.toLobby || 0) + 1; },
    _lobbyRender() { g.rendered = true; },
    teamStop() { g.stopped = true; },
    ...over,
  });
  return g;
}

test('the host sends the room back to a lobby that is not live; a guest does not', () => {
  const host = part();
  host._tdmBackToLobby();
  assert.equal(host.set.live, false);
  assert.equal(host.toLobby, 1);
  assert.equal(host.stopped, undefined);

  const guest = part({ isHost: false });
  guest._tdmBackToLobby();
  assert.equal(guest.set, undefined);
  assert.equal(guest.toLobby, 1);

  const offline = part({ lobby: null, teamCtx: null });
  offline._tdmBackToLobby();
  assert.equal(offline.stopped, true);
  assert.equal(offline.toLobby, undefined);
});

test('an abort returns to the lobby with a banner, and a duel with no match does not', () => {
  const g = part();
  g._tdmAbort('The host left');
  assert.equal(g.toLobby, 1);
  assert.deepEqual(g.toast, { text: 'The host left', ms: 4000 });
  assert.equal(g.teamCtx.status, 'The host left');
  assert.equal(g.rendered, true);

  const duel = part({ tdm: null, mode: 'duel' });
  duel._tdmAbort('nope');
  assert.equal(duel.toLobby, undefined);
  assert.equal(duel.toast, undefined);
});
