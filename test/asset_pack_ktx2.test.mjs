// KTX2 trial gating: the trial loader only engages on ?textures=ktx2|uastc, with a
// trial pack in the manifest and a compressed-texture extension; otherwise WebP.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { trialPackLoader } from '../src/asset_pack_ktx2.js';

function game(exts = []) {
  return { renderer: { extensions: { has: e => exts.includes(e) } } };
}
function withSearch(search, fn) {
  const prev = globalThis.location;
  globalThis.location = { search };
  try { return fn(); } finally { globalThis.location = prev; }
}

test('without the URL switch the WebP loader is returned unchanged', () => {
  const loadNamed = async () => 'webp';
  for (const search of ['', '?textures=webp', '?textures=other']) {
    assert.equal(withSearch(search, () => trialPackLoader(game(), loadNamed)), loadNamed);
  }
});

test('no trial pack or no compressed-texture extension falls through to WebP', async () => {
  const calls = [];
  const loadNamed = async (manifest, name) => { calls.push(name); return { ok: true, name }; };
  const g = game([]);
  const load = withSearch('?textures=ktx2', () => trialPackLoader(g, loadNamed));
  assert.notEqual(load, loadNamed);
  assert.deepEqual(await load({ packs: { 'ktx-sky-tablet-pier': {} } }, 'sky-tablet-pier', {}), { ok: true, name: 'sky-tablet-pier' });
  const g2 = game(['WEBGL_compressed_texture_astc']);
  const load2 = withSearch('?textures=ktx2', () => trialPackLoader(g2, loadNamed));
  assert.deepEqual(await load2({ packs: {} }, 'tex-tablet-base', {}), { ok: true, name: 'tex-tablet-base' });
  assert.deepEqual(calls, ['sky-tablet-pier', 'tex-tablet-base']);
  assert.deepEqual(g.ktxTrial.fallback, []);
});

test('the default build keeps the trial compiled out', () => {
  const src = fs.readFileSync(new URL('../build.mjs', import.meta.url), 'utf8');
  assert.match(src, /__KTX2_TRIAL__: 'false'/);
  assert.match(src, /options\.define\.__KTX2_TRIAL__ = JSON\.stringify\(!!encoded\)/);
});
