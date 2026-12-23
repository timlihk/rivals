// Inventory of a map's glass (test/breakall_glass.test.mjs and the BREAKALL report): builds the map
// headless, tags every added geometry with the src/ file that drew it, and lists the registered breakable
// glass (panes, glassware) and what was left out, by source file and by reason.
import { loadMaps } from './map_harness.mjs';
import { registryOf } from '../../src/destruct_registry.js';
import { isGlassMat } from '../../src/destruct_glass.js';

const { WorldBuilder } = await import('../../src/geo.js');
const SKIP = /[/\\](geo|map_opt|destruct_registry|\w+_tint|pier_fabrication|town_shapes|peak_arch)\.js/;

function siteOf(stack) {
  for (const line of stack.split('\n')) {
    const m = /src[/\\]([\w.]+\.js):(\d+)/.exec(line);
    if (m && !SKIP.test(line)) return m[1];
  }
  return '?';
}

export async function glassInventory(keys) {
  const orig = WorldBuilder.prototype.add;
  WorldBuilder.prototype.add = function add(mat, geo) {
    if (geo && geo.userData && !geo.userData.site) geo.userData.site = siteOf(new Error().stack);
    return orig.call(this, mat, geo);
  };
  const out = {};
  try {
    const { MAP_ORDER, build } = await loadMaps();
    for (const key of keys || MAP_ORDER) {
      const { wb, physics } = build(key);
      const reg = registryOf(wb);
      const sites = new Map();
      for (const it of reg.scanGlass()) {
        const s = (it.source && it.source.userData.site) || '?';
        const row = sites.get(s) || { pane: 0, ware: 0, turned: 0, collides: 0 };
        if (it.kind === 'glass') row.pane++; else row.ware++;
        if (it.kind === 'glass' && !it.axis) row.turned++;
        if (it.glassCol) row.collides++;
        sites.set(s, row);
      }
      let glassGeos = 0;
      for (const [mat, geos] of wb.batches) if (isGlassMat(mat, wb.M || {})) glassGeos += geos.length;
      const defs = reg.finalize(physics.solids);
      const count = (k) => defs.filter((d) => d.kind === k).length;
      out[key] = {
        panes: count('glass'), glassware: count('glassware'), owned: reg.missed.owned || 0, before: defs.filter((d) => d.legacy).length, props: defs.filter((d) => d.collider).length,
        total: defs.length, missed: { ...reg.missed }, sites: Object.fromEntries(sites), glassGeos, defs, reg,
      };
    }
  } finally {
    WorldBuilder.prototype.add = orig;
  }
  return out;
}
