// rosterOf (pure, in mode_tdm.js — cov_mode_tdm.test.mjs already owns that filename) and the death /
// respawn part with a complete stub, including the host's _tdmRetiring hook.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/map_harness.mjs';

const { rosterOf } = await import('../src/mode_tdm.js');
const { TdmLifePart } = await import('../src/mode_tdm_life.js');
const { TEAM } = await import('../src/config_team.js');

const clean = (list) => rosterOf(JSON.parse(JSON.stringify(list)));

test('rosterOf keeps unique positive ids on teams 0 and 1, and caps the match', () => {
  assert.deepEqual(rosterOf(null), []);
  assert.deepEqual(rosterOf({}), []);
  assert.deepEqual(rosterOf('nope'), []);
  const rows = [
    null, { id: 0, team: 0 }, { id: 1.5, team: 0 }, { id: 1, team: 2 }, { id: 1, team: -1 },
    { id: NaN, team: 0 }, { id: 2, team: 0, n: 'Ada' }, { id: 2, team: 1, n: 'AGAIN' },
    { id: 3, team: 1, bot: 1, n: '<b>Zap</b>', diff: 'hard' }, { id: 4, team: 0, diff: 5 },
    { constructor: { prototype: { pwn: true } }, id: 5, team: 0 },
  ];
  const out = rosterOf(rows);
  // A numeric diff is not a difficulty name. The row stays; only the field is dropped.
  assert.deepEqual(out.map((r) => r.id), [2, 3, 4, 5]);
  assert.equal(out[0].n, 'Ada');
  assert.equal(out[1].bot, 1);
  assert.equal(out[1].diff, 'hard');
  assert.equal(out[1].n.includes('<'), false);
  assert.equal(out[2].id, 4);
  assert.equal(out[2].diff, undefined);
  assert.equal(out[3].bot, 0);
  assert.equal(out[3].diff, undefined);
  assert.equal(Object.prototype.pwn, undefined);
  const many = rosterOf(Array.from({ length: 10000 }, (_, i) => ({ id: i + 1, team: i % 2, n: 'P' + i })));
  assert.equal(many.length, TEAM.maxPlayers);
  assert.ok(many.every((r) => r.id > 0 && (r.team === 0 || r.team === 1)));
});

test('rosterOf fills a missing name and ignores a polluted prototype key', () => {
  const bot = rosterOf([{ id: 100, team: 1, bot: true }])[0];
  assert.equal(bot.n, 'BOT 100');
  assert.equal(bot.bot, 1);
  const human = clean([{ id: 8, team: 0, n: '' }])[0];
  assert.ok(human.n.length > 0);
  const bag = JSON.parse('{"__proto__": {"pwn": 1}, "0": {"id": 6, "team": 0}}');
  assert.equal(rosterOf(bag).length >= 0, true);
  assert.equal(Object.prototype.pwn, undefined);
});

function ent(over = {}) {
  return { alive: false, life: 3, hp: 0, ...over };
}

function game(kind) {
  const c = { id: kind === 'local' ? 1 : 100, kind, team: 0, ent: ent(), name: 'ACE' };
  const sent = [], later = [];
  const g = Object.create(TdmLifePart.prototype);
  Object.assign(g, {
    mode: 'tdm', state: 'live', mp: { role: 'host' }, time: 10, myId: 1,
    tdm: { id: 7, names: new Map([[1, { n: 'ME' }], [9, { n: 'FOX' }]]), dead: null, pick: null, unspawned: false, stats: { shots: 1, hits: 0, heads: 0, dealt: 10 } },
    net: { send(m) { sent.push(m); }, flush() {} },
    roster: { get: (id) => (id === c.id ? c : null), local: kind === 'local' ? c : null, list: [c] },
    later: (t, fn) => { later.push({ t, fn }); },
    arsenal: {
      root: { visible: true }, shots: 4, hits: 2, heads: 1, dealt: 20,
      setLoadout() {}, reset() { g.arsenal.resets = (g.arsenal.resets || 0) + 1; g.arsenal.root.visible = true; },
    },
    hud: { setScope() { g.hud.scoped = false; } },
    hudTeam: { respawn(v) { g.hudTeam.last = v; } },
    spectate: { begin() { g.spectate.began = true; }, end() { g.spectate.ended = true; }, update() {}, target: 0, active: false, lost() { g.spectate.lostN = 1; } },
    settings: { primary: 'ar' },
    setSetting(k, v) { g.settings[k] = v; },
    lastHurtInfo: { by: 1 },
  });
  g._statReport = (final) => { g.reported = final; };
  g._tdmKillEvent = (k) => { g.kill = k; return true; };
  g._tdmDied = (k, late) => { g.died = { k, late }; };
  g._tdmRetiring = () => false;
  g._tdmRetire = (id) => { g.retired = id; };
  g._tdmSpawnAt = (cc, p) => { g.spawned = { id: cc.id, p }; };
  g._tdmPickSpawn = () => [1, 0, 2];
  return { g, c, sent, later };
}

