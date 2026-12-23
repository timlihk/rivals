// Team play: a combatant's owner reports its deaths ('kill' { v, s, l }). Nothing bounded how often, and each
// report with a new life l added a key the host's score state copies on every kill (tdm_rules.js applyKill) and
// made the host broadcast a fresh 'sc'. A guest spamming its own deaths at the relay's 256 messages/s froze the
// host and drove the host's own socket into the relay's rate cut. A combatant cannot die more often than its
// respawn allows, so reports closer together than NET_LIMITS.deathGapMs are dropped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Roster } from '../src/combatants.js';
import { NetGamePart } from '../src/net_game.js';
import { NET_LIMITS } from '../src/config_net.js';
import { TEAM } from '../src/config_team.js';
import { gapOk } from '../src/net_rate.js';

function host(clock) {
  const R = new Roster();
  R.reset(1);
  const ent = { life: 1, alive: true, remote: true, die() { this.alive = false; }, _pushFrom: () => null };
  R.add({ id: 1, team: 0, kind: 'local', owner: 1, name: 'ME', ent: { life: 1, alive: true } });
  R.add({ id: 2, team: 1, kind: 'remote', owner: 2, name: 'BEN', ent });
  const events = [];
  const g = Object.assign(new NetGamePart(), {
    roster: R, mode: 'tdm', state: 'live', myId: 1, isHost: true, tdm: {},
    onRemoteDeath() {}, _tdmKillEvent: (k) => { events.push(k); return true; }, onFoeKilled() {},
    _netNow: () => clock.t,
  });
  return { g, events, ent };
}

test('the death gap is shorter than a real respawn', () => {
  assert.ok(NET_LIMITS.deathGapMs > 0 && NET_LIMITS.deathGapMs <= TEAM.respawn * 1000 / 2);
});

test('gapOk passes the first event and one per gap after it', () => {
  const m = new Map();
  assert.equal(gapOk(m, 'a', 0, 1000), true);
  assert.equal(gapOk(m, 'a', 500, 1000), false);
  assert.equal(gapOk(m, 'b', 500, 1000), true);
  assert.equal(gapOk(m, 'a', 1000, 1000), true);
});

test('a flood of self-reported deaths reaches the score once per gap', () => {
  const clock = { t: 10_000 };
  const { g, events, ent } = host(clock);
  for (let l = 1; l <= 300; l++) {
    ent.alive = true;
    g._tdmKill({ t: 'kill', v: 2, s: 1, l, ts: 1 });
    clock.t += 4; // 250 a second
  }
  assert.equal(events.length, Math.ceil(300 * 4 / NET_LIMITS.deathGapMs));
});

test('honest deaths a respawn apart all count', () => {
  const clock = { t: 10_000 };
  const { g, events, ent } = host(clock);
  for (let l = 1; l <= 5; l++) {
    ent.alive = true;
    g._tdmKill({ t: 'kill', v: 2, s: 1, l, ts: 1 });
    clock.t += TEAM.respawn * 1000;
  }
  assert.equal(events.length, 5);
});
