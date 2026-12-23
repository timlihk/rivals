import './helpers/map_harness.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import nodeRelay from '../server.js';
const { NetGamePart } = await import('../src/net_game.js');
const { TeamNetPart } = await import('../src/lobby_net.js');
const { playable } = await import('../src/net_validate_play.js');
const { cleanMsg } = await import('../src/net_validate.js');
const { cleanLobbyMsg } = await import('../src/net_validate_lobby.js');
const { Net } = await import('../src/net.js');
const { wireCost } = await import('../edge/src/wire.js');

test('control ping and outbound buffering respect their budgets and cleanup runs once', () => {
  const socket = new EventEmitter(), replies = [];
  Object.assign(socket, { writable: true, writableLength: 0, write: b => replies.push(b), end() { this.writableEnded = true; } });
  let tokens = 1, ended = 0;
  nodeRelay.attach(socket, assert.fail, () => ended++, () => tokens-- > 0);
  const ping = Buffer.from([0x89, 0x80, 0, 0, 0, 0]);
  socket.emit('data', ping);
  assert.equal(replies[0][0], 0x8a);
  socket.emit('data', ping);
  assert.equal(replies[1].readUInt16BE(2), 1008);
  socket.emit('close');
  assert.equal(ended, 1);
  let dropped = 0;
  nodeRelay.sendFrame({ writable: true, writableLength: 524288, destroy: () => dropped++ }, 1, Buffer.from('x'));
  assert.equal(dropped, 1);
});

test('wire rejects reserved keys, excessive structure, nested batches and long recipient lists', () => {
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    assert.equal(wireCost({ t: 'relay', d: { [key]: {} } }, 100, 8), 0);
  }
  let nested = 0;
  for (let i = 0; i < 24; i++) nested = [nested];
  for (const d of [nested, Array(17000).fill(false), { t: 'b', m: [{ t: 'b', m: [] }] },
    { t: 'b', m: Array(65).fill({ t: 'st' }) }, { x: Infinity }]) {
    for (const check of [wireCost, nodeRelay.wireCost]) assert.equal(check({ t: 'relay', d }, 100, 8), 0);
  }
  const boundary = { t: 'relay', d: { t: 'b', m: Array(64).fill({ t: 'st' }) } };
  for (const check of [wireCost, nodeRelay.wireCost]) assert.equal(check(boundary, 100, 8), 64);
  assert.equal(wireCost({ t: 'relay', to: Array(9).fill(1) }, 100, 8), 0);
  assert.equal(wireCost({ t: 'relay', d: { t: 'b', m: [{ t: 'st' }, { t: 'fire' }] } }, 100, 8), 2);
});

const pos = [0, 1, 0], state = { x: 1, y: 0, z: 0, yaw: 0, w: 'ar', l: 1 };
const roster = [{ id: 1, n: 'A', team: 0 }, { id: 2, n: 'B', team: 1 }];
const rules = { kills: 25, mins: 8 }, score = { k: [0, 1], tab: [[1, 1, 0, 0]], seq: 2 };
const seeds = [
  { t: 'st', ...state }, { t: 'S', a: [{ ...state, i: 100 }] },
  { t: 'hit', v: 1, s: 2, l: 1, dmg: 20, w: 'ar', x: 0, z: 0 },
  { t: 'fire', w: 'knife', m: pos, e: [pos], s: 2 },
  { t: 'proj', k: 'bolt', w: 'plasma', p: pos, v: pos, id: 1, s: 2 },
  ...['nade', 'stk', 'boom', 'pboom', 'stkb'].map(t => ({ t, p: pos, v: pos, id: 1, s: 2 })),
  { t: 'dx', r: 1, a: [1, 1] }, { t: 'kill', v: 2, s: 1, l: 2 }, { t: 'dead', v: 2, s: 1 },
  { t: 'start', id: 1, map: 'pier' }, { t: 'round', n: 2, flip: true, ia: 0, ib: 0 },
  { t: 'end', w: 'draw' }, { t: 'again' }, { t: 'quit' }, { t: 'ver', v: 'dev' },
  { t: 'lobby', seq: 1, mode: 'tdm', map: 'town', wx: 'random', size: 2, fill: true, live: false,
    diff: ['normal', 'easy'], rules, members: roster, bots: [] },
  { t: 'want', name: '<Ben>', ready: true }, { t: 'ros', roster }, { t: 'sc', ...score },
  { t: 'start', mode: 'tdm', map: 'town', wx: 'rain', ws: 1, id: 2, roster, rules, dur: 60000, t0: 1 },
  { t: 'end', mode: 'tdm', win: 1, sc: score }, { t: 'ps', sh: 3, hi: 2, hd: 1, dm: [[1, 5]] }
].map(d => ({ ...d, ts: 1 }));

