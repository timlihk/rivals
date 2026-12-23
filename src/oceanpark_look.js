// Materials of the Headland Park map and the `lift` adapter for shared street-furniture helpers.
// Uses only existing photo-scanned library sets (floor, corr, sand, stone, paint, cobble, water) so
// tablet GPU texture memory stays minimal with zero extra image downloads.
import * as THREE from 'three';
import { parkU } from './oceanpark_uniforms.js';
import { withAO } from './materials.js';
import { tint } from './material_tint.js';
import { propMaterials } from './hk_props.js';
import { OP_PAINT, OP_STATION } from './oceanpark_config.js';
import { oceanparkGround } from './oceanpark_ground.js';
import { parkSurfaces } from './oceanpark_materials.js';

const cache = new WeakMap();

export function opMaterials(M) {
  M = parkBases.get(M) || M;
  if (cache.has(M)) return cache.get(M);
  const srgb = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
  const flat = (r, g, b, rough = 0.9, metal = 0) => withAO(new THREE.MeshStandardMaterial({ color: srgb(r, g, b), roughness: rough, metalness: metal }), 'simple');
  const seaY = oceanparkGround().yOfElev(0) + 0.4;
  const S = parkSurfaces(M), W = parkLibrary(M);
  const P = {
    ...propMaterials(W),
    // Paving variety (all tints of existing library PBR sets -> zero extra textures)
    pavePlaza: S.pavePlaza,       // warm granite promenade slabs
    pavePath: S.pavePath,       // terracotta / ochre park walkways
    paveSeaside: S.paveSeaside,     // cool coastal slate around lagoon & overlooks
    pave: S.pavePath,                                   // secondary cobble landings
    slab: S.concrete(0.47, 0.465, 0.445),                                    // stairs, platforms, station floor
    retain: S.retain,          // terrace retaining walls
    kerb: S.kerb,            // copings, kerbs, planters, pool rims, countertops
    rock: tint(M.stone, 0.64, 0.62, 0.58),            // coastal granite cliff outcrops
    drain: W.paint(0.14, 0.15, 0.16),                 // recessed iron storm drains
    grass: S.grass,            // natural subtropical lawn
    hill: hillMaterial(M, seaY),                      // headland terrain: slope/height grass-rock-soil blend
    island: islandMaterial(),                         // distant Hong Kong islands (vertex-coloured)
    sea: S.sea,                                       // open sea: swell, wind lanes, shoaling colour, coast foam
    soil: flat(0.20, 0.15, 0.11, 1),
    water: S.lagoon,                                  // the lagoon: tiled floor through moving water, planar reflection
    glass: M.windowGlass,
    shutter: W.paint(...OP_PAINT.shutter),
    shutterCorr: M.corr(...OP_PAINT.shutter),         // corrugated steel roller shutters
    hoard: W.paint(...OP_PAINT.hoarding),
    hoist: W.paint(...OP_PAINT.hoist),
    brass: flat(...OP_PAINT.brass, 0.28, 0.78),       // carousel poles & decorative trim
    steel: W.steel,
    hall: S.concrete(0.50, 0.485, 0.45),                  // cable car station concrete walls
    hallTrim: W.paint(0.24, 0.34, 0.42),              // station architectural accent fascia
    hallRoof: M.corr(...OP_STATION.roof),
    track: W.paint(...OP_PAINT.ride[0]),              // roller coaster running rails
    lamp: M.lampOff,
    sign: flat(0.10, 0.24, 0.20, 0.6),
    signText: flat(0.92, 0.90, 0.84, 0.6),
  };
  P.galv = S.galv;
  cache.set(M, P);
  return P;
}

// The game's material library with the park's own painted finishes in place of the shared ones, for the
// builders and shared prop helpers that ask the library for a paint (M.paint, M.steel).
const parkLibs = new WeakMap(), parkBases = new WeakMap(); // base -> park library, park library -> base
export function parkLibrary(M) {
  if (parkBases.has(M)) return M;
  if (parkLibs.has(M)) return parkLibs.get(M);
  const S = parkSurfaces(M);
  const W = Object.assign(Object.create(M), { paint: (r, g, b) => S.paint(r, g, b), steel: S.paint(0.20, 0.21, 0.22), rail: S.paint(0.80, 0.60, 0.08) });
  parkLibs.set(M, W); parkBases.set(W, M);
  return W;
}

