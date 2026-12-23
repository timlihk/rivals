// Flat nav storage (src/nav_store.js): node views, link costs, growth past the build's spare capacity and
// restore() back to the grid as built.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NavStore, LINK_UP, LINK_DROP, LINK_DIAG, LINK_SQRT2 } from '../src/nav_store.js';
import { loadMaps } from './helpers/map_harness.mjs';
import { graphDigest, queryDigest } from './helpers/nav_digest.mjs';
import { NavPatcher } from '../src/destruct_nav.js';

const store = (cell = 0.5) => { const s = new NavStore(); s.cell = cell; s.minX = -1; s.minZ = 2; s.nx = 4; s.nz = 4; s._initStore(cell, 16, 2, 2); return s; };

test('node(id) is one object per id, null for -1, and dropped by truncate', () => {
  const s = store();
  for (let i = 0; i < 5; i++) s.addNode(i * 0.5, i, 4 - i); // grows past the 2-node first guess
  assert.equal(s.count, 5);
  const a = s.node(3);
  assert.deepEqual({ ...a }, { id: 3, x: -1 + 3.5 * 0.5, z: 2 + 1.5 * 0.5, h: 1.5 });
  assert.equal(s.node(3), a, 'same view for the same id');
  assert.equal(s.node(-1), null);
  s.truncate(3, 0);
  assert.equal(s.count, 3);
  s.addNode(9, 1, 1);
  assert.notEqual(s.node(3), a, 'a reused id gets a fresh view');
  assert.equal(s.node(3).h, 9);
  assert.equal(s.dead[3], 0);
});

test('linkCost reproduces the build arithmetic for every link kind', () => {
  const cell = 0.5, s = store(cell);
  s.addNode(1, 0, 0); s.addNode(1.8, 1, 0); s.addNode(-2.3, 1, 1);
  const kinds = [0, LINK_DIAG, LINK_DIAG | LINK_SQRT2, LINK_UP, LINK_UP | LINK_DIAG, LINK_DROP, LINK_DROP | LINK_DIAG | LINK_SQRT2];
  for (const f of kinds) s.addLink(f & LINK_DROP ? 2 : 1, f);
  s.linkLo[0] = 0; s.linkHi[0] = s.linkTop;
  const dh = Math.abs(-2.3 - 1);
  const want = [cell, cell * 1.4142, cell * Math.SQRT2, cell + 2.5, cell * 1.4142 + 2.5, cell + 1 + dh * 0.3, cell * Math.SQRT2 + 1 + dh * 0.3];
  kinds.forEach((f, k) => assert.equal(s.linkCost(0, k), want[k], `flags ${f}`));
  assert.deepEqual(kinds.map((f, k) => s.linkJump(k)), kinds.map((f) => !!(f & LINK_UP)));
  assert.ok(s.hasLink(0, 2) && !s.hasLink(0, 0));
  assert.deepEqual(s.linksOf(0), [1, 1, 1, 1, 1, 2, 2]);
});

test('many patches grow the arrays past their spare room, and restore() gives back the grid as built', async () => {
  const H = await loadMaps();
  const { nav, physics, map } = H.build('town');
  const before = graphDigest(nav), q0 = queryDigest(nav, map.bounds, 5, 40);
  const cap = nav.linkTo.length, nodeCap = nav.nodeH.length;
  const solids = physics.solids, keep = solids.slice(), patcher = new NavPatcher(nav);
  const picks = solids.filter((c) => c.maxX - c.minX < 2.5 && c.maxZ - c.minZ < 2.5 && c.maxY - c.minY < 1.6).slice(0, 150);
  assert.ok(picks.length >= 100, `town has small props (${picks.length})`);
  for (const c of picks) { solids.splice(solids.indexOf(c), 1); patcher.patch(c, 0.6); }
  assert.ok(nav.linkTo.length > cap || nav.nodeH.length > nodeCap, 'the patches outgrew the spare room');
  assert.ok(nav.g.length >= nav.count && nav.main.length >= nav.count, 'search buffers follow');
  assert.ok(nav.findPath(-20, 0, -20, 20, 0, 20) !== undefined);
  solids.length = 0; for (const c of keep) solids.push(c);
  patcher.restore();
  assert.deepEqual(graphDigest(nav), before);
  assert.deepEqual(queryDigest(nav, map.bounds, 5, 40), q0);
});