test('20,000 deterministic random and mutated messages through cleaner and game dispatch', t => {
  let seed = 90210, actions = 0;
  const rand = max => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 4294967296 * max); };
  const act = () => { actions++; };
  const pool = { list: [], advance: act, boom: act, spawn: act, count: () => 0 };
  const ent = { remote: true, life: 1, alive: false };
  const game = Object.assign(new NetGamePart(), {
    net: { peer: true, hostId: 1, stalePresentation: () => true }, netSync: { onState: act, ffSeconds: () => 0 },
    state: 'menu', mode: 'tdm', mpId: 4, map: { spawnsA: [pos], spawnsB: [pos] },
    roster: { get: id => [1, 2].includes(id) ? { owner: id, ent } : null, isMine: () => false },
    proj: pool, nades: pool, gadgets: { stickies: pool }, audio: { swish: act }, noise: act, puppet: () => ent,
    spawnGrenade: act, spawnProjectile: act, _puppetDied: act, _tdmKillEvent: act, _onStatReport: act,
    _onLobbyMsg: TeamNetPart.prototype._onLobbyMsg, _onLobby: act, _onTeamMatchMsg: act, _tdmStartMsg: act,
    _teamVer: () => false, _verCheck: act, destruct: { onNet: act }, hud: { toast: act }
  });
  ent.revive = act;
  const values = [null, [], false, Infinity, NaN, -1, 0, 1, {}, { toString: null }, 'constructor',
    [1, 2], Array(256).fill(0), 'x'.repeat(255), { t: 's', p: 0, sc: 1, tm: 0, i: 0, m: 0 }];
  function tree(depth) {
    if (!depth || rand(3) === 0) return values[rand(values.length)];
    if (rand(2)) return Array.from({ length: rand(5) }, () => tree(depth - 1));
    return Object.fromEntries(Array.from({ length: rand(5) }, () =>
      [['t', 'i', 'ts', 'toString', '__proto__', 'p', 's'][rand(7)], tree(depth - 1)]));
  }
  const start = performance.now();
  for (let i = 0; i < 20000; i++) {
    const original = seeds[rand(seeds.length)];
    let d = { ...original };
    const keys = Object.keys(d);
    switch (rand(6)) {
      case 0: d = tree(3); break;
      case 1: delete d[keys[rand(keys.length)]]; break;
      case 2: d[keys[rand(keys.length)]] = tree(3); break;
      case 3: {
        const key = keys[rand(keys.length)];
        d[key] = Array.isArray(d[key]) ? d[key].map((x, j) => j === 0 ? tree(2) : x) : tree(1);
        break;
      }
      case 4: d[['sg', 'sd', 'ss'][rand(3)]] = values[rand(values.length)]; break;
    }
    cleanMsg(d);
    game._onNet(d, rand(2) + 1);
  }
  const elapsed = performance.now() - start;
  assert.ok(actions > 500);
  assert.ok(elapsed < 5000, 'bounded CPU time');
  t.diagnostic('20,000 cases in ' + Math.round(elapsed) + ' ms, ' + actions + ' handler effects');
});

