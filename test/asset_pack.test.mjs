// Pack bytes, loader fallbacks, and the progress reducer. Node stands in for the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ASSET_PACK_CONFIG, backoffMs, digestSha256, initialLoadState, packFallback, reduceLoad } from '../src/asset_pack_format.js';
import { buildPack, parsePack, verifyPack } from '../src/asset_pack_codec.js';
import { createAssetReader, loadNamedPack, loadPack, packsToRelease, selectPacks } from '../src/asset_pack.js';
import { createPackCache } from '../src/asset_pack_cache.js';

const C = ASSET_PACK_CONFIG;
const digest = (bytes) => Promise.resolve(createHash('sha256').update(bytes).digest('hex'));

function readerOf(chunks, failAt) {
  let i = 0;
  return {
    async read() {
      if (failAt != null && i === failAt) throw new Error('dropped');
      if (i >= chunks.length) return { done: true };
      return { done: false, value: chunks[i++] };
    },
  };
}

function responseOf(bytes, chunks) {
  const parts = chunks || [bytes];
  return { ok: true, body: { getReader: () => readerOf(parts) } };
}

function quiet(extra = {}) {
  return { sleep: async () => {}, random: () => 0.5, cache: createPackCache(null), digest, ...extra };
}

async function sample() {
  const payload = new Uint8Array([0, 255, 1, 2, 3]);
  const built = await buildPack({ name: 'props', files: [{ name: 'tex/floor.webp', bytes: payload }] }, { digest });
  assert.equal(built.ok, true);
  return { payload, built };
}

test('build, parse, and read round-trip the bytes, including a zero-length asset', async () => {
  const payload = new Uint8Array([0, 255, 9]);
  const files = [
    { name: 'z.bin', bytes: payload },
    { name: 'a.bin', bytes: new Uint8Array(0) },
  ];
  const order = files.map((file) => file.name);
  const built = await buildPack({ name: 'props', files }, { digest });
  const again = await buildPack({ name: 'props', files: files.map((file) => ({ ...file })) }, { digest });
  assert.deepEqual(files.map((file) => file.name), order);
  assert.deepEqual(again.bytes, built.bytes);
  assert.equal(again.entry.file, built.entry.file);
  const parsed = parsePack(built.bytes);
  assert.deepEqual(parsed.index.assets.map((asset) => asset.name), ['a.bin', 'z.bin']);
  const verified = await verifyPack(parsed, built.entry, digest);
  assert.equal(verified.verified, true);
  const reader = createAssetReader(verified);
  const view = new Uint8Array(reader.getArrayBuffer('z.bin'));
  assert.deepEqual(view, payload);
  view[0] = 9;
  assert.equal(new Uint8Array(reader.getArrayBuffer('z.bin'))[0], 0);
  assert.equal(reader.getArrayBuffer('a.bin').byteLength, 0);
  assert.equal(reader.getArrayBuffer('missing'), null);
  const blob = reader.getBlob('z.bin');
  assert.equal(blob.type, C.packContentType);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), payload);
  const web = await buildPack({ name: 'props', files: [{ name: 'tex/floor.webp', bytes: payload }] }, { digest });
  const webReader = createAssetReader(await verifyPack(parsePack(web.bytes), web.entry, digest));
  assert.equal(webReader.getBlob('tex/floor.webp').type, 'image/webp');
});

test('an asset named with __proto__ is data, not a prototype lookup', async () => {
  const name = 'x.__proto__';
  const built = await buildPack({ name: 'props', files: [{ name, bytes: Uint8Array.of(7) }] }, { digest });
  assert.equal(built.ok, true);
  const reader = createAssetReader(await verifyPack(parsePack(built.bytes), built.entry, digest));
  assert.deepEqual(new Uint8Array(reader.getArrayBuffer(name)), Uint8Array.of(7));
});

