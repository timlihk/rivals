// Pack selection pipelining (src/asset_pack_session.js): the next packs are requested while the current one is
// decoded, packs are still decoded one at a time in selection order, progress never goes backwards, and an
// abandoned selection releases the readers it fetched ahead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileNameFor, ASSET_PACK_CONFIG } from '../src/asset_pack_format.js';
import { createPackSession } from '../src/asset_pack_session.js';
import { selectPacks } from '../src/asset_pack_plan.js';

const manifestFor = (spec) => {
  const packs = {};
  for (const name of selectPacks(spec)) packs[name] = { name, file: fileNameFor(name, 'ab'.repeat(32)), bytes: 100, sha256: 'ab'.repeat(32) };
  return { build: 'test', packs };
};
const spec = { map: 'town', quality: 'tablet', touch: true, primary: 'ar' };

test('the next packs are requested while one is decoded, decode order and progress are kept', async () => {
  const manifest = manifestFor(spec), names = Object.keys(manifest.packs);
  assert.ok(names.length >= 4, 'town on a tablet selects several packs');
  const events = [], progress = [];
  const session = createPackSession({ manifest, loadNamedPack: async (_, name, { onProgress }) => {
    events.push('fetch ' + name);
    await new Promise((r) => setTimeout(r, 2));
    onProgress({ loaded: 60 });
    return { ok: true, reader: { release() {} } };
  } });
  await session.begin(spec, async (name) => {
    events.push('decode ' + name);
    await new Promise((r) => setTimeout(r, 5));
    events.push('decoded ' + name);
  }, (f) => progress.push(f));
  const decodes = events.filter((e) => e.startsWith('decode ')).map((e) => e.slice(7));
  assert.deepEqual(decodes, names, 'decoded in selection order');
  const fetches = events.filter((e) => e.startsWith('fetch ')).map((e) => e.slice(6));
  assert.deepEqual(fetches, names, 'requested in selection order, each once');
  // the second pack is requested before the first one has finished decoding
  assert.ok(events.indexOf('fetch ' + names[1]) < events.indexOf('decoded ' + names[0]));
  // never more than prefetchAhead packs requested beyond the one being decoded
  for (let i = 0; i < names.length; i++) {
    const at = events.indexOf('decode ' + names[i]);
    const requested = events.slice(0, at).filter((e) => e.startsWith('fetch ')).length;
    assert.ok(requested <= i + 1 + ASSET_PACK_CONFIG.prefetchAhead);
  }
  for (let i = 1; i < events.length; i++) {
    if (!events[i].startsWith('decode ')) continue;
    const prev = events.slice(0, i).filter((e) => e.startsWith('decode') || e.startsWith('decoded'));
    assert.ok(prev.length === 0 || prev[prev.length - 1].startsWith('decoded '), 'one decode at a time');
  }
  assert.deepEqual(progress, [...progress].sort((a, b) => a - b));
  assert.equal(progress.at(-1), 1);
});

test('a selection replaced mid-way releases the packs it fetched ahead', async () => {
  const manifest = manifestFor(spec);
  let released = 0, decodes = 0, session;
  session = createPackSession({ manifest, loadNamedPack: async () => ({ ok: true, reader: { release() { released++; } } }) });
  const first = session.begin(spec, async () => {
    decodes++;
    if (decodes === 1) await session.begin({ ...spec, map: 'nowhere-at-all' });
  });
  await first;
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(released >= ASSET_PACK_CONFIG.prefetchAhead, 'released ' + released);
  assert.equal(decodes, 1);
});

test('packs outside the priority set are not fetched ahead', async () => {
  const manifest = manifestFor(spec), names = Object.keys(manifest.packs);
  const priority = new Set(names.slice(0, 2));
  const events = [];
  const session = createPackSession({ manifest, loadNamedPack: async (_, name) => { events.push('fetch ' + name); return { ok: true, reader: { release() {} } }; } });
  await session.begin(spec, async (name) => { events.push('decode ' + name); }, null, priority);
  for (let i = 2; i < names.length; i++) {
    assert.ok(events.indexOf('fetch ' + names[i]) > events.indexOf('decode ' + names[i - 1]), names[i] + ' waited for its turn');
  }
});
