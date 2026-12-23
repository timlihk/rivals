// Pack session blocking/optional split, the per-map `only` filter (pier plans no environment packs),
// parallel blocking fetches and abandonment of optional packs (src/asset_pack_session.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileNameFor } from '../src/asset_pack_format.js';
import { selectPacks } from '../src/asset_pack_plan.js';
import { createPackSession } from '../src/asset_pack_session.js';

const sha = 'ab'.repeat(32);
const manifestFor = (names) => {
  const packs = {};
  for (const name of names) packs[name] = { name, file: fileNameFor(name, sha), bytes: 100, sha256: sha };
  return { build: 'test', packs };
};
const ticks = async (n = 8) => { for (let i = 0; i < n; i++) await Promise.resolve(); };
const baseSpec = { map: 'town', quality: 'tablet', touch: true, primary: 'ar' };

test('blocking packs are requested in parallel and whenBlocking resolves before a pending optional pack', async () => {
  // Old Town's optional scan packs (real-*) are left out of the manifest: this test gates the audio pack only
  const names = selectPacks(baseSpec).filter((n) => !n.startsWith('weapons-hd-') && !n.startsWith('real-'));
  const blocking = ['tex-tablet-base', 'weapons'];
  const manifest = manifestFor(names);
  const gates = {};
  let audioBound = 0;
  const released = [], started = [], decodes = [];
  const session = createPackSession({
    manifest,
    loadNamedPack: (_, name) => {
      started.push(name);
      return new Promise((resolve) => { gates[name] = () => resolve({ ok: true, reader: { release() { released.push(name); } } }); });
    },
    onAudio: () => { audioBound++; },
  });
  const full = session.begin(baseSpec, async (name) => { decodes.push(name); }, null, new Set(blocking), new Set(['tex-tablet-base']));
  assert.deepEqual(started.slice().sort(), [...blocking].sort(), 'blocking packs requested together, optional not yet');
  gates['tex-tablet-base']();
  gates.weapons();
  await session.whenBlocking();
  assert.deepEqual(decodes, ['tex-tablet-base', 'weapons']);
  await ticks();
  assert.equal(started.includes('audio'), true, 'optional fetch starts after the blocking set is decoded');
  assert.equal(audioBound, 0);
  assert.equal(session.reader('audio'), null, 'optional pack is not resident yet');
  gates.audio();
  await full;
  assert.ok(session.reader('audio'));
  assert.equal(audioBound, 1, 'audio binds when its optional pack arrives');
  assert.deepEqual(released, []);
});

test('only filters environment and prop packs the arena does not plan, keeping weapons and audio', async () => {
  const spec = { map: 'pier', quality: 'tablet', touch: true, primary: 'ar' };
  const names = [...selectPacks(spec)];
  assert.ok(names.some((n) => n.startsWith('sky-')), 'the planner still names legacy pier environment packs');
  const manifest = manifestFor(names);
  const loaded = [], seen = [];
  const session = createPackSession({
    manifest,
    loadNamedPack: async (_, name) => { loaded.push(name); return { ok: true, reader: { release() {} } }; },
  });
  await session.begin(spec, async (name) => { seen.push(name); }, null,
    new Set(['weapons', 'vehicles']), new Set());
  assert.ok(loaded.every((n) => !/^(sky|tex|props)-/.test(n)), 'unrequested environment packs were never fetched');
  assert.ok(loaded.includes('weapons') && loaded.includes('audio'));
  assert.equal(seen.includes('weapons'), true);
});

test('an abandoned selection drops a late optional pack reader and does not resurrect it', async () => {
  // Old Town's optional scan packs (real-*) are left out of the manifest: this test gates the audio pack only
  const names = selectPacks(baseSpec).filter((n) => !n.startsWith('weapons-hd-') && !n.startsWith('real-'));
  const manifest = manifestFor(names);
  const gates = [], released = [];
  const session = createPackSession({
    manifest,
    loadNamedPack: async (_, name) => {
      if (name === 'audio') await new Promise((r) => { gates.push(r); });
      return { ok: true, reader: { release() { released.push(name); } } };
    },
  });
  const old = session.begin(baseSpec, async () => {}, null, new Set(['tex-tablet-base', 'weapons']), new Set(['tex-tablet-base']));
  await session.whenBlocking();
  await ticks();
  assert.equal(gates.length, 1, 'old optional audio fetch is in flight');
  const next = session.begin({ map: 'pier', quality: 'tablet', touch: true, primary: 'ar' }, async () => {}, null, new Set(['weapons']), new Set());
  next.catch(() => {});
  gates[0]();
  await old;
  await ticks();
  assert.ok(released.includes('audio'), 'late optional reader was released');
  assert.equal(session.reader('audio'), null);
});