test('bad inputs and a damaged pack are refused without throwing', async () => {
  const { built } = await sample();
  assert.equal((await buildPack({ name: 'props', files: [{ name: 'a.bin', bytes: 'nope' }] }, { digest })).reason, 'invalid');
  const dup = [{ name: 'a.bin', bytes: Uint8Array.of(1) }, { name: 'a.bin', bytes: Uint8Array.of(2) }];
  assert.equal((await buildPack({ name: 'props', files: dup }, { digest })).reason, 'invalid');
  assert.equal(parsePack(new Uint8Array(0)).reason, 'truncated');
  assert.equal(parsePack(built.bytes.slice(0, built.bytes.length - 1)).reason, 'truncated');
  const extra = new Uint8Array(built.bytes.length + 1);
  extra.set(built.bytes);
  assert.equal(parsePack(extra).reason, 'corrupt');
  const magic = new Uint8Array(built.bytes);
  magic[0] = 0;
  assert.equal(parsePack(magic).reason, 'corrupt');
  const flipped = new Uint8Array(built.bytes);
  flipped[flipped.length - 1] ^= 0xff;
  const parsed = parsePack(flipped);
  assert.equal(parsed.ok, true);
  assert.equal((await verifyPack(parsed, built.entry, digest)).reason, 'integrity');
  const hex = await digestSha256(built.bytes);
  assert.equal(hex, createHash('sha256').update(built.bytes).digest('hex'));
  assert.equal(hex, built.entry.sha256);
  assert.equal(C.maxPackBytes, 26214400);
});

test('a short download is retried, then reported as truncated', async () => {
  const { built } = await sample();
  let calls = 0;
  const result = await loadPack(built.entry, quiet({
    maxAttempts: C.maxAttempts,
    fetch: async () => {
      calls += 1;
      return responseOf(built.bytes.slice(0, C.headerBytes));
    },
  }));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'truncated');
  assert.equal(result.reader, null);
  assert.equal(calls, C.maxAttempts);
});

test('a corrupt body and a hash mismatch are not retried', async () => {
  const { built } = await sample();
  const magic = new Uint8Array(built.bytes);
  magic[0] = 0;
  let calls = 0;
  const corrupt = await loadPack(built.entry, quiet({
    maxAttempts: 3,
    fetch: async () => { calls += 1; return responseOf(magic); },
  }));
  assert.equal(corrupt.reason, 'corrupt');
  assert.equal(calls, 1);
  const flipped = new Uint8Array(built.bytes);
  flipped[flipped.length - 1] ^= 0xff;
  calls = 0;
  const hashed = await loadPack(built.entry, quiet({
    maxAttempts: 3,
    fetch: async () => { calls += 1; return responseOf(flipped); },
  }));
  assert.equal(hashed.reason, 'integrity');
  assert.equal(calls, 1);
});

test('stream progress never moves backwards, and an overshoot is not reported', async () => {
  const { payload, built } = await sample();
  const seen = [];
  let calls = 0;
  const shared = new Uint8Array(built.bytes);
  const loaded = await loadPack(built.entry, quiet({
    onProgress: (snap) => {
      assert.equal(Object.isFrozen(snap), true);
      seen.push(snap);
    },
    fetch: async () => {
      calls += 1;
      if (calls === 1) return { ok: true, body: { getReader: () => readerOf([built.bytes.slice(0, 10), built.bytes.slice(10, 24)], 2) } };
      let step = 0;
      return {
        ok: true,
        body: {
          getReader: () => ({
            async read() {
              step += 1;
              if (step === 1) return { done: false, value: shared.subarray(0) };
              shared.fill(0);
              return { done: true };
            },
          }),
        },
      };
    },
  }));
  assert.equal(loaded.ok, true);
  assert.equal(loaded.verified, true);
  assert.equal(loaded.file, built.entry.file);
  assert.deepEqual(new Uint8Array(loaded.reader.getArrayBuffer('tex/floor.webp')), payload);
  assert.equal(calls, 2);
  for (let i = 1; i < seen.length; i++) {
    assert.ok(seen[i].loaded >= seen[i - 1].loaded);
    assert.ok(seen[i].fraction >= seen[i - 1].fraction);
    assert.ok(C.phaseRank[seen[i].phase] >= C.phaseRank[seen[i - 1].phase]);
  }
  assert.equal(seen[seen.length - 1].fraction, 1);
  const over = [];
  let overCalls = 0;
  const refused = await loadPack(built.entry, quiet({
    maxAttempts: 3,
    onProgress: (snap) => over.push(snap.loaded),
    fetch: async () => {
      overCalls += 1;
      return { ok: true, body: { getReader: () => readerOf([built.bytes.slice(0, 8), new Uint8Array(built.bytes.length)]) } };
    },
  }));
  assert.equal(refused.reason, 'integrity');
  assert.equal(overCalls, 1);
  assert.ok(Math.max(...over) <= 8);
});

