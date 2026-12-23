// Unit tests for src/roster_ents.js: combatant pooling, validation, ownership, release and net rate updates.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const ASSET = /\.(glb|hdr|bin|jpe?g|png|webp)$/, BINARY = /\.(glb|hdr|bin)$/;
registerHooks({
  resolve: (spec, ctx, next) => {
    if (/soldier_asset\.js$/.test(spec)) return { url: 'stub:soldier_asset', shortCircuit: true };
    if (ASSET.test(spec)) return { url: 'stub:' + spec, shortCircuit: true };
    return next(spec, ctx);
  },
  load: (url, ctx, next) => {
    if (url === 'stub:soldier_asset') {
      return { format: 'module', source: 'export function withSoldierAsset() {} export function setSoldierTextureTier() {}', shortCircuit: true };
    }
    if (url.startsWith('stub:')) {
      return { format: 'module', source: BINARY.test(url) ? 'export default new Uint8Array(0);' : 'export default "";', shortCircuit: true };
    }
    return next(url, ctx);
  },
});

const { RosterEntsPart } = await import('../src/roster_ents.js');
const { mixin } = await import('../src/mixin.js');
const { Roster } = await import('../src/combatants.js');
const { DIFFICULTY } = await import('../src/config.js');
const { TEAM } = await import('../src/config_team.js');

function fakeBot(id = 0) {
  const bot = {
    id,
    team: -1,
    name: '',
    remote: false,
    diff: DIFFICULTY.normal,
    life: 0,
    alive: false,
    hp: 0,
    protectedUntil: 0,
    slideSnd: null,
    glint: { hide() {} },
    game: { audio: { loop: () => ({ set() {} }) } },
    model: { root: { visible: false } },
    setTeam(t) { this.team = t; },
  };
  return bot;
}

class StubGame {
  constructor(over = {}) {
    this.mode = 'tdm';
    this.player = { id: 1 };
    this.roster = new Roster();
    this.roster.me = 1;
    this.net = { rate: null, tickMode: false };
    this.forgotten = [];
    this.resetPuppets = [];
    this.gadgets = { forget: (id) => this.forgotten.push(id) };
    this.netSync = { resetPuppet: (b) => this.resetPuppets.push(b) };
    this._made = 0;
    this._newPoolBot = () => {
      const b = fakeBot(++this._made);
      this.pool.all.push(b);
      return b;
    };
    Object.assign(this, over);
  }
}
mixin(StubGame, RosterEntsPart);

test('pool initializes lazily from _bot and ensurePool grows up to TEAM.maxPlayers with progress', async () => {
  const prevRaf = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = (cb) => setImmediate(cb);
  try {
    const duelBot = fakeBot(99);
    const g = new StubGame({ _bot: duelBot });
    assert.deepEqual(g.pool.all, [duelBot]);
    assert.deepEqual(g.pool.free, []);

    const progress = [];
    const total = await g.ensurePool(3, (p) => progress.push(p));
    assert.equal(total, 3);
    assert.equal(g.pool.free.length, 2);
    assert.deepEqual(progress, [0.5, 1]);

    // Clamps above TEAM.maxPlayers and ignores negative counts
    assert.equal(await g.ensurePool(-5), 3);
    assert.equal(await g.ensurePool(999), TEAM.maxPlayers);
    assert.equal(g.pool.all.length, TEAM.maxPlayers);
  } finally {
    globalThis.requestAnimationFrame = prevRaf;
  }
});

test('addCombatant rejects invalid inputs and configures team, remote ownership, difficulty and rates', () => {
  const g = new StubGame();
  assert.equal(g.addCombatant(null), null);
  assert.equal(g.addCombatant({ id: 0, kind: 'bot', owner: 1 }), null);
  assert.equal(g.addCombatant({ id: -2, kind: 'bot', owner: 1 }), null);
  assert.equal(g.addCombatant({ id: 2, kind: 'local', owner: 1 }), null);
  assert.equal(g.addCombatant({ id: 2, kind: 'bot', owner: '1' }), null);

  // Local-owned AI bot -> remote === false, out-of-range team falls back to -1
  const c1 = g.addCombatant({ id: 2, team: 9, kind: 'bot', owner: 1, name: 'Alpha', diff: 'hard' });
  assert.ok(c1);
  assert.equal(c1.team, -1);
  assert.equal(c1.ent.remote, false);
  assert.equal(c1.ent.diff, DIFFICULTY.hard);
  assert.equal(c1.ent.model.root.visible, true);
  assert.equal(g.net.tickMode, true);
  assert.ok(g.netRate.stateHz > 0);

  // Remote-owned combatant -> remote === true, unknown diff falls back to default, non-string name -> ''
  const c2 = g.addCombatant({ id: 3, team: 1, kind: 'remote', owner: 5, name: 123, diff: 'bogus' });
  assert.equal(c2.team, 1);
  assert.equal(c2.ent.remote, true);
  assert.equal(c2.ent.name, '');
  assert.equal(c2.ent.diff, DIFFICULTY[TEAM.defaultDiff] || DIFFICULTY.normal);
});

test('addCombatant replaces existing id cleanly and removeCombatant recycles bot to pool', () => {
  const g = new StubGame();
  let stoppedSlide = 0;
  const c1 = g.addCombatant({ id: 4, team: 0, kind: 'bot', owner: 1, name: 'First' });
  const firstEnt = c1.ent;
  firstEnt.slideSnd = { stop() { stoppedSlide++; } };

  // Re-adding id 4 releases the previous bot and reuses it from pool.free
  const c2 = g.addCombatant({ id: 4, team: 1, kind: 'remote', owner: 2, name: 'Second' });
  assert.equal(c2.ent, firstEnt);
  assert.equal(stoppedSlide, 1);
  assert.equal(c2.ent.slideSnd, null);
  assert.equal(c2.ent.team, 1);
  assert.equal(c2.ent.remote, true);
  assert.ok(g.forgotten.includes(4));

  // Removing returns it to pool.free and hides it
  g.removeCombatant(4);
  assert.equal(g.roster.get(4), null);
  assert.equal(firstEnt.model.root.visible, false);
  assert.equal(firstEnt.remote, false);
  assert.equal(g.pool.free.includes(firstEnt), true);

  // Removing unknown id is a no-op
  assert.doesNotThrow(() => g.removeCombatant(999));
});

test('_claim, _releaseAll and duel-mode _updateRates manage pool membership cleanly', () => {
  const g = new StubGame({ mode: 'duel' });
  const b1 = fakeBot(10);
  const b2 = fakeBot(11);
  g._claim(null); // no-op
  g._claim(b1);
  assert.equal(g.pool.all.includes(b1), true);
  assert.equal(g.pool.free.includes(b1), false);
  assert.equal(b1.team, -1);
  assert.equal(b1.model.root.visible, true);

  g.pool.all.push(b2);
  g._releaseAll();
  assert.equal(g.pool.free.includes(b1), true);
  assert.equal(g.pool.free.includes(b2), true);
  assert.equal(b1.model.root.visible, false);

  g._updateRates();
  assert.equal(g.net.tickMode, false);
});
