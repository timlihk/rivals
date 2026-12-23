// Cache Storage is optional. A hit must still return a reader; a bad hit must not stick.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildPack } from '../src/asset_pack_codec.js';
import { loadPack } from '../src/asset_pack.js';
import { createPackCache } from '../src/asset_pack_cache.js';

const digest = (bytes) => Promise.resolve(createHash('sha256').update(bytes).digest('hex'));

function memoryCaches() {
  const store = new Map();
  return {
    store,
    async open() {
      return {
        async match(url) {
          const hit = store.get(url);
          return hit ? hit.clone() : undefined;
        },
        async put(url, response) { store.set(url, response); },
        async delete(url) { store.delete(url); },
      };
    },
  };
}

function responseOf(bytes) {
  return { ok: true, body: { getReader: () => readerOf([bytes]) } };
}

function readerOf(chunks) {
  let i = 0;
  return {
    async read() {
      if (i >= chunks.length) return { done: true };
      return { done: false, value: chunks[i++] };
    },
  };
}

async function builtPack() {
  const payload = new Uint8Array([4, 5, 6, 0, 255]);
  const built = await buildPack({ name: 'audio', files: [{ name: 'sfx/shot.mp3', bytes: payload }] }, { digest });
  return { payload, built };
}

test('missing or throwing storage is a no-op', async () => {
  const absent = createPackCache(null);
  assert.equal(await absent.match('/packs/a'), null);
  assert.equal(await absent.put('/packs/a', new Uint8Array([1])), false);
  assert.equal(await absent.remove('/packs/a'), false);
  if (!globalThis.caches) {
    const implicit = createPackCache();
    assert.equal(await implicit.match('/packs/a'), null);
    assert.equal(await implicit.put('/packs/a', new Uint8Array([1])), false);
  }
  const closed = createPackCache({ open: async () => { throw new Error('denied'); } });
  assert.equal(await closed.match('/packs/a'), null);
  assert.equal(await closed.put('/packs/a', new Uint8Array([1])), false);
  assert.equal(await closed.remove('/packs/a'), false);
  const memory = createPackCache(memoryCaches());
  assert.equal(await memory.put('/packs/a', 'not-bytes'), false);
});

test('a verified pack is reused, and a bad cache entry falls through to the network', async () => {
  const { payload, built } = await builtPack();
  const api = memoryCaches();
  const cache = createPackCache(api);
  let fetches = 0;
  const first = await loadPack(built.entry, {
    cache, digest, sleep: async () => {},
    fetch: async () => { fetches += 1; return responseOf(built.bytes); },
  });
  assert.equal(first.ok, true);
  assert.equal(first.verified, true);
  assert.equal(first.file, built.entry.file);
  assert.equal(fetches, 1);
  assert.equal(api.store.size, 1);
  const second = await loadPack(built.entry, {
    cache, digest, sleep: async () => {},
    fetch: async () => { fetches += 1; throw new Error('network should not run'); },
  });
  assert.equal(fetches, 1);
  assert.equal(second.ok, true);
  assert.equal(second.file, built.entry.file);
  assert.deepEqual(new Uint8Array(second.reader.getArrayBuffer('sfx/shot.mp3')), payload);

  const url = '/packs/' + built.entry.file;
  api.store.set(url, new Response(new Uint8Array([1, 2, 3])));
  const healed = await loadPack(built.entry, {
    cache, digest, sleep: async () => {},
    fetch: async () => { fetches += 1; return responseOf(built.bytes); },
  });
  assert.equal(healed.ok, true);
  assert.equal(fetches, 2);
  assert.deepEqual(new Uint8Array(await (await api.store.get(url).clone()).arrayBuffer()), built.bytes);
});

test('an unverified body is not stored, and a throwing put still returns the reader', async () => {
  const { built } = await builtPack();
  const puts = [];
  const skip = createPackCache({
    async open() {
      return {
        async match() { return undefined; },
        async put(url) { puts.push(url); },
        async delete() { return false; },
      };
    },
  });
  const soft = await loadPack(built.entry, {
    cache: skip, digest: null, sleep: async () => {},
    fetch: async () => responseOf(built.bytes),
  });
  assert.equal(soft.ok, true);
  assert.equal(soft.verified, false);
  assert.equal(puts.length, 0);

  const quota = createPackCache({
    async open() {
      return {
        async match() { return undefined; },
        async put() { throw new Error('quota'); },
        async delete() { return false; },
      };
    },
  });
  const kept = await loadPack(built.entry, {
    cache: quota, digest, sleep: async () => {},
    fetch: async () => responseOf(built.bytes),
  });
  assert.equal(kept.ok, true);
  assert.equal(kept.verified, true);
  assert.equal(kept.reader.ok, true);
});
