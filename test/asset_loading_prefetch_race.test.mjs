// Deploying while a menu prefetch is still decoding: promote() must not start a second decode of the same
// group (src/asset_loading.js). The prefetch consume records the group only after env.load(upload:false)
// settles, so the promoted sweep uploads the staged bitmap instead of decoding it again.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { fileNameFor } from '../src/asset_pack_format.js';
import { selectPacks } from '../src/asset_pack_plan.js';
import { createPackSession } from '../src/asset_pack_session.js';

globalThis.self ??= globalThis;
const ASSET = /\.(glb|hdr|bin|jpe?g|png|webp)$/, BINARY = /\.(glb|hdr|bin)$/;
registerHooks({
  resolve: (spec, ctx, next) => {
    if (/soldier_asset\.js$/.test(spec)) return { url: 'stub:soldier_asset', shortCircuit: true };
    return ASSET.test(spec) ? { url: 'stub:' + spec, shortCircuit: true } : next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url === 'stub:soldier_asset') {
      return { shortCircuit: true, format: 'module', source: 'export function withSoldierAsset(fn) { fn?.({ scene: {}, clips: [] }); }' };
    }
    if (url.startsWith('stub:')) {
      return { shortCircuit: true, format: 'module', source: BINARY.test(url) ? 'export default new Uint8Array(0);' : 'export default "";' };
    }
    if (url.endsWith('.json')) {
      return { shortCircuit: true, format: 'json', source: fs.readFileSync(fileURLToPath(url), 'utf8') };
    }
    return next(url, ctx);
  },
});
const { prepareMapAssets } = await import('../src/asset_loading.js');

const sha = 'ab'.repeat(32);

test('promote during an in-flight prefetch decode never calls upload:true before the first decode finishes', async () => {
  const prevDoc = globalThis.document;
  globalThis.document = { createElement: () => ({ width: 2, height: 2, getContext: () => ({ fillStyle: '', fillRect() {}, drawImage() {} }) }) };
  try {
    const spec = { map: 'town', quality: 'tablet', touch: true, primary: 'ar' };
    const packs = {};
    for (const name of selectPacks(spec)) packs[name] = { name, file: fileNameFor(name, sha), bytes: 100, sha256: sha };
    const session = createPackSession({
      manifest: { build: 't', packs },
      loadNamedPack: async () => ({ ok: true, reader: { release() {}, getBlob: () => null } }),
    });
    let releaseDecode;
    const calls = [];
    const makeSel = (map, tier, ormK) => ({ map, tier, ormK, groups: [{ name: 'tex-tablet-base', paths: ['tex/paint_col.webp'] }] });
    const envAssets = {
      stats: { worker: 0, dom: 0, closed: 0, failed: [] },
      lastTiming: { decodeMs: 0, uploadMs: 0 },
      planGroups(map, tier, ormK) { return makeSel(map, tier, ormK); },
      select(map, tier, ormK) { return makeSel(map, tier, ormK); },
      evictStale() {},
      uploadStaged() {},
      load(group, sel, reader, packed, onSky, progress, opts = {}) {
        calls.push({ upload: opts.upload !== false, at: calls.length });
        if (opts.upload === false) return new Promise((resolve) => { releaseDecode = resolve; });
        return Promise.resolve();
      },
    };
    const g = {
      qualityLevel: 'tablet', touchMode: true, settings: { primary: 'ar' },
      renderer: { capabilities: { getMaxAnisotropy: () => 4, maxTextureSize: 4096 } },
      __packSession: session,
      envAssets,
    };
    const job = prepareMapAssets(g, 'town', { prefetchOnly: true });
    for (let i = 0; i < 20 && !releaseDecode; i++) await Promise.resolve();
    assert.deepEqual(calls, [{ upload: false, at: 0 }], 'prefetch decode is in flight');
    const promoted = prepareMapAssets(g, 'town', { retry: true, prefetchOnly: false });
    assert.equal(promoted, job);
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(calls.filter((c) => c.upload).length, 0, 'promote did not start an upload/decode while the first decode was pending');
    releaseDecode();
    await promoted.finished;
    assert.deepEqual(calls.map((c) => c.upload), [false, true], 'one decode then one upload of the staged image');
  } finally {
    globalThis.document = prevDoc;
  }
});
