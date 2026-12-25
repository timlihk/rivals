import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileNameFor } from '../src/asset_pack_format.js';
import { createAssetReader } from '../src/asset_pack.js';
import { parsePack } from '../src/asset_pack_codec.js';
import { createPackSession } from '../src/asset_pack_session.js';
import { bindRealWeaponReader, getRealWeaponAsset } from '../src/weapon_real_asset.js';
import { registerHooks } from 'node:module';
import { makeTextures } from '../src/textures.js';
import {
  canonicalPacks,
  minuteStamp,
  packsIdentityHash,
  resolveBuildOut,
  runningAsCli,
  stampFor,
  vehiclePackFiles,
  weaponPackFiles,
} from '../build.mjs';
import { packAssets } from '../tools/pack-assets.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

function entry(name, bytes = 64) {
  const sha256 = 'ab'.repeat(32);
  return { name, file: fileNameFor(name, sha256), bytes, sha256 };
}

function manifestOf(names) {
  const packs = {};
  for (const name of names) packs[name] = entry(name);
  return { build: 'test', packs };
}

test('stamp helpers ignore the build field and keep the default minute', () => {
  assert.equal(runningAsCli(), false);
  assert.equal(minuteStamp(new Date('2026-12-07T15:04:59.000Z')), '1207-1504');
  const first = { weapons: entry('weapons'), vehicles: entry('vehicles') };
  const second = { vehicles: entry('vehicles'), weapons: entry('weapons') };
  assert.equal(packsIdentityHash(first), packsIdentityHash(second));
  assert.equal(packsIdentityHash(first).length, 8);
  const stamped = stampFor(new Date('2026-12-07T15:04:59.000Z'), first);
  assert.equal(stamped, '1207-1504-' + packsIdentityHash(canonicalPacks(first)));
  assert.equal(stampFor(new Date('2026-12-07T15:04:59.000Z'), null), '1207-1504');
});

test('pack output path refuses the repository page', () => {
  assert.equal(path.basename(resolveBuildOut({ packs: false, outArg: '', root })), 'rivals.html');
  const packsOut = resolveBuildOut({ packs: true, outArg: '', root });
  assert.equal(packsOut, path.join(root, 'preview', 'packs.html'));
  assert.throws(() => resolveBuildOut({ packs: true, outArg: path.join(root, 'rivals.html'), root }));
});

test('vehicle and weapon pack lists are the files that are not in the single-file build', () => {
  assert.deepEqual(vehiclePackFiles(), [
    'vehicles/boxtruck.glb', 'vehicles/estate.glb', 'vehicles/hatch.glb',
    'vehicles/pickup.glb', 'vehicles/sedan.glb', 'vehicles/van.glb',
  ]);
  const weapons = weaponPackFiles();
  assert.equal(weapons.length, 33);
  for (const id of ['ak12', 'benelli', 'm4a1', 'm82', 'mp7', 'python', 'qbu203', 'qbz191', 'r700', 'scarl', 'w1300']) {
    assert.ok(weapons.includes('weapons_real/' + id + '.glb'));
    assert.ok(weapons.includes('weapons_real/' + id + '_lod.glb'));
    assert.ok(weapons.includes('weapons_real/' + id + '.json'));
    assert.equal(fs.existsSync(path.join(root, 'assets', 'weapons_real', id + '.glb')), true);
  }
  for (const rel of vehiclePackFiles()) assert.equal(fs.existsSync(path.join(root, 'assets', rel)), true);
});

test('makeTextures fills a missing photo instead of throwing', () => {
  const empty = makeTextures({});
  assert.ok(empty.floor.map);
  assert.ok(empty.roof.map);
  assert.equal(empty.roof.map.rotation, Math.PI / 2);
  const absent = makeTextures(null);
  assert.ok(absent.brick.normalMap);
  const photo = { floor: empty.floor };
  const mixed = makeTextures(photo);
  assert.equal(mixed.floor.map, empty.floor.map);
  assert.ok(mixed.wall.map);
});

