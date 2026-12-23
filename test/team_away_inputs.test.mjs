// Team play, two defects:
//   1. one NON-host member backgrounding the page must not release the other players' controls (held movement,
//      fire, thumbstick) in a team match: only the page that went away lets go;
//   2. in Hold mode an away or disconnected player standing on a capture point must not count toward the
//      capture: it neither captures nor contests.
// The real code is driven: src/lobby_recovery.js recoveryStatus with the real Input (test/helpers/
// movement_replay.mjs), and src/mode_hold.js _holdInputs feeding the real src/dom_rules.js step.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInputHarness } from './helpers/movement_replay.mjs';

const { recoveryStatus } = await import('../src/lobby_recovery.js');
const { HoldPart } = await import('../src/mode_hold.js');
const { TdmScorePart } = await import('../src/mode_tdm_score.js');
const { Roster } = await import('../src/combatants.js');
const { createState, step } = await import('../src/dom_rules.js');
const { HOLD } = await import('../src/config_hold.js');

const ROSTER = [{ id: 1, n: 'HOST' }, { id: 2, n: 'ME' }, { id: 3, n: 'CAT' }];
const HOST = 1;

// a page in a live team match: member `me` of a three-member room whose host is member 1
function teamPage({ me, mode, input, away = [] }) {
  return {
    mode, state: 'live', mp: { role: me === HOST ? 'host' : 'guest' }, teamCtx: { online: true, screen: false },
    net: { me, hostId: HOST, host: me === HOST, roster: ROSTER, recovery: { until: 0, away: new Set(away), grace: 45000 } },
    hud: { toast() {}, setLan() {} }, input, _lobbyRender() {},
  };
}

// every control a player can hold at once: a movement key, the FIRE button and a deflected thumbstick
function holdEverything(h) {
  h.keyDown('KeyW');
  h.input._act('fire', true);
  h.touchStart(1, 200, 300);
  h.touchMove(1, 200, 300 - 58);
}

function assertHeld(input, what) {
  assert.ok(input.keys.has('KeyW'), what + ': the held movement key stays down');
  assert.equal(input.btn[0], true, what + ': held fire stays down');
  assert.ok(input.moveAnalog.active && input.moveAnalog.mag > 0.9, what + ': the deflected thumbstick stays');
  assert.ok(input._joy, what + ': the stick touch is still down');
}

function assertReleased(input) {
  assert.equal(input.keys.size, 0, 'movement keys');
  assert.deepEqual([input.btn[0], input.btn[1], input.btn[2]], [false, false, false], 'fire / aim buttons');
  assert.deepEqual(input.moveAnalog, { active: false, mag: 0, rawMag: 0, x: 0, y: 0, rawX: 0, rawY: 0 }, 'thumbstick');
  assert.equal(input.moveX, 0);
  assert.equal(input.moveY, 0);
  assert.equal(input.vkeys.size, 0, 'held touch keys');
  assert.equal(input._joy, null, 'the stick touch');
  assert.equal(input._tbtn.size, 0, 'button touches');
  assert.equal(input.touchHeld.leanL, false, 'hold-type touch actions');
  assert.equal(input.adsOn, false, 'aim toggle');
}

function countingInput(input) {
  const real = input.releaseAll.bind(input);
  const calls = { n: 0 };
  input.releaseAll = () => { calls.n++; real(); };
  return calls;
}

test('another member backgrounding the page leaves my held movement, fire and thumbstick alone in a team match', () => {
  const h = createInputHarness({ touch: true });
  try {
    const { input } = h;
    const calls = countingInput(input);
    holdEverything(h);
    assertHeld(input, 'before');
    for (const mode of ['tdm', 'hold']) {
      for (const me of [1, 2, 3]) {
        const awayId = ROSTER.map((p) => p.id).find((id) => id !== me && id !== HOST); // a member that is neither me nor the host
        recoveryStatus(teamPage({ me, mode, input }), 'away', awayId);
        assert.equal(calls.n, 0, mode + ' page of member ' + me + ': member ' + awayId + ' going away released nothing');
        assertHeld(input, mode + ' page of member ' + me);
      }
    }
  } finally {
    h.restore();
  }
});

test('the page that went away lets go of every control it held', () => {
  const h = createInputHarness({ touch: true });
  try {
    const { input } = h;
    holdEverything(h);
    input.vkeys.add('KeyC');
    input.touchHeld.leanL = true;
    assertHeld(input, 'before');
    recoveryStatus(teamPage({ me: 2, mode: 'tdm', input }), 'away', 2); // my own socket dropped
    assertReleased(input);
  } finally {
    h.restore();
  }
});

