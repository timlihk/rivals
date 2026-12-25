// The Peak (large, 224 x 160 m, 0..28 m): Victoria Peak on Hong Kong Island in clear late afternoon light.
// Stepped hilltop topography from Lower Peak Road & Hairpin (y=0..4), Upper Peak Road / Bus Bay / Garden (y=8),
// Findlay Mid Terrace (y=12), Summit Plaza / Tram Terminus / Lugard Walk & 40 m Viaduct (y=16..18),
// 2F Galleries & Skybridge (y=20), 3F Roof Decks (y=24), up to West Lookout Top Viewing Deck (y=28),
// overlooking Central's glass skyline 1.0-1.6 km below, Victoria Harbour and Kowloon.
import { peakMaterials } from './peak_look.js';
import { makePeakFlora, PeakWoodland } from './peak_foliage.js';
import { farBuilder, flushFar } from './peak_far.js';
import { buildTerrain } from './peak_terrain.js';
import { buildBuildings } from './peak_buildings.js';
import { buildTram } from './peak_tram.js';
import { buildWalk } from './peak_walk.js';
import { buildRoad } from './peak_road.js';
import { buildCover } from './peak_cover.js';
import { buildBackdrop } from './peak_backdrop.js';
import { plantEdge, plantNear } from './peak_woods.js';
import { dressGeo } from './peak_geo.js';
import {
  PEAK_BOUNDS,
  PEAK_SPAWN_A,
  PEAK_SPAWN_B,
  PEAK_DUEL_A,
  PEAK_DUEL_B,
  PEAK_NAV,
  PEAK_GI,
  PEAK_ROUND_TIME,
  PEAK_PATROL,
} from './peak_config.js';
import { installTintRedirect, rustTint, wrapBuild, batchShadowCasters, mergeSameMaterial } from './map_opt.js';
import './peak_fx.js';

export function buildPeak(b, M) {
  // The shared paint / corrugated materials used around the peak (props, kerbs, railings) are
  // recoloured through vertex attributes into two families, so their per-colour batches merge.
  const family = new Map();
  const origCorr = M.corr, origPaint = M.paint;
  let corrMat = null, paintMat = null;
  M.corr = (r, g, b, seed) => {
    const m = origCorr(r, g, b, seed);
    if (!family.has(m)) family.set(m, { corr: true, amt: 0.45 + 0.55 * Math.abs(Math.sin(r * 91.7 + g * 47.3 + b * 13.1)) });
    if (!corrMat) corrMat = rustTint(m);
    return m;
  };
  M.paint = (r, g, b, o = {}) => {
    const m = origPaint(r, g, b, o);
    if (!family.has(m)) family.set(m, { corr: false, amt: 0.85 });
    if (!paintMat) paintMat = rustTint(m);
    return m;
  };
  try {
    const P = peakMaterials(M);
    const resolve = (mat) => {
      if (!mat || mat.userData?.parkTier) return null;
      let f = family.get(mat);
      if (!f) {
        if (mat.userData?.aoKey !== 'paint-rust') return null;
        if (!paintMat) paintMat = rustTint(mat);
        f = { corr: false, amt: 0.85 };
      }
      const target = f.corr ? corrMat : paintMat;
      return { mat: target, color: [mat.color.r, mat.color.g, mat.color.b], rust: f.amt };
    };
    installTintRedirect(b, resolve);
    const flora = makePeakFlora(53), woodland = new PeakWoodland(), far = farBuilder();
    woodland.near = [];
    installTintRedirect(far, resolve);
    buildTerrain(b, P, flora);
    buildBuildings(b, M, P);
    buildTram(b, far, M, P);
    buildWalk(b, far, M, P, flora);
    buildRoad(b, M, P, flora);
    buildCover(b, M, P, flora);
    dressGeo(b, P, flora, M);
    buildBackdrop(far, M, P, woodland);
    plantEdge(flora);
    plantNear(flora, woodland.near);
    flora.flush(b);
    woodland.flush(far);
    flushFar(b, far);
    wrapBuild(b, (group) => {
      batchShadowCasters(group, { cell: 64 });
      mergeSameMaterial(group, (o) => o.material?.userData?.noCastSource || null);
    });
  } finally {
    M.corr = origCorr; M.paint = origPaint;
  }
}

const YAW_A = -Math.PI / 2, YAW_B = Math.PI / 2;
const spawnsA = PEAK_SPAWN_A.map((p) => p.slice());
const spawnsB = PEAK_SPAWN_B.map((p) => p.slice());
const duelA = PEAK_DUEL_A.map((p) => p.slice());
const duelB = PEAK_DUEL_B.map((p) => p.slice());

export const PEAK = {
  name: 'THE PEAK',
  desc: 'Victoria Peak tram terminus, plaza and Lugard lookout over Victoria Harbour',
  build: buildPeak,
  bounds: PEAK_BOUNDS,
  env: 'peak',
  cam: [96, 72, 74],
  focus: [-4, 14, -10],
  show: [4, 16, YAW_A],
  park: [-78, 16, YAW_A],
  spawnsA,
  spawnsB,
  yawA: YAW_A,
  yawB: YAW_B,
  duelZone: { spawnsA: duelA, spawnsB: duelB },
  large: true,
  roundTime: PEAK_ROUND_TIME,
  nav: PEAK_NAV,
  gi: PEAK_GI,
  patrol: PEAK_PATROL,
  teamSpawns: { A: spawnsA, B: spawnsB, flexA: [], flexB: [] },
};
