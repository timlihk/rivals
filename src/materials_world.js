// World-detail materials on top of materials.js: the extra photo sets (gravel, town plaster / roof
// tiles / brick / cobbles), better water, lit windows for night, and the surface-detail presets
// (src/surface_detail.js) for every world material.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { setSurfaceDetail, setSurfaceNoise, setSurfaceQuality, SD_UNIFORMS } from './surface_detail.js';
import { SURFACE } from './config_surface.js';
import { setClutterQuality } from './props_clutter.js';
import { setBlobQuality } from './contact_blobs.js';

const WATER_U = { wTime: { value: 0 } };

// Water: three scrolling normal layers (ripples, chop, slow swell) that calm with distance so the far
// sea does not shimmer; low metalness so reflections follow the Fresnel curve (dark looking down,
// bright at grazing angles); plus a procedural shoreline meniscus & lacy foam collar (0 extra samplers)
// where water meets Port quay walls/hulls and Bridge concrete piers/riverbanks.
function waterCompile() {
  const S = SURFACE.shoreline, f = (n) => n.toFixed(2);
  return (shader) => {
    Object.assign(shader.uniforms, WATER_U, { sdQ: SD_UNIFORMS.sdQ });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', [
        '#include <common>',
        'uniform float wTime, sdQ;',
        'float wShore = 0.0;',
        'float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float wPn(vec2 p) { vec2 i = floor(p), g = fract(p); g = g * g * (3.0 - 2.0 * g);',
        '  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), g.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), g.x), g.y); }',
        'float wBoxD(vec2 p, vec2 c, vec2 h) { vec2 q = abs(p - c) - h; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }',
      ].join('\n'))
      .replace('#include <map_fragment>', [
        '#include <map_fragment>',
        '{ vec2 wp = vWPosAO.xz;',
        '  float wDist = 999.0;',
        '  if (vWPosAO.y > -6.0) {',
        '    float dQ = wBoxD(wp, vec2(0.0, 0.0), vec2(' + f(S.portQuayX) + ', ' + f(S.portQuayZ) + '));',
        '    float dS1 = wBoxD(wp, vec2(-' + f(S.portShipX) + ', ' + f(S.portShipZ) + '), vec2(' + f(S.portShipHalf[0]) + ', ' + f(S.portShipHalf[1]) + '));',
        '    float dS2 = wBoxD(wp, vec2(' + f(S.portShipX) + ', -' + f(S.portShipZ) + '), vec2(' + f(S.portShipHalf[0]) + ', ' + f(S.portShipHalf[1]) + '));',
        '    wDist = max(0.0, min(dQ, min(dS1, dS2)));',
        '  } else {',
        '    float px = clamp(floor(wp.x / ' + f(S.bridgePierX) + ' + 0.5) * ' + f(S.bridgePierX) + ', -' + f(S.bridgePierX) + ', ' + f(S.bridgePierX) + ');',
        '    float dP = wBoxD(wp, vec2(px, 0.0), vec2(' + f(S.bridgePierHalf[0]) + ', ' + f(S.bridgePierHalf[1]) + '));',
        '    float dB = max(0.0, ' + f(S.bridgeBankX) + ' - abs(wp.x));',
        '    wDist = max(0.0, min(dP, dB));',
        '  }',
        '  float wFade = 1.0 - smoothstep(45.0, 190.0, length(vViewPosition));',
        '  float wShoal = exp(-wDist * 0.14) * wFade;',
        '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.056, 0.052), wShoal * 0.65);',
        '  if (wDist < ' + (S.foamW + 0.8).toFixed(2) + ' && wFade > 0.01) {',
        '    float n1 = wPn(wp * 2.1 + vec2(wTime * 0.18, -wTime * 0.13));',
        '    float n2 = sdQ > 1.5 ? wPn(wp * 6.8 - vec2(wTime * 0.25, wTime * 0.19)) : n1;',
        '    float surge = 0.5 + 0.5 * sin(wTime * 1.15 - wDist * 2.4 + n1 * 5.2);',
        '    float men = (1.0 - smoothstep(0.0, ' + f(S.meniscusW) + ' + 0.16 * surge, wDist)) * (0.58 + 0.42 * n2);',
        '    float lace = (1.0 - smoothstep(' + (S.meniscusW * 0.5).toFixed(2) + ', ' + f(S.foamW) + ' + 0.45 * surge, wDist)) * smoothstep(0.42, 0.78, n1 * 0.55 + n2 * 0.45 + 0.22 * surge);',
        '    wShore = clamp(max(men * ' + f(S.meniscusK) + ', lace * ' + f(S.foamK) + '), 0.0, 1.0) * wFade;',
        '    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.79, 0.81), wShore);',
        '  }',
        '}',
      ].join('\n'))
      .replace('#include <roughnessmap_fragment>', [
        '#include <roughnessmap_fragment>',
        'roughnessFactor = mix(roughnessFactor, ' + f(S.foamRough) + ', wShore);',
      ].join('\n'))
      .replace('#include <normal_fragment_maps>', [
        'vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;',
        'vec3 wN2 = texture2D(normalMap, vNormalMapUv * 2.6 + vec2(0.31, 0.17) + wTime * vec2(-0.017, 0.012)).xyz * 2.0 - 1.0;',
        'vec3 wN3 = texture2D(normalMap, vWPosAO.xz * 0.011 + wTime * vec2(0.0021, 0.0013)).xyz * 2.0 - 1.0;',
        'float wFar = 1.0 - 0.7 * smoothstep(25.0, 260.0, length(vViewPosition));',
        'mapN = vec3(((mapN.xy + wN2.xy * 0.55) * wFar + wN3.xy * 0.9) * (1.0 - 0.65 * wShore), 1.0);',
        'mapN.xy *= normalScale;',
        'normal = normalize(tbn * mapN);',
      ].join('\n'));
  };
}