// Headland hill material: vertex colours carry grass/scrub/soil tones, while steep slopes and the coastal
// cliff belt blend in photo-scanned stone/rock albedo + normal detail (staying within WebGL's 16 texture units).
function hillMaterial(M, seaY) {
  const m = tint(M.sand, 0.92, 0.92, 0.90);
  m.vertexColors = true;
  if (M.stone && M.stone.map && M.stone.normalMap) {
    const rMap = M.stone.map, rNor = M.stone.normalMap;
    withAO(m, 'op-hill-blend', (shader) => {
      Object.assign(shader.uniforms, { opRockMap: { value: rMap }, opRockNor: { value: rNor }, opNoise: parkU.opNoise });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vOpRock;')
        .replace('#include <begin_vertex>', [
          '#include <begin_vertex>',
          'float opSlope = smoothstep(0.88, 0.68, normal.y);',
          'float opCliff = smoothstep(' + (seaY + 22).toFixed(1) + ', ' + (seaY + 4).toFixed(1) + ', position.y);',
          'vOpRock = clamp(opSlope * 0.90 + opCliff * 0.40, 0.0, 1.0);',
        ].join('\n'));
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D opRockMap, opRockNor, opNoise;\nvarying float vOpRock;\nfloat opRK;\nvec2 opRUv;')
        .replace('#include <map_fragment>', [
          '#include <map_fragment>',
          'vec4 opMac = texture2D(opNoise, vWPosAO.xz * 0.0053 + 0.19);',
          'opRUv = vWPosAO.xz / 17.0 + opMac.rg * 0.22;',
          'opRK = clamp(vOpRock * (0.45 + 1.1 * opMac.g) - 0.12, 0.0, 1.0);',
          'vec3 opRockA = texture2D(opRockMap, opRUv).rgb;',
          'vec3 opRockB = texture2D(opRockMap, vec2(opRUv.y * 0.61 + 0.37, -opRUv.x * 0.61 + 0.71)).rgb;',
          'vec3 opRockCol = mix(opRockA, opRockB, smoothstep(0.3, 0.7, opMac.r)) * vec3(0.50, 0.47, 0.42);',
          // scrub and low wood over the soil: clumps of canopy with dark gaps between, dry grass on the crowns
          'vec4 opS1 = texture2D(opNoise, vWPosAO.xz * 0.011), opS2 = texture2D(opNoise, vWPosAO.xz * 0.071 + 0.37);',
          'float opClump = smoothstep(0.25, 0.75, opS2.a * 0.6 + opS2.g * 0.4);',
          'vec3 opScrub = mix(vec3(0.014, 0.034, 0.010), vec3(0.050, 0.092, 0.024), opClump) * (0.7 + 0.6 * opS1.r);',
          'opScrub = mix(opScrub, vec3(0.13, 0.15, 0.06), smoothstep(0.62, 0.85, opS1.g) * 0.35);',
          'diffuseColor.rgb = mix(diffuseColor.rgb, opScrub * 2.2, 0.86);',
          'diffuseColor.rgb = mix(diffuseColor.rgb, opRockCol, opRK);',
        ].join('\n'))
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.94, opRK);')
        .replace('#include <normal_fragment_maps>', [
          '#include <normal_fragment_maps>',
          '{ vec3 opRN = texture2D(opRockNor, opRUv).xyz * 2.0 - 1.0; normal = normalize(mix(normal, normalize(tbn * opRN), opRK * 0.85)); }',
        ].join('\n'));
    });
  }
  return m;
}

// Distant islands material: matte atmospheric terrain that catches sun + horizon haze cleanly.
function islandMaterial() {
  return withAO(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 }), 'op-island', (shader) => {
    shader.uniforms.opNoise = parkU.opNoise;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D opNoise;')
      .replace('#include <color_fragment>', [
        '#include <color_fragment>',
        '{ vec4 opI = texture2D(opNoise, vWPosAO.xz * 0.0031); float opW = smoothstep(0.3, 0.7, opI.a * 0.5 + opI.g * 0.5);',
        '  diffuseColor.rgb *= mix(vec3(0.30, 0.42, 0.24), vec3(0.62, 0.72, 0.42), opW) * (0.75 + 0.5 * opI.r); }',
      ].join('\n'));
  });
}

// A painted finish from the map's palette, cached per colour.
const paints = new WeakMap();
export function opPaint(M, list, i) {
  let m = paints.get(M);
  if (!m) { m = new Map(); paints.set(M, m); }
  const c = list[((i % list.length) + list.length) % list.length], key = c.join(',');
  if (!m.has(key)) m.set(key, parkLibrary(M).paint(c[0], c[1], c[2]));
  return m.get(key);
}

// Lifts shared street-furniture helpers (written for y = 0) onto a terrace at height y.
export function lift(b, y, collide = true) {
  return {
    base: b,
    box: (mat, x, by, z, w, h, d, o) => b.box(mat, x, by + y, z, w, h, d, collide ? o : { ...o, collide: false }),
    add: (mat, g) => b.add(mat, g.translate(0, y, 0)),
    collider: (x0, y0, z0, x1, y1, z1, o) => (collide ? b.collider(x0, y0 + y, z0, x1, y1 + y, z1, o) : null),
  };
}
