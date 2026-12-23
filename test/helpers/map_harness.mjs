// Builds a map's colliders in plain Node (no WebGL / DOM) so tests can check spawns and navigation.
// Embedded asset imports (.glb / images) resolve to empty stubs, so prop models are absent and the
// builders take their procedural fallbacks; colliders do not depend on the models. Materials and
// decal textures are inert stand-ins: only the collision boxes are inspected.
import { registerHooks } from 'node:module';

const ASSET = /\.(glb|hdr|bin|jpe?g|png|webp)$/, BINARY = /\.(glb|hdr|bin)$/;
registerHooks({
  resolve: (spec, ctx, next) => (ASSET.test(spec) ? { url: 'stub:' + spec, shortCircuit: true } : next(spec, ctx)),
  load: (url, ctx, next) => (url.startsWith('stub:')
    ? { format: 'module', source: BINARY.test(url) ? 'export default new Uint8Array(0);' : 'export default "";', shortCircuit: true }
    : next(url, ctx)),
});

const noop = () => {};
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };

// Material library stand-in: any key is a material, and calling it (M.paint(r, g, b)) returns one too.
function fakeMaterials() {
  const cache = new Map();
  const mat = (key) => {
    if (!cache.has(key)) {
      const f = () => mat(key + '()');
      f.userData = { fakeKey: key }; f.clone = () => mat(key + '+'); f.color = { multiplyScalar: noop, setRGB: noop, copy: noop };
      cache.set(key, f);
    }
    return cache.get(key);
  };
  return new Proxy({}, { get: (t, k) => (k === 'tick' ? noop : mat(String(k))) });
}

export async function loadMaps() {
  const { MAPS, MAP_ORDER } = await import('../../src/maps.js');
  const { WorldBuilder } = await import('../../src/geo.js');
  const { Physics } = await import('../../src/physics.js');
  const { Nav } = await import('../../src/nav.js');
  const build = (key) => {
    const m = MAPS[key], wb = new WorldBuilder(), M = fakeMaterials();
    const add = wb.add.bind(wb);
    wb.add = (mat, geo) => { if (!mat) throw new Error(`${key}: geometry added with no material`); return add(mat, geo); };
    const warn = console.warn;
    console.warn = () => {}; // three.js complains about the inert materials
    try { m.build(wb, M, new Proxy({}, { get: () => null })); } finally { console.warn = warn; }
    const physics = new Physics(wb.colliders);
    let nav = null, navMs = 0;
    const ensureNav = () => {
      if (!nav) {
        const t0 = performance.now();
        nav = new Nav(physics, m.bounds, 0.5, m.nav);
        navMs = performance.now() - t0;
      }
      return nav;
    };
    return {
      map: m, physics, colliders: wb.colliders.length, wb,
      get nav() { return ensureNav(); },
      get navMs() { ensureNav(); return navMs; },
    };
  };
  return { MAPS, MAP_ORDER, build };
}