// Window glass with a warm, lived-in glow at night (about half the windows lit, per-window hash).
// Night strength follows the weather system's lamp colour (wxLampCol, zero by day).
function windowCompile() {
  return (shader) => {
    if (!shader.fragmentShader.includes('wxLampCol')) return;
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', [
      '#include <emissivemap_fragment>',
      '{ vec3 wc = floor(vWPosAO * vec3(0.38, 0.31, 0.38));',
      '  float wh = fract(sin(dot(wc, vec3(12.9898, 78.233, 37.719))) * 43758.5453);',
      '  float lit = step(0.48, wh) * clamp(wxLampCol.g * 0.5, 0.0, 1.0);',
      '  vec3 warm = mix(vec3(1.0, 0.55, 0.22), vec3(0.95, 0.78, 0.55), fract(wh * 7.3));',
      '  totalEmissiveRadiance += warm * lit * (' + SURFACE.windowGlow[0] + ' + ' + SURFACE.windowGlow[1] + ' * fract(wh * 13.1)); }',
    ].join('\n'));
  };
}

// Surface-detail preset per base material key (tints and strata copies share their source's hooks).
const DETAIL = {
  floor: 'ground', asphalt: 'ground', sand: 'ground', gravel: 'ground',
  planks: 'groundPattern', cobble: 'groundPattern', tread: 'groundPattern',
  wall: 'wall', plaster: 'wall', stone: 'masonry', marble: 'masonry', brick: 'masonry',
  wood: 'timber', roof: 'roof',
};

// Adds the new materials to M (built by makeMaterials) and applies the detail presets.
export function makeWorldMaterials(M, T, pbr) {
  setSurfaceNoise(T.macro);
  M.gravel = pbr(T.gravel);
  M.plaster = pbr(T.plaster);
  M.roof = pbr(T.roof, { color: new THREE.Color().setRGB(...SURFACE.roofTint, THREE.SRGBColorSpace) }); // aged, less orange
  M.brick = pbr(T.brick);
  M.brick.userData.impactFinish = 'brick';
  M.plaster.userData.impactFinish = 'plaster';
  M.cobble = pbr(T.cobble);
  for (const [k, preset] of Object.entries(DETAIL)) setSurfaceDetail(M[k], preset);
  // painted steel and containers: detail on every cached colour, created later through M.paint / M.corr
  const paint = M.paint, corr = M.corr;
  M.paint = (...a) => setSurfaceDetail(paint(...a), 'metal');
  M.corr = (...a) => setSurfaceDetail(corr(...a), 'corrugated');
  M.steel = M.paint(0.20, 0.21, 0.22);
  M.rail = M.paint(0.80, 0.60, 0.08);

  const W = SURFACE.water;
  M.water.color.setRGB(W.color[0], W.color[1], W.color[2], THREE.SRGBColorSpace);
  M.water.roughness = W.roughness; M.water.metalness = W.metalness;
  M.water.normalScale.set(W.normal, W.normal);
  withAO(M.water, 'water-layers', waterCompile());
  const g = M.glass;
  M.windowGlass = withAO(new THREE.MeshStandardMaterial({ color: g.color, roughness: g.roughness, metalness: g.metalness }), 'window-lit', windowCompile());
  M.windowGlass.userData.noShadow = true;

  M.tick = (t, quality) => {
    T.waterN.offset.set(t * 0.011, t * 0.019);
    WATER_U.wTime.value = t;
    if (quality) { setSurfaceQuality(quality); setClutterQuality(quality); setBlobQuality(quality); }
  };
  return M;
}