test('network failures resolve to a fallback and do not throw', async () => {
  const { built } = await sample();
  let calls = 0;
  const down = await loadPack(built.entry, quiet({
    fetch: async () => { calls += 1; return { ok: false, status: 503 }; },
  }));
  assert.equal(down.reason, 'network');
  assert.equal(calls, C.maxAttempts);
  assert.equal((await loadPack(built.entry, quiet({ fetch: null, maxAttempts: 3 }))).reason, 'unavailable');
  const ac = new AbortController();
  ac.abort();
  calls = 0;
  const stopped = await loadPack(built.entry, quiet({
    signal: ac.signal,
    fetch: async () => { calls += 1; return responseOf(built.bytes); },
  }));
  assert.equal(stopped.reason, 'aborted');
  assert.equal(calls, 0);
  const missing = await loadNamedPack({ packs: {} }, 'props', quiet({ fetch: async () => responseOf(built.bytes) }));
  assert.equal(missing.reason, 'missing');
  const soft = await loadPack(built.entry, quiet({
    digest: null,
    fetch: async () => responseOf(built.bytes),
  }));
  assert.equal(soft.ok, true);
  assert.equal(soft.verified, false);
  assert.equal(packFallback('nope').reason, 'network');
});

test('a hung fetch becomes a timeout', async () => {
  const { built } = await sample();
  const result = await loadPack(built.entry, quiet({
    timeoutMs: 40,
    maxAttempts: 1,
    fetch: (url, opts) => new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(responseOf(built.bytes)), 5000);
      opts.signal.addEventListener('abort', () => {
        clearTimeout(timer);
        reject(new Error('aborted'));
      });
    }),
  }));
  assert.equal(result.reason, 'timeout');
});

test('image and audio decoders fail closed, and release drops the bytes', async () => {
  const { built } = await sample();
  const verified = await verifyPack(parsePack(built.bytes), built.entry, digest);
  let closes = 0;
  const bitmap = { close() { closes += 1; } };
  const reader = createAssetReader(verified, { decodeImage: async () => bitmap });
  assert.equal(await reader.getImageBitmap('tex/floor.webp'), bitmap);
  assert.equal(await reader.getImageBitmap('tex/floor.webp'), bitmap);
  assert.equal(await reader.getImageBitmap('nope.webp'), null);
  reader.release();
  assert.equal(closes, 1);
  assert.equal(reader.names().length, 0);
  assert.equal(reader.getArrayBuffer('tex/floor.webp'), null);
  const broken = createAssetReader(verified, { decodeImage: async () => { throw new Error('bad pixels'); } });
  assert.equal(await broken.getImageBitmap('tex/floor.webp'), null);
  const audio = await buildPack({ name: 'audio', files: [{ name: 'sfx/shot.mp3', bytes: Uint8Array.of(9, 8, 7) }] }, { digest });
  const heard = await verifyPack(parsePack(audio.bytes), audio.entry, digest);
  const silent = createAssetReader(heard, { decodeAudio: async () => { throw new Error('bad audio'); } });
  assert.equal(await silent.getAudio('sfx/shot.mp3', {}), null);
  assert.equal(await createAssetReader(heard).getAudio('sfx/shot.mp3', null), null);
  let copy = null;
  const played = createAssetReader(heard, { decodeAudio: async (buf) => { copy = buf; return { tag: 'clip' }; } });
  assert.deepEqual(await played.getAudio('sfx/shot.mp3', {}), { tag: 'clip' });
  assert.deepEqual(new Uint8Array(copy), Uint8Array.of(9, 8, 7));
});

