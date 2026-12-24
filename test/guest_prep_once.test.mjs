// An online guest prepares a team match twice: from the host's 'prep' and from its 'start' (src/lobby_net.js).
// The second run costs nothing only when both ask for the same thing: "specials?" is part of the key of the
// finished preparation (src/loading_gate.js warmupKey). The 'prep' used to leave the specials switch out, so in a
// standard match (specials on) the guest prepared without them, then prepared everything again from the 'start'.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';
import { makeGuestFixture } from './helpers/team_fixtures.mjs';

const { BUILD } = await import('../src/lobby.js');
const { newLobby, withMember, startRoster } = await import('../src/lobby_state.js');
const { TeamHostPart } = await import('../src/lobby_host.js');
const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
const { warmupKey } = await import('../src/loading_gate.js');
const { prepSpecials, startSpecials } = await import('../src/lobby_net.js');
const { normRules } = await import('../src/tdm_rules.js');

// a team host in its lobby with one ready guest: what it puts on the wire when it starts
async function hostMessages(ruleChange) {
  const sent = [];
  let lobby = withMember(withMember(newLobby({ map: 'pier', size: 2, fill: false }), { id: 1, n: 'ADA', ver: BUILD }), { id: 2, n: 'BEN', ver: BUILD });
  lobby = { ...lobby, rules: normRules({ ...lobby.rules, ...ruleChange }) };
  const h = Object.assign(new TeamHostPart(), {
    mp: { role: 'host' }, mpId: 0, settings: {}, state: 'menu', mode: 'tdm',
    lobby, teamCtx: { online: true, screen: true },
    net: { me: 1, hostId: 1, host: true, open: true, room: 'ABCD', others: [2], roster: [{ id: 1 }, { id: 2 }], send(m) { sent.push(structuredClone(m)); }, flush() {} },
    hud: { toast() {}, loading() {}, loadingStart() {}, loadingDone() {} },
    roster: { get: () => null },
    _lobbyRender() {}, _lobbySet(L) { this.lobby = L; }, _lobbyBroadcast() {}, _tdmLive: () => false,
    teamStart() { return true; },
    prepareMatch: async () => {},
  });
  Object.defineProperty(h, 'isHost', { get() { return true; } });
  const run = h._teamStartMatch();
  await new Promise((r) => setTimeout(r, 0));
  const prep = sent.find((m) => m.t === 'prep');
  h._teamGate?.abort?.();
  await Promise.race([run, new Promise((r) => setTimeout(r, 50))]);
  return { prep, lobby };
}

for (const [label, change, want] of [['on (the default)', {}, true], ['off', { specials: false }, false]]) {
  test('specials ' + label + ': the guest asks for the same preparation from the prep and from the start', async () => {
    const { prep, lobby } = await hostMessages(change);
    assert.ok(prep, 'the host sent a prep');
    assert.equal(lobby.rules.specials, want);
    const cleanPrep = cleanLobbyMsg({ ...prep, ts: 1 }, 1, 1);
    assert.ok(cleanPrep, 'the prep passes the guest\'s validation');
    const { guest } = makeGuestFixture({ hostId: 1, me: 2 });
    guest.lobby = lobby;
    const asked = [];
    guest.prepareMatch = async (o) => { asked.push(o); };
    guest._paintFrame = async () => {};
    guest.teamStart = () => false;
    await guest._tdmPrepMsg(cleanPrep);
    clearTimeout(guest._tdmPrepTimer);
    const start = { t: 'start', mode: 'tdm', id: cleanPrep.id, map: 'pier', wx: cleanPrep.wx, ws: cleanPrep.ws, t0: 1000, dur: 480000,
      rules: lobby.rules, roster: startRoster(lobby), sc: { k: [0, 0], tab: [[1, 0, 0, 0]], seq: 1 } };
    await guest._tdmStartMsg(start);
    assert.equal(asked.length, 2, 'prepared from the prep and from the start');
    assert.equal(asked[0].specials, want, 'the prep says what the lobby says');
    assert.equal(asked[1].specials, want);
    const game = { qualityLevel: 'high', arsenal: { slots: ['ar', 'pistol'] } };
    const keys = asked.map((o) => warmupKey(game, o.map, o.weather, { team: o.team, poolCount: o.poolCount, primary: o.primary, specials: o.specials }));
    assert.equal(keys[0], keys[1], 'one key: the second preparation is the finished first one');
  });
}

test('a prep without the switch (an older host page cannot be in the room, but the field is optional) follows the lobby', () => {
  assert.equal(prepSpecials({ rp: undefined }, { rules: { specials: true } }), true);
  assert.equal(prepSpecials({ rp: undefined }, { rules: { specials: false } }), false);
  assert.equal(prepSpecials({ sp: false }, { rules: { specials: true } }), false, 'the message wins over the mirror');
  assert.equal(prepSpecials({ sp: false, rp: 'realistic' }, null), startSpecials({ rp: 'realistic', rules: { specials: false } }));
});

test('the prep\'s specials switch is validated: a flag or nothing', () => {
  const base = { t: 'prep', id: 3, mode: 'tdm', map: 'pier', wx: 'clear', ws: 1, n: 3 };
  assert.equal(cleanLobbyMsg({ ...base, sp: 1 }, 1, 1).sp, true);
  assert.equal(cleanLobbyMsg({ ...base, sp: 0 }, 1, 1).sp, false);
  assert.equal('sp' in cleanLobbyMsg(base, 1, 1), false);
  assert.equal(cleanLobbyMsg({ ...base, sp: 'yes' }, 1, 1), null);
});
