// The named place nearest a point, for the death card's "shooter near ..." line (src/death_report.js).
// Hong Kong Central uses its real OpenStreetMap street and path names. Other maps use plain descriptive
// landmarks, grounded in their geometry and the orientation labels in src/map_guidance.js.
import { DEATH } from './config_death.js';
import { hkData } from './hk_data.js';
import { t, hasText, getLang } from './menu_text.js';

// distance from (px, pz) to the segment a-b
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

// lines: [{ name, pts: [[x, z], ...] }] -> the name of the nearest line within maxM, else null
export function nearestName(lines, x, z, maxM = DEATH.areaMaxM) {
  if (!Array.isArray(lines) || !Number.isFinite(x) || !Number.isFinite(z)) return null;
  let best = null, bestD = maxM;
  for (const l of lines) {
    const p = l && l.pts;
    if (!l.name || !Array.isArray(p)) continue;
    for (let i = 0; i + 1 < p.length; i++) {
      const d = segDist(x, z, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]);
      if (d <= bestD) { bestD = d; best = l.name; }
    }
  }
  return best;
}

// "德輔道中 Des Voeux Road Central" -> "Des Voeux Road Central" (the English name; Chinese only if alone)
export function englishName(name) {
  const s = String(name || '').trim();
  const m = /[A-Za-z].*$/.exec(s);
  return m ? m[0].trim() : s;
}

const cache = new Map();
const hkChinese = new Map(); // English street name -> its Chinese name, filled when Central's names load

// "德輔道中 Des Voeux Road Central" -> "德輔道中" (empty when the name has no Chinese part)
const chineseName = (name) => String(name || '').replace(/[A-Za-z].*$/, '').trim();

// the place name in the page's language: Central's streets in Chinese characters, the other maps' landmarks
// from the text table (src/text_area.js); a name without Chinese stays as it is
export function areaLabel(name) {
  if (!name || getLang() !== 'zh') return name;
  return hkChinese.get(name) || (hasText('area.' + name) ? t('area.' + name) : name);
}

const DESCRIPTIVE_AREAS = {
  pier: [
    { name: 'the central gantry', pts: [[0, -8], [0, 8]] },
    { name: 'the north quay', pts: [[-32, -22], [32, -22]] },
    { name: 'the south quay', pts: [[-32, 22], [32, 22]] },
    { name: 'the outer deck', pts: [[-32, -22], [-32, 22], [32, -22], [32, 22]] },
  ],
  bridge: [
    { name: 'the pedestrian overpass', pts: [[0, -6], [0, 6]] },
    { name: 'the road deck', pts: [[-32, 0], [32, 0]] },
    { name: 'the sidewalks', pts: [[-32, -11], [32, -11], [-32, 11], [32, 11]] },
  ],
  port: [
    { name: 'the central cargo shed', pts: [[-12, -12], [12, -12], [12, 12], [-12, 12], [-12, -12]] },
    { name: 'the gantry crane', pts: [[-36, -30], [-36, 30]] },
    { name: 'the north quay', pts: [[-68, -46], [68, -46]] },
    { name: 'the south quay', pts: [[-68, 46], [68, 46]] },
  ],
  town: [
    { name: 'the fountain', pts: [[0, 3.6]] },
    { name: 'the town square', pts: [[-20, 3.6], [20, 3.6]] },
    { name: 'the main street', pts: [[-59, -5], [59, -5], [-59, 5], [59, 5]] },
    { name: 'the west lane', pts: [[-51, -23], [-51, 23]] },
    { name: 'the east lane', pts: [[51, -23], [51, 23]] },
  ],
  namwai: [
    { name: 'the west rooftop stairs', pts: [[-62.3, 22.3], [-52, 20]] },
    { name: 'the central rooftop stairs', pts: [[4.6, 14.1], [8, 20]] },
    { name: 'the east rooftop stairs', pts: [[27.5, 26.5], [32, 24]] },
    { name: 'the stream', pts: [[-58, 38], [34, 48]] },
  ],
  oceanpark: [
    { name: 'the lagoon bridge', pts: [[31, -47.4], [31, -18.4]] },
    { name: 'the east bank', pts: [[85, -10], [85, 30]] },
    { name: 'the terraces', pts: [[-80, 4], [-29, 7.3], [34.2, 7.3], [47.5, -20]] },
    { name: 'the lagoon edge', pts: [[-60, -25], [60, -25]] },
  ],
  school: [
    { name: 'the lower court', pts: [[-11, 5.5], [11, 5.5], [11, 16.5], [-11, 16.5], [-11, 5.5]] },
    { name: 'the upper campus', pts: [[-46, -9], [46, -9], [46, -3], [-46, -3]] },
    { name: 'the atrium', pts: [[-13, -27], [13, -27], [13, -9], [-13, -9], [-13, -27]] },
    { name: 'the link bridges', pts: [[-20, -19.5], [20, -19.5], [-20, -16.5], [20, -16.5]] },
  ],
  peak: [
    { name: 'the summit plaza', pts: [[-25, -30], [25, -30], [25, 0], [-25, 0], [-25, -30]] },
    { name: 'the tram shed', pts: [[46, -26], [64, -26], [64, 12], [46, 12], [46, -26]] },
    { name: 'the lookout', pts: [[-10, -70], [10, -70]] },
    { name: 'the viaduct', pts: [[-56, -58], [-16, -58]] },
    { name: 'the hillside stairs', pts: [[-50, 60], [78, 54], [-88, 36], [-46, 5], [35, 7.5]] },
  ],
};

const loaders = {
  // hkData() is decoded once and cached; the Central map build has already called it
  hkcentral: () => {
    const d = hkData();
    const lines = [...d.roads, ...d.footways].filter((r) => r.name).map((r) => ({ name: englishName(r.name), cn: chineseName(r.name), pts: r.pts }));
    for (const l of lines) if (l.cn && l.cn !== l.name) hkChinese.set(l.name, l.cn);
    return lines;
  },
};

// (mapKey) -> (x, z) => name | null; null when the map has no named places
export function areaLookup(mapKey) {
  if (!cache.has(mapKey)) {
    const load = mapKey in DESCRIPTIVE_AREAS ? () => DESCRIPTIVE_AREAS[mapKey] : loaders[mapKey];
    cache.set(mapKey, load ? load() : null);
  }
  const lines = cache.get(mapKey);
  return lines ? (x, z) => nearestName(lines, x, z) : null;
}

// tests: give a map a fixed set of named lines (null: back to the built-in lookup)
export function setAreasForTest(mapKey, lines) {
  if (lines) cache.set(mapKey, lines); else cache.delete(mapKey);
}
