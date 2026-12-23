// Hong Kong Central (large): Ice House Street, Prince's Building and the south half of Statue Square, with
// the trams on Des Voeux Road Central, built from OpenStreetMap data (assets/maps/hk_central/, made by
// tools/hk-map-build.mjs): real street layout, footprints and heights; towers beyond the play area stand as
// the skyline. Blue starts on Ice House Street, Red in Statue Square by the Court of Final Appeal; Prince's
// Building (arcades, a dog-legged lobby and the first-floor walkway level with its footbridges) sits between.
// Map data © OpenStreetMap contributors (ODbL).
import { beginWorld, registryOf } from './destruct_registry.js';
import { isGlassMat } from './destruct_glass.js';
import { PACING } from './config.js';
import { WorldBuilder } from './geo.js';
import { HK_BOUNDS } from './hk_config.js';
import { hkData } from './hk_data.js';
import { shareGeo } from './hk_geo.js';
import { warmIrradiance } from './hk_light.js';
import { warmSigns } from './hk_signs.js';
import { buildCity, cityGeometry } from './hk_city.js';
import { buildStreets, streetMaterials } from './hk_street.js';
import { buildEdges } from './hk_edges.js';
import { buildPrinces } from './hk_princes.js';
import { buildSquare } from './hk_square.js';
import { buildTrees } from './hk_trees.js';
import { buildTramway } from './hk_tram.js';
import { buildMarkings } from './hk_markings.js';
import { buildFurniture, buildTaxiVisuals } from './hk_furniture.js';
import { centralMaterials } from './hk_materials.js';
import { buildDressing } from './hk_dress.js';
import { buildHkScene } from './hk_scene.js';
import { buildGround } from './hk_ground.js';
import { batchCentralPaint, batchCentralBuilder } from './hk_tint.js';
import './hk_weather.js';

export const HK_SPAWNS = {
  A: [[-68, 0, -32], [-68, 0, -16], [-68, 0, -2], [-68, 0, 10]],
  B: [[66, 0, -30], [66, 0, -16], [70, 0, -4], [70, 0, 8]],
  // team mode: four more per end, all hidden from the other end
  teamA: [[-62.5, 0, -36], [-62.5, 0, -24], [-62.5, 0, -8], [-62.5, 0, 4]],
  teamB: [[61, 0, -24], [62, 0, -10], [72, 0, -20], [72, 0, 12]],
};

// Pre-merged static geometry + collider cache per material library M, so switching back to Central
// skips all static geometry construction and batch merges without altering colliders or destructibles.
// Taxis are placed live onto `b` so destructible car glass/tyres and real-vehicle swaps stay wired.
const staticCache = new WeakMap();

function buildStaticEntry(M) {
  const scratch = batchCentralBuilder(new WorldBuilder(), M);
  const scratchReg = beginWorld(scratch, M, HK_BOUNDS);
  const glassBoxes = [];
  const origBox = scratch.box.bind(scratch);
  scratch.box = (mat, x, y, z, w, h, d, o = {}) => {
    if (isGlassMat(mat, M)) { // every glass box is replayed onto the map's own builder: breakable (src/destruct_glass.js)
      glassBoxes.push([mat, x, y, z, w, h, d, o]);
      return null;
    }
    return origBox(mat, x, y, z, w, h, d, o);
  };
  const P = streetMaterials(M);
  buildStreets(scratch, M, P);
  buildCity(scratch, M);
  buildSquare(scratch, M);
  buildTrees(scratch, M);
  buildTramway(scratch, M);
  buildMarkings(scratch, M);
  buildPrinces(scratch, M, P);
  buildFurniture(scratch, M, { skipTaxiVisuals: true });
  buildDressing(scratch, M);
  if (M.hkCentral) buildGround(scratch, M);
  buildEdges(scratch, M, P);
  // Extract registered light props before merging scratch batches so they replay cleanly onto any live builder `b`.
  const geoMat = new Map();
  for (const [mat, geos] of scratch.batches) for (const g of geos) geoMat.set(g, mat);
  const drop = new Set();
  const lightProps = [];
  for (const p of scratchReg.props) {
    if (!p.sources || !p.sources.length) continue;
    const parts = [];
    for (const g of p.sources) {
      const m = geoMat.get(g);
      if (m) { parts.push([m, g]); drop.add(g); }
    }
    if (!parts.length) continue;
    const colIdx = p.collider ? scratch.colliders.indexOf(p.collider) : -1;
    lightProps.push({ kind: p.kind, colIdx, parts });
  }
  if (drop.size) {
    for (const [mat, geos] of [...scratch.batches]) {
      const rest = geos.filter((g) => !drop.has(g));
      if (rest.length) scratch.batches.set(mat, rest); else scratch.batches.delete(mat);
    }
    scratchReg.props.length = 0;
    scratchReg.items.length = 0;
  }
  const grp = scratch.build();
  const batches = [];
  for (const child of grp.children) if (child.isMesh) batches.push([child.material, child.geometry]);
  return { batches, colliders: scratch.colliders, glassBoxes, lightProps };
}