test('contextual validation protects spawn, registry and persistent object consumers', () => {
  const game = { map: { spawnsA: [pos], spawnsB: [pos] }, gadgets: { stickies: { count: () => 3 } } };
  assert.equal(playable({ t: 'round', flip: false, ia: 1, ib: 0 }, game), false);
  assert.equal(playable({ t: 'start', map: 'constructor' }, game), false);
  assert.equal(playable({ t: 'stk', s: 1 }, game), false);
  assert.equal(playable({ t: 'proj', w: 'ar', k: 'rocket' }, game), false);
  assert.equal(cleanLobbyMsg({ t: { toString: null } }, 1, 1), null);
  const msg = cleanMsg({ t: 'st', ...state, ts: 1, sd: { t: 's', p: 0, sc: 1, tm: 0, i: 0, m: 0 } });
  assert.equal(msg.sd, undefined);
  const net = new Net();
  net.on = () => assert.fail('invalid payload reached dispatch');
  net._deliver({ t: 'b', m: [{ t: 'b', m: [] }] }, 1);
  net._deliver({ t: 'st', ts: { toString: null } }, 1);
});

test('visitor quotas use only a valid address from the configured immediate TCP peer', () => {
  const req = { socket: { remoteAddress: '::ffff:172.18.0.5' }, headers: { 'cf-connecting-ip': '192.0.2.3' } };
  assert.equal(nodeRelay.visitorAddress(req, '172.18.0.6'), null);
  assert.equal(nodeRelay.visitorAddress(req, ''), null);
  assert.equal(nodeRelay.visitorAddress(req, req.socket.remoteAddress), '192.0.2.3');
  req.headers['cf-connecting-ip'] = 'not an address';
  assert.equal(nodeRelay.visitorAddress(req, req.socket.remoteAddress), null);
});

test('remote presentation budgets apply per combatant and respect live pools', async () => {
  const { NET_LIMITS: L } = await import('../src/config_net.js');
  const actors = new Map([[1, {}], [2, {}]]);
  const game = { roster: actors, proj: { list: [] }, nades: { list: [] } };
  const fire = { t: 'fire', s: 1, w: 'ar', e: [pos] };
  assert.equal(playable({ ...fire, e: [pos, pos] }, game), false);
  for (let i = 0; i < L.effectBurst; i++) assert.ok(playable(fire, game));
  assert.equal(playable(fire, game), false);
  assert.ok(playable({ ...fire, s: 2 }, game));
  for (const list of [game.proj.list, game.nades.list]) list.length = L.remoteObjects;
  assert.equal(playable({ t: 'proj', w: 'plasma', k: 'bolt', s: 2 }, game), false);
  assert.equal(playable({ t: 'nade', s: 2 }, game), false);
  game._tdmLoading = true;
  game._tdmQueue = Array(L.deferred);
  assert.equal(playable({ t: 'sc' }, game), false);
});

test('client splits a long outbound queue into legal ordered batches', () => {
  const sent = [], net = new Net();
  net.ws = { send: s => sent.push(JSON.parse(s)) };
  const data = Array.from({ length: 70 }, (_, i) => ({ t: 'st', i }));
  net._frame(data, 2);
  assert.deepEqual(sent.map(f => f.d.m.length), [64, 6]);
  assert.deepEqual(sent.flatMap(f => f.d.m), data);
  assert.ok(sent.every(f => f.to === 2 && wireCost(f, 200, 8)));
});

test('traffic meter uses a sliding second and charges bytes or logical items, whichever is larger', async () => {
  const { trafficMeter } = await import('../tools/mp-traffic.mjs');
  const meter = trafficMeter();
  const send = (d, timestamp) => meter.observe({ method: 'Network.webSocketFrameSent', params: {
    timestamp, response: { opcode: 1, payloadData: JSON.stringify({ t: 'relay', d }) } } });
  send({ t: 'st', example: 'a'.repeat(4500) }, 0);
  send({ t: 'b', m: [{ t: 'fire', s: 1 }, { t: 'st', sd: {} }] }, 0.99);
  send({ t: 'fire', s: 1 }, 1);
  const { peaks, types, specials } = meter.result.up;
  assert.equal(peaks.costSec, 5);
  assert.equal(peaks.framesSec, 2);
  assert.equal(peaks.effectsPerShooterSec, 2);
  assert.deepEqual(types, { st: 2, fire: 2 });
  assert.deepEqual(specials, { sd: 1 });
});
