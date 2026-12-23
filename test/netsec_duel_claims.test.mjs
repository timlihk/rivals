// Duel round authority (net_game.js _mpDead): the host decides every round. A guest's 'kill' ("I killed the
// host") only repeats what the host already saw when its own player died (mode_duel.js onPlayerDeath ends the
// round there), so it must never end a round while the host's player is alive. Before the fix any guest could
// send { t: 'kill' } and win every round.
import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const { NetGamePart } = await import('../src/net_game.js');

function duelHost({ alive = true } = {}) {
  const ends = [], sent = [];
  const g = Object.assign(new NetGamePart(), {
    mode: 'duel', state: 'live', round: 3, mp: { role: 'host' },
    player: { alive }, endRound: (w, info) => ends.push(w), net: { send: (m) => sent.push(m) },
  });
  return { g, ends, sent };
}

test('a guest cannot end a live round by claiming it killed the host', () => {
  const { g, ends, sent } = duelHost({ alive: true });
  g._mpDead({ t: 'kill', v: 1, s: 2, r: 3, ts: 1, info: { weapon: 'sniper', head: true } });
  assert.deepEqual(ends, []);
  assert.deepEqual(sent, []);
});

test('a guest kill report after the host really died still agrees with the host', () => {
  const { g, ends } = duelHost({ alive: false });
  g._mpDead({ t: 'kill', v: 1, s: 2, r: 3, ts: 1 });
  assert.deepEqual(ends, ['bot']);
});

test('a guest reporting its own death ends the round for the host', () => {
  const { g, ends, sent } = duelHost({ alive: true });
  g._mpDead({ t: 'dead', v: 2, s: 1, r: 3, ts: 1 });
  assert.deepEqual(ends, ['player']);
  assert.equal(sent[0].w, 'host');
});