export function buildHKCentral(b, base, D) {
  const M = batchCentralPaint(centralMaterials(base)); // the map's dressed library (same glass, lamps and props as the base)
  let entry = staticCache.get(M);
  if (!entry) {
    entry = buildStaticEntry(M);
    staticCache.set(M, entry);
  }
  for (const [mat, geo] of entry.batches) b.add(mat, shareGeo(geo));
  for (const [mat, x, y, z, w, h, d, o] of entry.glassBoxes) b.box(mat, x, y, z, w, h, d, o);
  const cols = entry.colliders.map((c) => { const copy = { ...c }; b.colliders.push(copy); return copy; });
  const reg = registryOf(b);
  for (const p of entry.lightProps) {
    const geos = p.parts.map(([mat, geo]) => b.add(mat, geo.clone()));
    if (reg) {
      if (p.colIdx >= 0) reg.light(p.kind, cols[p.colIdx], geos);
      else reg.decor(p.kind, geos);
    }
  }
  buildTaxiVisuals(b, M);
  buildHkScene(b, M);
}

// Spreads Central's material-independent precomputation across short timer slices after boot (browser
// only) so the first switch to Central does not pay for OSM decode, canvas atlases, light grid or city mesh.
const PREWARM_STEPS = [hkData, warmIrradiance, warmSigns, cityGeometry];
let prewarmStarted = false;
function schedulePrewarm() {
  if (prewarmStarted || typeof window === 'undefined' || typeof document === 'undefined') return;
  prewarmStarted = true;
  let i = 0;
  const runNext = () => {
    if (i >= PREWARM_STEPS.length) return;
    try { PREWARM_STEPS[i++](); } catch { /* ignore headless stubs */ }
    if (i < PREWARM_STEPS.length) setTimeout(runNext, 45);
  };
  setTimeout(runNext, 200);
}
schedulePrewarm();

const YAW_A = -Math.PI * 0.93, YAW_B = Math.PI / 2;
export const HK_CENTRAL = {
  name: 'HONG KONG CENTRAL', desc: 'Trams, towers and Statue Square · map data © OpenStreetMap contributors',
  build: (b, M, D) => { beginWorld(b, M, HK_BOUNDS); buildHKCentral(b, M, D); },
  // The occupied storeys end at the covered walkway. Higher towers only need the skyline material.
  gi: { probeCell: 1.75, probeCellY: 1.25, maxLayers: 12 },
  bounds: HK_BOUNDS, env: 'hkcentral', cam: [26, 30, 14], focus: [28, 5, -8], show: [22, -4, -1.2], park: [-68, -24, YAW_A],
  spawnsA: HK_SPAWNS.A, spawnsB: HK_SPAWNS.B, yawA: YAW_A, yawB: YAW_B,
  large: true, roundTime: PACING.roundTimeLarge, nav: { maxH: PACING.navMaxH, weight: PACING.navWeight },
  teamSpawns: { A: [...HK_SPAWNS.A, ...HK_SPAWNS.teamA], B: [...HK_SPAWNS.B, ...HK_SPAWNS.teamB], flexA: [], flexB: [] },
};