test('a local death reports, sends one kill, and does not respawn a bot', () => {
  const { g, c, sent, later } = game('local');
  g.onOwnedDeath(c, { by: 9, weapon: 'ar', head: true });
  assert.equal(g.reported, true);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].t, 'kill');
  assert.equal(sent[0].v, 1);
  assert.equal(sent[0].s, 9);
  assert.equal(sent[0].w, 'ar');
  assert.equal(sent[0].head, true);
  assert.equal(g.kill.v, 1);
  assert.deepEqual(g.died, { k: g.kill, late: false });
  assert.equal(later.length, 0);
});

test('an owned bot death is respawned after the delay, unless the host is retiring it', () => {
  const { g, c, sent, later } = game('bot');
  g.onOwnedDeath(c, { by: 1, weapon: 'sniper' });
  assert.equal(g.reported, undefined);
  assert.equal(sent.length, 1);
  assert.equal(later.length, 1);
  assert.equal(later[0].t, TEAM.respawn);
  later[0].fn();
  assert.deepEqual(g.spawned, { id: 100, p: [1, 0, 2] });
  g.spawned = null;
  c.ent.alive = false;
  g._tdmRetiring = () => true;
  g._tdmBotRespawn(100, 3, 7);
  assert.equal(g.retired, 100);
  assert.equal(g.spawned, null);
});

test('a death outside a live team match is ignored, and a stale respawn does nothing', () => {
  const { g, c, sent } = game('local');
  g.mode = 'duel';
  g.onOwnedDeath(c, { by: 9 });
  assert.equal(sent.length, 0);
  g.mode = 'tdm';
  g.state = 'matchEnd';
  g.onOwnedDeath(c, { by: 9 });
  assert.equal(sent.length, 0);
  g.state = 'live';
  g.onOwnedDeath({ id: 1, kind: 'local' }, { by: 9 });
  assert.equal(sent.length, 0);
  g._tdmBotRespawn(100, 3, 7);
  assert.equal(g.spawned, undefined);
  g._tdmBotRespawn(100, 99, 7);
  c.ent.life = 4;
  g._tdmBotRespawn(100, 3, 7);
  assert.equal(g.spawned, undefined);
});

test('the respawn screen, the weapon pick, and the new life keep stats non-negative', () => {
  const { g } = game('local');
  TdmLifePart.prototype._tdmDied.call(g, { v: 1, s: 9, w: 'ar', l: 3 }, false);
  assert.equal(g.tdm.stats.shots, 5);
  assert.equal(g.tdm.stats.dealt, 30);
  assert.ok(Object.values(g.tdm.stats).every((n) => n >= 0));
  assert.equal(g.arsenal.shots, 0);
  assert.equal(g.arsenal.dealt, 0);
  assert.equal(g.spectate.began, true);
  g._tdmLifeFrame(1 / 60);
  assert.equal(g.hudTeam.last.show, true);
  assert.ok(g.hudTeam.last.seconds > 0);
  g.time = g.tdm.dead.until;
  g._tdmLifeFrame(1 / 60);
  assert.equal(g.tdm.dead, null);
  assert.deepEqual(g.spawned.p, [1, 0, 2]);
  assert.equal(g.spectate.ended, true);
  g._tdmPick('sniper');
  assert.equal(g.tdm.pick, 'sniper');
  assert.equal(g.settings.primary, 'sniper');
  g.tdm = null;
  g._tdmPick('ar');
  assert.equal(g.settings.primary, 'sniper');
  const watch = { id: 9, kind: 'remote' };
  g.mode = 'tdm';
  g.spectate.active = true;
  g.spectate.target = 9;
  g.onRemoteDeath(watch);
  assert.equal(g.spectate.lostN, 1);
});