test('a vehicle provider is used before the direct glb import', { timeout: 15000 }, async () => {
  registerHooks({
    load(url, ctx, next) {
      if (!url.endsWith('.glb')) return next(url, ctx);
      return { shortCircuit: true, format: 'module', source: 'export default new Uint8Array();' };
    },
  });
  const { preloadRealVehicle, setRealVehicleSource } = await import('../src/vehicle_real.js');
  setRealVehicleSource(async () => new Uint8Array([1, 2, 3, 4]));
  try {
    await assert.rejects(() => preloadRealVehicle('sedan', { schedule: async () => {} }));
  } finally {
    setRealVehicleSource(null);
  }
});

test('getRealWeaponAsset reads a pack and returns null when released or unknown', async () => {
  bindRealWeaponReader(null);
  assert.equal(await getRealWeaponAsset('m4a1', 'full'), null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'packwire-gun-'));
  try {
    const files = ['m4a1.glb', 'm4a1_lod.glb', 'm4a1.json'].map((name) => 'weapons_real/' + name);
    const packed = await packAssets({ name: 'weapons', root: path.join(root, 'assets'), files, outDir: dir });
    const parsed = parsePack(packed.bytes);
    assert.equal(parsed.ok, true);
    const reader = createAssetReader(parsed);
    bindRealWeaponReader(reader);
    const full = await getRealWeaponAsset('m4a1', 'full');
    assert.equal(full.id, 'm4a1');
    assert.ok(full.bytes.byteLength > 1000);
    const lod = await getRealWeaponAsset('m4a1', 'lod');
    assert.ok(lod.bytes.byteLength > 100);
    const manifest = await getRealWeaponAsset('m4a1', 'manifest');
    assert.equal(manifest.json.id, 'm4a1');
    assert.equal(await getRealWeaponAsset('nope', 'full'), null);
    assert.equal(await getRealWeaponAsset('m4a1', 'nope'), null);
    reader.release();
    assert.equal(await getRealWeaponAsset('m4a1', 'full'), null);
    bindRealWeaponReader({
      getArrayBuffer(name) {
        return name.endsWith('.json') ? new TextEncoder().encode('{').buffer : null;
      },
    });
    assert.equal(await getRealWeaponAsset('m4a1', 'manifest'), null);
  } finally {
    bindRealWeaponReader(null);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('selection reuses shared readers, releases old skies and reports byte and decode progress', async () => {
  const manifest = manifestOf(['sky-tablet-pier', 'sky-tablet-freight', 'tex-tablet-base']);
  const loaded = [], released = [], progress = [];
  const session = createPackSession({ manifest, loadNamedPack: async (_, name, { onProgress }) => {
    loaded.push(name);
    onProgress({ loaded: 32 });
    return { ok: true, reader: { release() { released.push(name); } } };
  } });
  assert.deepEqual(loaded, []);
  await session.begin({ map: 'pier', quality: 'low' }, (_, reader, decode) => {
    assert.ok(reader); decode(0.25); decode(1);
  }, fraction => progress.push(fraction));
  assert.equal(progress.at(-1), 1);
  assert.deepEqual(progress, [...progress].sort((a, b) => a - b));
  await session.begin({ map: 'namwai', quality: 'tablet' });
  assert.deepEqual(loaded, ['sky-tablet-pier', 'tex-tablet-base', 'sky-tablet-freight']);
  assert.deepEqual(released, ['sky-tablet-pier']);
  assert.equal(await session.whenSettled('tex-tablet-base'), true);
});

test('an obsolete response releases its reader even if the transport ignored the abort', async () => {
  const manifest = manifestOf(['sky-full-pier', 'sky-full-freight']);
  let finish, released = 0;
  const session = createPackSession({ manifest, loadNamedPack: (_, name) => {
    if (name.endsWith('pier')) return new Promise(resolve => { finish = resolve; });
    return Promise.resolve({ ok: false, reason: 'integrity' });
  } });
  const stale = session.begin({ map: 'pier' });
  assert.equal(await session.whenSettled('sky-full-pier', 5), false);
  await session.begin({ map: 'namwai' });
  finish({ ok: true, reader: { release() { released++; } } });
  await stale;
  assert.equal(released, 1);
  assert.deepEqual(session.snapshot(), { resident: [], failed: [{ name: 'sky-full-freight', reason: 'integrity' }] });
});
