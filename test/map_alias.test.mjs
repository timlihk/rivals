// Three maps were removed: the container yard (`freight`), the terraced pit (`quarry`) and the Colosseum
// (`arena`). Container Port (`port`) and Iron Bridge (`bridge`) are back in MAP_ORDER. A build that still
// says one of the three removed ids — a saved settings object, an old link, or a lobby message from a client
// that has not updated — has to land on pier, the default arena, instead of failing. A guest whose host is
// on an older page (a different build stamp) refuses the start with the same "different game version"
// wording the lobby already uses, whichever removed map that host named.
import './helpers/map_harness.mjs'; // maps.js imports embedded assets: stub them in Node
import test from 'node:test';
import assert from 'node:assert/strict';

const { MAPS, MAP_ORDER, MAP_ALIASES, mapKey, resolveMap } = await import('../src/maps.js');
const { readSettings } = await import('../src/settings_load.js');
const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
const { DAYLIGHT } = await import('../src/pier_sky.js');
const { selectPacks } = await import('../src/asset_pack_plan.js');
const { newLobby, applySet } = await import('../src/lobby_state.js');
const { TeamNetPart } = await import('../src/lobby_net.js');
const { BUILD } = await import('../src/lobby.js');

const HOST = 1;
const NINE = ['pier', 'bridge', 'port', 'town', 'hkcentral', 'namwai', 'oceanpark', 'school', 'peak'];
const REMOVED = ['freight', 'quarry', 'arena'];
const GONE = ['quarry', 'arena'];
const lobbyOf = (over = {}) => ({
  t: 'lobby', seq: 3, mode: 'tdm', map: 'pier', wx: 'random', size: 2, fill: true, diff: ['normal', 'easy'],
  rules: { kills: 25, mins: 8, ff: false }, members: [{ id: 1, n: 'ADA', team: 0, ready: true, ver: 'B' }],
  bots: [], live: false, nb: 100, ts: 5, ...over,
});
const defaults = { map: 'pier', sens: 1, fov: 80, quality: 'auto' };

test('the removed maps are gone from the registry and the order, and alias to pier', () => {
  for (const id of REMOVED) {
    assert.equal(Object.hasOwn(MAPS, id), false, id + ' has no map entry');
    assert.equal(MAP_ORDER.includes(id), false, id + ' is not in the menu order');
  }
  assert.deepEqual(MAP_ALIASES, { freight: 'pier', quarry: 'pier', arena: 'pier' });
  assert.equal(MAP_ORDER[0], 'pier', 'pier is the default arena');
  assert.deepEqual(MAP_ORDER, NINE);
});

test('mapKey: a removed id and anything unknown land on pier, a real id stays', () => {
  for (const id of REMOVED) assert.equal(mapKey(id), 'pier', id);
  assert.equal(mapKey('pier'), 'pier');
  assert.equal(mapKey('town'), 'town');
  assert.equal(mapKey('atlantis'), 'pier');
  assert.equal(mapKey(undefined), 'pier');
  assert.equal(mapKey('constructor'), 'pier', 'no prototype key counts as a map');
});

test('resolveMap: the same aliases, but an unknown id stays unknown for network input', () => {
  for (const id of REMOVED) assert.equal(resolveMap(id), 'pier', id);
  assert.equal(resolveMap('town'), 'town');
  assert.equal(resolveMap('atlantis'), null);
  assert.equal(resolveMap({ toString: null }), null);
});

test('a stored settings object that still says freight loads as pier and keeps its other keys', () => {
  const stored = JSON.stringify({ map: 'freight', sens: 1.7, fov: 95 }); // what an older build wrote
  const s = readSettings(defaults, stored);
  assert.equal(s.map, 'pier');
  assert.deepEqual([s.sens, s.fov, s.quality], [1.7, 95, 'auto']);
  assert.equal(defaults.map, 'pier', 'the defaults object is not mutated');
  assert.equal(readSettings(defaults, JSON.stringify({ map: 'town' })).map, 'town');
  assert.equal(readSettings(defaults, 'not json').map, 'pier', 'a corrupt value falls back to the defaults');
  assert.equal(readSettings(defaults, JSON.stringify(['freight'])).map, 'pier', 'an array is not a settings object');
  assert.equal(readSettings(defaults, null).map, 'pier', 'nothing stored at all');
});