test('the host going away in a team match releases (the simulation holds), and a duel releases', () => {
  const h = createInputHarness({ touch: true });
  try {
    const { input } = h;
    const calls = countingInput(input);
    holdEverything(h);
    recoveryStatus(teamPage({ me: 2, mode: 'tdm', input }), 'away', HOST);
    assert.equal(calls.n, 1, 'the host away holds a team page too');
    assertReleased(input);
    holdEverything(h);
    recoveryStatus(teamPage({ me: 2, mode: 'duel', input }), 'away', HOST);
    assert.equal(calls.n, 2, 'a duel holds while the other player is away');
    assertReleased(input);
  } finally {
    h.restore();
  }
});

// ---------------------------------------------------------------- Hold: who counts on a point
const POINTS = [[0, 0, 0], [0, 0, 60], [0, 0, -60]]; // A at the origin, B and C far off
const FAR = { x: 200, z: 0 };
const onA = { x: 1, z: 0 };
const puppet = (body) => ({ alive: true, remote: true, body });           // a remote human's soldier on the host
const local = (body) => ({ id: 1, team: 0, owner: 1, kind: 'local', seen: true, ent: { alive: true, body } });
const remote = (id, team, body) => ({ id, team, owner: id, kind: 'remote', seen: true, ent: puppet(body) });

// the host's Hold tick for `seconds`: the real _holdInputs feeding the real rules step
function runHold(list, away, seconds = 10) {
  const g = { dom: { inputs: [] }, net: { recovery: { away: new Set(away) } }, roster: { list } };
  const st = createState({ points: POINTS, rules: { limit: 150, dur: 480 } });
  for (let i = 0; i < Math.round(seconds / HOLD.step); i++) {
    HoldPart.prototype._holdInputs.call(g);
    step(st, g.dom.inputs, HOLD.step);
  }
  return st;
}

test('an away player standing on a Hold point neither captures nor contests it', () => {
  // alone on A, its page backgrounded (its seat held, its body frozen where it stood)
  let st = runHold([local(FAR), remote(3, 1, onA)], [3]);
  assert.equal(st.count[0][1], 0, 'the away player is not counted inside A');
  assert.deepEqual(st.inside[0][1], [], 'nor listed as standing on it');
  assert.equal(st.cap[0], 0, 'A did not move for the away player');
  assert.equal(st.owner[0], -1, 'A stayed neutral');
  assert.equal(st.by[0], -1, 'nobody is pushing A');

  // a living teammate of mine on A as well: the away enemy no longer blocks the capture
  st = runHold([local(onA), remote(3, 1, onA)], [3], 4);
  assert.deepEqual(st.count[0], [1, 0], 'only the living player counts');
  assert.equal(st.both[0], 0, 'the point is not contested by the away player');
  assert.ok(st.cap[0] > 0, 'A is being captured for blue');
});

test('the same player counts again once its page is back, and an unseen puppet still does not', () => {
  const back = runHold([local(onA), remote(3, 1, onA)], [], 4);
  assert.deepEqual(back.count[0], [1, 1], 'a player that is back counts');
  assert.equal(back.both[0], 1, 'and contests the point');
  assert.equal(back.cap[0], 0, 'which does not move');

  const unseen = { ...remote(3, 1, onA), seen: false };
  const st = runHold([local(FAR), unseen], []);
  assert.equal(st.cap[0], 0, 'a puppet that never sent a state does not capture');
});

test('a player whose seat is gone from the relay roster is dropped from the Hold inputs', () => {
  const R = new Roster();
  R.add({ id: 1, team: 0, kind: 'local', owner: 1, name: 'HOST', ent: { alive: true, body: FAR } });
  R.add({ id: 3, team: 1, kind: 'remote', owner: 3, name: 'CAT', ent: puppet(onA) });
  R.get(3).seen = true;
  // the real TDM roster-change part (leavers) with the real Hold input builder on it
  const g = Object.assign(Object.create(TdmScorePart.prototype), {
    dom: { inputs: [] }, tdm: {}, mp: { role: 'host' }, roster: R,
    net: { roster: [{ id: 1, n: 'HOST' }], recovery: { away: new Set() } }, // member 3's seat is gone
    hudTeam: { feed() {} }, spectate: { target: 0, lost() {} },
    removeCombatant(id) { this.roster.remove(id); },
  });
  g._holdInputs = HoldPart.prototype._holdInputs;
  g._tdmRelayLeavers();
  assert.equal(R.get(3), null, 'the disconnected player left the roster');
  const st = createState({ points: POINTS, rules: { limit: 150, dur: 480 } });
  for (let i = 0; i < Math.round(10 / HOLD.step); i++) {
    g._holdInputs();
    step(st, g.dom.inputs, HOLD.step);
  }
  assert.equal(st.cap[0], 0, 'its last position does not capture');
  assert.equal(st.owner[0], -1);
});
