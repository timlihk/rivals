// No guess at an attacker. BotSenses.hurt() used to blame the only
// track when it was called with no shooter id; every damage path passes one, so the fallback could not fire
// in a match, but if one ever stopped passing an id the medal would be armed for an uninvolved enemy. Now
// only a known id marks a track: the flinch, the alert and the suppression still happen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Senses } from '../src/bot_senses.js';
import { Roster } from '../src/combatants.js';

const HURT_NONE = -1e9; // Senses' sentinels for "never"

function body(x, z) {
  return { x, y: 0, z, vx: 0, vz: 0, chest(o) { o.x = this.x; o.y = 1; o.z = this.z; return o; }, head(o) { o.x = this.x; o.y = 1.6; o.z = this.z; return o; } };
}

// A bot (id 1, blue) with `enemies` hostile combatants in its roster, no vision run yet: the tracks exist
// only because Senses._sync builds one per enemy, exactly as in a match.
function arena(enemies) {
  const R = new Roster();
  R.reset(1);
  R.add({ id: 1, team: 0, kind: 'local', owner: 1, ent: { alive: true, body: body(0, 0) } });
  for (const id of enemies) R.add({ id, team: 1, kind: 'remote', owner: id, ent: { alive: true, life: 1, body: body(10, -10) } });
  const bot = {
    id: 1, alive: true, body: body(0, 0), yaw: 0,
    game: { time: 20, roster: R, physics: { los: () => false, losVec: () => false } },
    diff: { label: 'normal', reaction: 0.3 },
    gun: { onHurt: () => { bot.hurtGun = (bot.hurtGun || 0) + 1; } },
    brain: { thinkT: 9 },
  };
  return { R, bot, S: new Senses(bot) };
}

test('senses.hurt(): with one enemy and no id, no track is blamed', () => {
  const { bot, S } = arena([2]);
  bot.game.time = 21;
  S.hurt();
  const tr = S.tracks.get(2);
  assert.ok(tr, 'the single enemy still has its track');
  assert.equal(S.tracks.size, 1);
  assert.equal(tr.hurtT, HURT_NONE, 'the only enemy is not blamed for an unattributed hurt');
  assert.equal(tr.notice, 0, 'and its noticing is not raised');
  // the bot still feels the hit: it flinches, alerts and suppresses
  assert.equal(S.hurtT, 21);
  assert.equal(S.alertT, 21);
  assert.equal(bot.hurtGun, 1);
  assert.ok(S.suppression > 0);
});

test('senses.hurt(): a known attacker is blamed, and only that one', () => {
  const { bot, S } = arena([2, 3]);
  bot.game.time = 21;
  S.hurt(3);
  assert.equal(S.tracks.get(3).hurtT, 21, 'the attacker is marked');
  assert.equal(S.tracks.get(2).hurtT, HURT_NONE, 'the other enemy is not');
  assert.equal(S.tracks.get(3).notice >= 0.55, true);
});

test('senses.hurt(): an id that is not in the roster marks nothing and does not throw', () => {
  const { bot, S } = arena([2]);
  bot.game.time = 21;
  for (const id of [null, undefined, 0, 999, NaN, '2']) {
    assert.doesNotThrow(() => S.hurt(id), 'id ' + String(id));
  }
  assert.equal(S.tracks.get(2).hurtT, HURT_NONE);
  assert.equal(S.hurtT, 21, 'the hurt itself is still recorded on the senses');
});
