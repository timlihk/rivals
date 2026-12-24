// A duel's weapon change between rounds (src/duel_pick.js): until this card a duel kept the start screen's
// weapon for the whole match. The rules are pure enough to hold in Node.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DUEL_PICK, duelPickShow, duelPickTake, duelPickFrame, duelPickEnd } from '../src/duel_pick.js';
import { respawnKeyAction } from '../src/respawn_keys.js';

function rig(over = {}) {
  const log = [];
  const g = {
    mode: 'duel', state: 'roundEnd', paused: false, mp: null, noLock: false, settings: { primary: 'ar' },
    setSetting(k, v) { this.settings[k] = v; },
    arsenal: { slots: ['ar'], resets: 0, setLoadout(id) { this.slots = [id]; }, reset() { this.resets++; } },
    input: {
      locked: true, quietUnlock: false, touch: false,
      unlock(quiet) { log.push('unlock'); this.locked = false; this.quietUnlock = !!quiet; },
      lock() { log.push('lock'); this.locked = true; this.quietUnlock = false; },
    },
    hudTeam: { last: null, respawnView: { _open: false }, respawn(o) { this.last = o; } },
    ...over,
  };
  return { g, log };
}

test('duel: the round ends, the card shows the next weapon without a countdown or Deploy', () => {
  const { g } = rig();
  duelPickShow(g, true);
  assert.equal(duelPickFrame(g, 1 / 60), false);
  const o = g.hudTeam.last;
  assert.equal(o.show, true);
  assert.equal(o.plain, true);
  assert.equal(o.primary, 'ar');
  assert.equal(o.onDeploy, undefined);
});

test('duel: the fallen player gets the mouse; the winner keeps the view until the picker opens, and gets it back', () => {
  const lost = rig();
  duelPickShow(lost.g, true);
  duelPickFrame(lost.g, 1 / 60);
  assert.deepEqual(lost.log, ['unlock']);
  assert.equal(lost.g.input.quietUnlock, true, 'quiet: the game does not pause on it');

  const won = rig();
  duelPickShow(won.g, false);
  duelPickFrame(won.g, 1 / 60);
  assert.deepEqual(won.log, [], 'the winner can still look around');
  won.g.hudTeam.respawnView._open = true; // B
  duelPickFrame(won.g, 1 / 60);
  assert.deepEqual(won.log, ['unlock']);
  won.g.hudTeam.respawnView._open = false; // closed
  duelPickFrame(won.g, 1 / 60);
  assert.deepEqual(won.log, ['unlock', 'lock']);
});

test('duel: a pick is the coming round\'s weapon, in hand at once during the countdown, and saved', () => {
  const { g } = rig();
  duelPickShow(g, true);
  duelPickFrame(g, 1 / 60);
  g.hudTeam.last.onPick('shotgun');
  assert.equal(g.settings.primary, 'shotgun');
  assert.deepEqual(g.arsenal.slots, ['shotgun']);
  assert.equal(g.arsenal.resets, 0, 'the round is still ending: the new round\'s reset puts it in the hands');
  g.state = 'countdown';
  duelPickTake(g, 'sniper');
  assert.deepEqual(g.arsenal.slots, ['sniper']);
  assert.equal(g.arsenal.resets, 1);
  g.state = 'live';
  duelPickTake(g, 'ar');
  assert.deepEqual(g.arsenal.slots, ['sniper'], 'never mid-round');
});

test('duel: against the bot the countdown waits for an open picker, up to the cap; online it never waits', () => {
  const { g } = rig({ state: 'countdown' });
  duelPickShow(g, true);
  assert.equal(duelPickFrame(g, 0.5), false, 'picker shut: the countdown runs');
  g.hudTeam.respawnView._open = true;
  let waited = 0;
  while (duelPickFrame(g, 0.5) && waited < 100) waited += 0.5;
  assert.equal(waited, DUEL_PICK.hold);
  const net = rig({ state: 'countdown', mp: { role: 'guest' } });
  duelPickShow(net.g, true);
  net.g.hudTeam.respawnView._open = true;
  assert.equal(duelPickFrame(net.g, 0.5), false);
});

test('duel: when the round goes live the card goes and the pointer comes back', () => {
  const { g, log } = rig();
  duelPickShow(g, true);
  duelPickFrame(g, 1 / 60);
  duelPickEnd(g, true);
  assert.equal(g.duelPick, null);
  assert.equal(g.hudTeam.last.show, false);
  assert.equal(log.at(-1), 'lock');
  duelPickEnd(g, true);
  assert.equal(log.length, 2, 'nothing to end twice');
});

test('duel: touch and ?nolock pages are never asked for the pointer', () => {
  for (const over of [{ noLock: true }, {}]) {
    const { g, log } = rig(over);
    if (!over.noLock) g.input.touch = true;
    duelPickShow(g, true);
    duelPickFrame(g, 1 / 60);
    duelPickEnd(g, true);
    assert.deepEqual(log, []);
  }
});

test('plain card keys: Enter shuts an open picker; with it shut Enter is not taken', () => {
  const s = { visible: true, touch: false, open: true, held: false, locked: false, quiet: true, plain: true };
  assert.deepEqual(respawnKeyAction('Enter', s), { type: 'close' });
  assert.equal(respawnKeyAction('Enter', { ...s, open: false }), null);
  assert.equal(respawnKeyAction('Enter', { ...s, plain: false }), null, 'a respawn card: Enter is Deploy, only once held');
});