test('a lobby message from an old client that names freight is cleaned to pier', () => {
  const c = cleanLobbyMsg(lobbyOf({ map: 'freight' }), HOST, HOST);
  assert.ok(c, 'the message is accepted, not dropped');
  assert.equal(c.map, 'pier');
  assert.equal(cleanLobbyMsg(lobbyOf({ map: 'atlantis' }), HOST, HOST), null, 'a made-up id is still refused');
});

test('a lobby built from an old stored map resolves to pier', () => {
  for (const id of REMOVED) assert.equal(newLobby({ map: id, size: 2 }).map, 'pier', id);
});

for (const id of GONE) {
  test('a stored ' + id + ' choice and a room that names ' + id + ' fall back to pier', () => {
    assert.equal(mapKey(id), 'pier');
    assert.equal(resolveMap(id), 'pier', 'a room that names ' + id + ' is accepted and cleaned, not refused');
    const s = readSettings(defaults, JSON.stringify({ map: id, sens: 1.4, fov: 90 }));
    assert.equal(s.map, 'pier');
    assert.equal(DAYLIGHT[s.map], DAYLIGHT.pier);
    assert.deepEqual(selectPacks(s), selectPacks({ ...s, map: 'pier' }));
    const lobby = newLobby({ map: 'town' });
    assert.equal(applySet(lobby, 'map', id), lobby, 'the host picker offers only current maps');
    assert.deepEqual([s.sens, s.fov, s.quality], [1.4, 90, 'auto']);
    assert.equal(defaults.map, 'pier', 'the defaults object is not mutated');
    const c = cleanLobbyMsg(lobbyOf({ map: id }), HOST, HOST);
    assert.ok(c, 'the message is accepted, not dropped');
    assert.equal(c.map, 'pier');
    assert.equal(cleanLobbyMsg(lobbyOf({ map: 'atlantis' }), HOST, HOST), null, 'a made-up id is still refused');
  });
}

// A team start from a host on another build. Importing src/main.js boots the game, so this drives TeamNetPart.
function guest(members) {
  const toasts = [];
  let started = null;
  const part = Object.assign(new TeamNetPart(), {
    net: { host: false, hostId: 1, open: true },
    lobby: { members },
    mpId: 0,
    hud: { toast: (m) => toasts.push(m) },
    teamStart(d) { started = d; },
    _teamPool: async () => {},
    teamCtx: {},
  });
  return { part, toasts, started: () => started };
}
const startOf = (map) => ({
  t: 'start', id: 2, mode: 'tdm', map, roster: [{ id: 1, team: 0 }, { id: 100, team: 1 }],
});

for (const id of GONE) {
  test('a guest refuses a team start on ' + id + ' when the host build stamp does not match', async () => {
    const { part, toasts, started } = guest([{ id: 1, n: 'HOST', ver: 'OLD', team: 0 }]);
    await part._tdmStartMsg(startOf(id));
    assert.equal(started(), null, 'the match does not load');
    assert.match(toasts[0], /different game version/i);
    assert.equal(part.mpId, 0, 'a refused start does not consume the match id');
  });
}

test('a matching build stamp lets the team start through', async () => {
  const { part, toasts, started } = guest([{ id: 1, n: 'HOST', ver: BUILD, team: 0 }]);
  await part._tdmStartMsg(startOf('town'));
  assert.equal(toasts.length, 0);
  assert.equal(started().map, 'town');
  assert.equal(part.mpId, 2);
});

test('a host with no build stamp cannot start the match', async () => {
  const { part, started, toasts } = guest([{ id: 1, n: 'HOST', team: 0 }]);
  await part._tdmStartMsg(startOf('pier'));
  assert.equal(started(), null);
  assert.match(toasts[0], /different game version/i);
});
