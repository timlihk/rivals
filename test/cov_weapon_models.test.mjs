// Every weapon definition is complete, and every one builds a model that has a grip style and a
// group the thumbnail pass can draw. The thumbnail renderer itself needs WebGL and is not constructed.
import test from 'node:test';
import assert from 'node:assert/strict';

const noop = () => {};
const ctx2d = new Proxy({}, { get: () => noop, set: () => true });
globalThis.document ??= { createElement: () => ({ width: 512, height: 112, getContext: () => ctx2d }) };

const { WEAPONS, PRIMARIES } = await import('../src/config.js');
const { WEAPON_BUILDERS } = await import('../src/weapon_models.js');
const { FP_HAND } = await import('../src/viewmodel_config.js');
const { buildGrenade } = await import('../src/models.js');

function fakeMaterials() {
  const cache = new Map();
  const mat = (key) => {
    if (!cache.has(key)) {
      const f = () => mat(key + '()');
      f.userData = {};
      f.clone = () => mat(key + '+');
      f.color = { multiplyScalar: noop, setRGB: noop, copy: noop, set: noop };
      f.emissive = { set: noop, copy: noop };
      cache.set(key, f);
    }
    return cache.get(key);
  };
  return new Proxy({}, { get: (t, k) => (k === 'tick' ? noop : mat(String(k))) });
}

const STYLES = new Set(Object.keys(FP_HAND.styles));
const CATS = new Set(['rifle', 'service', 'heavy', 'special', 'specials', 'side', 'melee']);
const finite = (n) => typeof n === 'number' && Number.isFinite(n);

test('weapon ids are unique, match their keys, and the primaries are a subset', () => {
  const seen = new Set();
  for (const [key, w] of Object.entries(WEAPONS)) {
    assert.equal(w.id, key);
    assert.equal(seen.has(key), false, key);
    seen.add(key);
  }
  assert.equal(new Set(PRIMARIES).size, PRIMARIES.length);
  for (const id of PRIMARIES) assert.ok(WEAPONS[id], id);
  assert.ok(WEAPONS.revolver);
  assert.ok(WEAPONS.knife);
});

test('every weapon has the fields a loadout and a hit need, inside sane ranges', () => {
  for (const [key, w] of Object.entries(WEAPONS)) {
    for (const f of ['name', 'short', 'cls', 'desc']) assert.equal(typeof w[f], 'string', `${key}.${f}`);
    for (const f of ['name', 'short', 'cls', 'desc']) assert.ok(w[f].length > 0, `${key}.${f}`);
    assert.ok(CATS.has(w.cat), `${key} cat ${w.cat}`);
    assert.ok(w.slot === 0 || w.slot === 1 || w.slot === 2, key);
    assert.equal(typeof w.auto, 'boolean', key);
    assert.ok(finite(w.dmg) && w.dmg >= 0 && w.dmg < 1000 && (w.dmg > 0 || w.cat === 'specials'), key);
    assert.ok(finite(w.head) && w.head > 0 && w.head <= 10, key);
    assert.ok(finite(w.limb) && w.limb > 0 && w.limb <= 10, key);
    assert.ok(Number.isInteger(w.pellets) && w.pellets >= 1 && w.pellets <= 32, key);
    assert.ok(finite(w.interval) && w.interval > 0 && w.interval < 10, key);
    assert.ok(Number.isInteger(w.mag) && w.mag >= 0, key);
    assert.ok(Number.isInteger(w.reserve) && w.reserve >= 0, key);
    assert.ok(finite(w.reload) && w.reload >= 0, key);
    assert.ok(finite(w.kick) && w.kick >= 0, key);
    assert.ok(finite(w.sway) && w.sway >= 0, key);
    assert.ok(finite(w.falloffStart) && finite(w.falloffEnd) && w.falloffEnd >= w.falloffStart, key);
    assert.ok(finite(w.falloffMin) && w.falloffMin > 0 && w.falloffMin <= 1, key);
    for (const f of ['dmg', 'rate', 'range', 'mobility']) {
      assert.ok(w.stats && finite(w.stats[f]) && w.stats[f] >= 0 && w.stats[f] <= 1, `${key}.stats.${f}`);
    }
    if (w.adsZoom !== undefined) assert.ok(finite(w.adsZoom) && w.adsZoom >= 1, key);
    if (w.adsTime !== undefined) assert.ok(finite(w.adsTime) && w.adsTime > 0 && w.adsTime < 5, key);
    if (w.melee) {
      assert.ok(finite(w.range) && w.range > 0, key);
      assert.equal(w.mag, 0, key);
    } else if (w.projectile) {
      assert.ok(finite(w.speed) && w.speed > 0, key);
      assert.ok(finite(w.gravity) && w.gravity >= 0, key);
    } else if (w.flame) {
      assert.ok(finite(w.flame.range) && w.flame.range > 0, key);
    } else if (w.arc) {
      assert.ok(finite(w.arc.range) && w.arc.range > 0, key);
    } else if (!w.beam && w.cat !== 'specials') {
      assert.ok(finite(w.muzzleVel) && w.muzzleVel > 0, key);
    }
  }
});

test('every weapon builds a group, a grip style, and the frag has a group for its thumbnail', () => {
  const M = fakeMaterials();
  for (const id of Object.keys(WEAPONS)) {
    assert.equal(typeof WEAPON_BUILDERS[id], 'function', `${id} has no builder`);
    const w = WEAPON_BUILDERS[id](M);
    assert.ok(w.group && w.group.isObject3D, id);
    assert.ok(w.muzzle && finite(w.muzzle.x) && finite(w.muzzle.y) && finite(w.muzzle.z), id);
    assert.ok(w.grip && typeof w.grip === 'object', id);
    const sides = ['r', 'l'].filter((s) => w.grip[s] !== undefined);
    assert.ok(sides.length >= 1, `${id} grip`);
    for (const s of sides) assert.ok(STYLES.has(w.grip[s]), `${id} grip.${s} = ${w.grip[s]}`);
    if (w.hands) {
      for (const s of Object.keys(w.hands)) {
        assert.ok(Array.isArray(w.hands[s]) && w.hands[s].length === 12, `${id} hands.${s}`);
        assert.ok(w.hands[s].every(finite), `${id} hands.${s}`);
      }
    }
  }
  const frag = buildGrenade(M);
  assert.ok(frag && frag.isObject3D, 'frag thumbnail group');
  const builders = { ...WEAPON_BUILDERS, frag: (m) => ({ group: buildGrenade(m) }) };
  for (const id of Object.keys(WEAPONS)) assert.equal(typeof builders[id], 'function', id);
  assert.equal(typeof builders.frag, 'function');
});