test('the progress reducer is monotonic and does not mutate its input', () => {
  const start = Object.freeze(initialLoadState(100));
  const mid = Object.freeze(reduceLoad(start, { type: 'progress', loaded: 40 }));
  assert.equal(start.loaded, 0);
  const retried = reduceLoad(mid, { type: 'retry' });
  const held = reduceLoad(retried, { type: 'progress', loaded: 0 });
  assert.equal(held.loaded, 40);
  assert.equal(held.attempt, 2);
  assert.ok(held.fraction >= mid.fraction);
  const ready = reduceLoad(held, { type: 'phase', phase: 'ready' });
  assert.equal(ready.fraction, 1);
  assert.equal(ready.loaded, 100);
  assert.equal(reduceLoad(ready, { type: 'phase', phase: 'fetch' }).phase, 'ready');
  assert.equal(reduceLoad(initialLoadState(10), { type: 'progress', loaded: Number.NaN }).loaded, 0);
  const empty = reduceLoad(initialLoadState(0), { type: 'progress', loaded: 5 });
  assert.equal(empty.fraction, 0);
  assert.equal(reduceLoad(empty, { type: 'phase', phase: 'verify' }).fraction, 1);
  assert.equal(reduceLoad(start, { type: 'nope' }), start);
  assert.equal(backoffMs(1, () => 0.5), C.retryBaseMs);
});

test('selectPacks follows quality, touch, and map, and release does not edit the resident list', () => {
  assert.deepEqual(selectPacks(null), []);
  const high = selectPacks({ map: 'namwai', primary: 'ar', quality: 'high', touch: false });
  assert.deepEqual(high.slice(0, 3), ['sky-full-freight', 'tex-full-base', 'tex-full-metal']);
  assert.ok(high.includes('vehicles'));
  const town = selectPacks({ map: 'town', quality: 'high' });
  assert.deepEqual(town.filter(n => /^(sky-|tex-|props-|vehicles$)/.test(n)), ['tex-full-base', 'props-town', 'props-f4town']); // its scanned dressing and its modelled hatchback are packs only
  const tablet = selectPacks({ map: 'oceanpark', quality: 'ultra', touch: true });
  assert.equal(tablet[0], 'sky-tablet-pier');
  assert.equal(tablet.filter(n => n.startsWith('sky-')).length, 1);
  assert.equal(tablet.some(n => n.includes('full')), false);
  assert.deepEqual(tablet.filter(n => n.startsWith('props-')), ['props-f4trees', 'props-f4near', 'props-f4park']); // the scanned tree strip, the model trees and the kiosk clutter (round 4)
  const resident = Object.freeze(['sky-tablet-pier', 'tex-tablet-base', 'props-yard']);
  assert.deepEqual(packsToRelease(resident, { map: 'school', quality: 'low' }), ['props-yard']);
  assert.deepEqual(packsToRelease(resident, { map: 'town', quality: 'low' }), ['sky-tablet-pier', 'props-yard']);
  assert.deepEqual(packsToRelease(resident, { map: 'hkcentral', quality: 'low' }), ['sky-tablet-pier', 'props-yard']);
  const long = selectPacks({ map: 'pier', primary: 'a'.repeat(C.maxPackNameLength) });
  assert.equal(long.some(n => n.startsWith('weapons-hd-')), false);
});
