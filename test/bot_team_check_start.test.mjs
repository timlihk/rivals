// tools/bot-team-check.mjs starts a team match on a page whose menu has not built an arena yet. A soldier
// asked for before the arena exists fails in src/soldier_materials.js, so the tool's page-side start has to
// build the arena first, as the lobby does (prepareMatch, or ensureArena when the page has no gate).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { requireModelMaterials } from '../src/soldier_materials.js';
import { teamStartExpr } from '../tools/bot-team-check.mjs';

const ROSTER = [{ id: 1, n: 'YOU', team: 0, bot: 0 },
  { id: 100, n: 'BOT0', team: 0, bot: 1, diff: 'normal' }, { id: 101, n: 'BOT1', team: 1, bot: 1, diff: 'normal' }];

// a page that has not built an arena: game.MM appears with the arena, and a soldier asked for without it
// fails in the real guard
function page({ prepareMatch = true, arenaAsync = true } = {}) {
  const calls = [];
  const g = {
    MM: null,
    async prepareMatch() { calls.push('prepareMatch'); this.MM = { anod: {} }; return { warmed: true }; },
    async ensureArenaAsync() { calls.push('ensureArenaAsync'); this.MM = { anod: {} }; },
    ensureArena() { calls.push('ensureArena'); this.MM = { anod: {} }; },
    async ensurePool(n) { calls.push('ensurePool'); requireModelMaterials(this.MM); return n; },
    teamStart() { calls.push('teamStart'); requireModelMaterials(this.MM); return true; },
  };
  if (!prepareMatch) delete g.prepareMatch;
  if (!arenaAsync) delete g.ensureArenaAsync;
  return { g, calls };
}

const start = (g, map) => vm.runInNewContext(teamStartExpr(map, ROSTER), { __game: g });

test('the tool builds the arena before it asks for soldiers', async () => {
  const { g, calls } = page();
  assert.equal(await start(g, 'pier'), true, 'teamStart accepted the roster');
  assert.ok(calls.includes('prepareMatch'), 'the lobby gate ran: ' + calls.join(' > '));
  assert.ok(calls.indexOf('prepareMatch') < calls.indexOf('ensurePool'), calls.join(' > '));
  assert.equal(calls.at(-1), 'teamStart');
});

test('a page without prepareMatch gets its arena built before the soldiers', async () => {
  const { g, calls } = page({ prepareMatch: false });
  assert.equal(await start(g, 'town'), true, 'teamStart accepted the roster');
  assert.ok(calls.includes('ensureArenaAsync'), calls.join(' > '));
  assert.ok(calls.indexOf('ensureArenaAsync') < calls.indexOf('ensurePool'), calls.join(' > '));
});

test('a page with only the synchronous arena build gets it before the soldiers', async () => {
  const { g, calls } = page({ prepareMatch: false, arenaAsync: false });
  assert.equal(await start(g, 'pier'), true, 'teamStart accepted the roster');
  assert.ok(calls.includes('ensureArena'), calls.join(' > '));
  assert.ok(calls.indexOf('ensureArena') < calls.indexOf('ensurePool'), calls.join(' > '));
});
