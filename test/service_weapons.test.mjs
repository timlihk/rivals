import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WEAPONS, PRIMARIES, BOT_KITS } from '../src/config.js';
import { SERVICE_BASE, SERVICE_IDS } from '../src/config_service.js';
import { GUNS_AUDIO } from '../src/config_audio.js';
import { GUNS } from '../src/config_gunfeel.js';
import { cleanMsg } from '../src/net_validate.js';
import { balanceTable, idealTtk } from '../tools/service-balance.mjs';

test('the seven service primaries can be drawn by a bot and sent in the current fire message', () => {
  const mags = { m4a1: 30, ak12: 30, qbz191: 30, mp7: 40, m82: 10, benelli: 7, qbu203: 5 };
  assert.deepEqual(SERVICE_IDS, Object.keys(mags));
  for (const id of SERVICE_IDS) {
    assert.ok(PRIMARIES.includes(id) && Object.values(BOT_KITS).flat().includes(id));
    assert.equal(WEAPONS[id].mag, mags[id]);
    assert.ok(WEAPONS[id].country && WEAPONS[id].cat === 'service');
    assert.equal(GUNS[id].when, 'shot');
    assert.equal(GUNS_AUDIO[id].sample, GUNS_AUDIO[SERVICE_BASE[id]].sample);
    assert.equal(cleanMsg({ t: 'fire', w: id, m: [0, 0, 0], e: [[1, 1, 1]], s: 1, ts: 1 }).w, id);
  }
});

test('each service weapon gives up a damage breakpoint or cadence to its sibling', () => {
  for (const id of SERVICE_IDS) {
    const w = WEAPONS[id], base = WEAPONS[SERVICE_BASE[id]];
    const comparison = [10, 30, 60].flatMap(d => [
      idealTtk(w, d) - idealTtk(base, d),
      idealTtk(w, d, w.limb) - idealTtk(base, d, base.limb),
    ]);
    assert.ok(comparison.some(x => x > 0), id);
    assert.ok([10, 30, 60].every(d => Number.isFinite(idealTtk(w, d)) && idealTtk(w, d) >= 0), id);
  }
  assert.equal(idealTtk(WEAPONS.m4a1, 10), 2 * WEAPONS.m4a1.interval);
  assert.equal(idealTtk(WEAPONS.shotgun, 10), 0);
});

test('pack fallback aliases display sibling holders until a built model replaces them', async () => {
  const { serviceFallbacks, installServiceModel } = await import('../src/weapon_service_model.js');
  const models = { ar: {}, shotgun: {}, sniper: {} };
  serviceFallbacks(models);
  assert.deepEqual(Object.keys(models), ['ar', 'shotgun', 'sniper']);
  for (const id of SERVICE_IDS) assert.equal(models[id], models[SERVICE_BASE[id]]);
  const ready = { serviceId: 'ak12' };
  installServiceModel(models, 'ak12', ready);
  assert.equal(models.ak12, ready);
  assert.ok(Object.keys(models).includes('ak12'));
  assert.equal(models.m4a1, models.ar);
});

test('a late full model cannot replace a subsequently requested tablet model', async () => {
  const { requestService } = await import('../src/weapon_service_model.js');
  const { setServiceSource } = await import('../src/weapon_service_source.js');
  const resolvers = new Map(), installed = [], owner = {};
  setServiceSource((id, level) => new Promise(resolve => {
    assert.ok(!resolvers.has(level));
    resolvers.set(level, resolve);
  }));
  try {
    const install = (_, asset) => installed.push(asset);
    requestService(owner, 'm4a1', 'full', install);
    requestService(owner, 'm4a1', 'lod', install);
    requestService(owner, 'm4a1', 'lod', install);
    resolvers.get('lod')('tablet');
    resolvers.get('full')('desktop');
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(installed, ['tablet']);
  } finally {
    setServiceSource(null);
  }
});

test('every service manifest has a baked fit for each visible hand on both meshes', () => {
  for (const id of SERVICE_IDS) {
    const manifest = JSON.parse(fs.readFileSync(new URL('../assets/weapons_real/' + id + '.json', import.meta.url)));
    for (const level of ['full', 'lod']) {
      for (const side of ['r', 'l']) assert.ok(manifest.handFits[level][side].fit0, id + '/' + level + '/' + side);
    }
    assert.ok(manifest.lod.tris <= 2000, id);
  }
});
