// Vehicle materials, shared by every vehicle on a map (one draw call each, see vehicle_batch.js):
//   paint - metallic clear-coat paint. Vertex colour = the clean paint; aux = (dirt, flake, wear):
//           dirt  0..1 dust / mud film, broken up in the shader by blotch noise and run-off streaks;
//           flake 0..1 metallic flake under the clear coat;
//           wear  0..1 below ~0.3 the clear coat fades and chalks, above it the paint chips through
//                 primer to rust in noise-shaped patches (edges, sills, arch lips, tipper floors).
//   trim  - plastics, rubber, chrome, lenses, interior: colour per vertex, aux = (roughness, metalness,
//           glow); glow > 0 lights up at night only (vGlow), glow < 0 is a dust film of that strength.
//   glass - tinted, reflective, see-through to the interior; aux = (crazing, dust film, lens: 1 = a clear
//           lamp lens, nearly invisible but for its glancing reflection)
//   decal - number plates, stencils, hazard stripes and tape from one canvas atlas (vehicle_decals.js)
//   tyre  - the scanned Poly Haven tyre (own copy)
// All go through withAO so the baked sky visibility, rain wetness / snow and night lights apply.
import * as THREE from 'three';
import { withAO } from './materials.js';
import { decalTexture } from './vehicle_decals.js';
import { VDX, DX_VS_DECL, DX_VS, DX_FS_DECL, DX_GLASS_FS, DX_TRIM_FS, DX_CHAR_PAINT_FS, DX_CHAR_TRIM_FS } from './vehicle_dx.js';

export const GLOW = { value: 0 };
// What a panel mirrors below the horizon. The environment map is mostly sky, so a door or a wing mirrored sky and
// every colour went chalky; a real car's flank mirrors the road and what stands on it, which is far darker, and
// that dark band under the bright one is what reads as lacquer. x: share of the mirrored light kept for a ray that
// points at the ground (paint), y: the same for glass, z and w: the reflected ray's height where the ground ends
// and where the sky begins. Scene pass 2026-12-24; (1, 1, ..) switches it off.
export const HORIZON = { value: new THREE.Vector4(0.22, 0.3, -0.32, 0.22) };
const HORIZON_FS = (k) => `float vHz = mix(vHorizon.${k}, 1.0, smoothstep(vHorizon.z, vHorizon.w, inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix).y));`;
export const DIRT = { value: new THREE.Color(0.2, 0.175, 0.14) }; // dust / dried mud (linear)
// Lamp glow from the map's lamp level (M.lampOff.emissiveIntensity): nothing by day, faint at night.
export const glowFor = (lampLevel) => Math.max(0, lampLevel - 0.6) * 0.5;

// BatchedMesh instances carry their own matrix: the world position used by the baked AO, GI and
// weather hooks has to include it.
const WPOS = 'vWPosAO = (modelMatrix * vec4(transformed, 1.0)).xyz;';
const WPOS_BATCH = '#ifdef USE_BATCHING\nvWPosAO = (modelMatrix * batchingMatrix * vec4(transformed, 1.0)).xyz;\n#else\n' + WPOS + '\n#endif';
const VS_AUX = (vs) => vs
  .replace('#include <common>', '#include <common>\nattribute vec3 aux;\nvarying vec3 vAux;')
  .replace(WPOS, WPOS_BATCH)
  .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux = aux;');
const NOISE = [
  'varying vec3 vAux;',
  'float vhHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }',
  'float vhNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(mix(vhHash(i), vhHash(i + vec3(1, 0, 0)), f.x), mix(vhHash(i + vec3(0, 1, 0)), vhHash(i + vec3(1, 1, 0)), f.x), f.y),',
  '    mix(mix(vhHash(i + vec3(0, 0, 1)), vhHash(i + vec3(1, 0, 1)), f.x), mix(vhHash(i + vec3(0, 1, 1)), vhHash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }',
  'float vhFbm(vec3 p) { return vhNoise(p) * 0.55 + vhNoise(p * 2.3 + 7.1) * 0.3 + vhNoise(p * 5.9 + 3.3) * 0.15; }',
  // world normal and a streak coordinate that runs down the dominant side plane
  'vec3 vhWN(vec3 n) { return normalize((vec4(n, 0.0) * viewMatrix).xyz); }',
  'float vhStreak(vec3 q, vec3 wn) { vec2 s = abs(wn.x) > abs(wn.z) ? q.zy : q.xy;',
  '  return vhNoise(vec3(s.x * 60.0, s.y * 1.1, 2.0)) * vhNoise(vec3(s.x * 7.0, s.y * 0.5, 9.0)) * vhNoise(vec3(s.x * 2.0, s.y * 2.0, 5.0)) * (1.0 - abs(wn.y)); }',
].join('\n');
const FS_DECL = (fs, extra = '') => fs.replace('#include <common>', '#include <common>\n' + NOISE + extra);

const PAINT_FS = [
  '{ vec3 vq = vWPosAO; vec3 vwn = vhWN(nonPerturbedNormal);',
  '  float vn1 = vhFbm(vq * 4.3), vn2 = vhNoise(vq * 41.0), vst = vhStreak(vq, vwn);',
  // wear: chalked clear coat, then chips through primer to rust
  '  float vfade = smoothstep(0.03, 0.3, vAux.z);',
  '  float vw = vAux.z * 1.3 + (vn2 * 0.55 + vn1 * 0.45 - 0.5) * 0.9 * step(0.3, vAux.z);',
  '  float vchip = smoothstep(0.5, 0.54, vw) * step(0.3, vAux.z), vrust = smoothstep(0.6, 0.86, vw);',
  '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.88 + 0.035, vfade * (0.5 + 0.5 * vn1));',
  '  diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.27, 0.265, 0.25), vec3(0.14, 0.055, 0.022) * (0.6 + 0.8 * vn2), vrust), vchip);',
  // dirt: blotchy film, heavier in the run-off streaks, thin streaks even on clean paint
  '  float vdirt = clamp(vAux.x * (0.35 + 1.25 * vn1) + vAux.x * (1.0 - vAux.x) * (vst * 3.0 - 0.3), 0.0, 1.0);',
  '  diffuseColor.rgb = mix(diffuseColor.rgb, vDirt * (0.8 + 0.4 * vn2), vdirt * 0.78);',
  '  roughnessFactor = mix(mix(roughnessFactor, 0.72, max(vchip, vfade * 0.5)), 0.95, vdirt);',
  '  metalnessFactor = vAux.y * 0.3 * (1.0 - vdirt) * (1.0 - vchip);',
  '  vCoat = (1.0 - vdirt) * (1.0 - vchip) * (1.0 - 0.75 * vfade);',
  // flake sparkle, only where a flake covers about a pixel
  '  float vfl = vAux.y * vCoat * clamp(1.0 - length(fwidth(vq)) * 350.0, 0.0, 1.0);',
  '  if (vfl > 0.0) { vec3 vc = floor(vq * 1100.0); normal = normalize(normal + (vec3(vhHash(vc), vhHash(vc + 5.1), vhHash(vc + 9.7)) - 0.5) * 0.22 * vfl); }',
  '}',
].join('\n');
function paintHook(shader) {
  shader.uniforms.vDirt = DIRT; shader.uniforms.vdxTex = VDX.paint; // a wrecked car is charred (src/vehicle_dx.js)
  shader.vertexShader = VS_DX(VS_AUX(shader.vertexShader));
  shader.fragmentShader = FS_DECL(shader.fragmentShader, '\nuniform vec3 vDirt; uniform vec4 vHorizon; float vCoat = 1.0;\n' + DX_FS_DECL)
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + PAINT_FS + '\n' + DX_CHAR_PAINT_FS)
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= vCoat;\n#endif')
    .replace('#include <lights_fragment_end>', ['#include <lights_fragment_end>', '{ ' + HORIZON_FS('x'), '  reflectedLight.indirectSpecular *= vHz;',
      '#ifdef USE_CLEARCOAT', '  clearcoatSpecularIndirect *= vHz;', '#endif', '}'].join('\n'));
  shader.uniforms.vHorizon = HORIZON;
}
function trimHook(shader) {
  shader.uniforms.vGlow = GLOW; shader.uniforms.vDirt = DIRT; shader.uniforms.vdxTex = VDX.trim;
  shader.vertexShader = VS_DX(VS_AUX(shader.vertexShader));
  shader.fragmentShader = FS_DECL(shader.fragmentShader, '\nuniform float vGlow; uniform vec3 vDirt;\n' + DX_FS_DECL)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vAux.x;')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vAux.y;')
    .replace('#include <emissivemap_fragment>', ['#include <emissivemap_fragment>',
      DX_TRIM_FS,
      'if (dxOut) diffuseColor.rgb *= 0.12; else totalEmissiveRadiance += vColor.rgb * max(vAux.z, 0.0) * vGlow;',
      'if (vAux.z < 0.0) { float vd = clamp(-vAux.z * (0.4 + 1.2 * vhFbm(vWPosAO * 5.1)), 0.0, 1.0);',
      '  diffuseColor.rgb = mix(diffuseColor.rgb, vDirt, vd * 0.85); roughnessFactor = mix(roughnessFactor, 0.95, vd); metalnessFactor *= 1.0 - vd; }',
      DX_CHAR_TRIM_FS].join('\n'));
}
function glassHook(shader) {
  shader.uniforms.vDirt = DIRT; shader.uniforms.vdxTex = VDX.glass;
  shader.vertexShader = VS_DX(VS_AUX(shader.vertexShader));
  shader.uniforms.vHorizon = HORIZON;
  shader.fragmentShader = FS_DECL(shader.fragmentShader, '\nuniform vec3 vDirt; uniform vec4 vHorizon; float vFilm = 0.0, vCraze = 0.0;\n' + DX_FS_DECL)
    .replace('#include <emissivemap_fragment>', ['#include <emissivemap_fragment>', 'vCraze = vAux.x;', DX_GLASS_FS,
      '{ vec3 vwn = vhWN(nonPerturbedNormal);',
      '  vFilm = clamp(vAux.y * (0.3 + 1.3 * vhFbm(vWPosAO * 3.7)) + vAux.y * vhStreak(vWPosAO, vwn) * 1.5, 0.0, 1.0);',
      // crazing: a web of fine fracture lines over a milky sheet
      '  if (vCraze > 0.0) { vec3 vc = vWPosAO * 26.0; float vl = abs(vhNoise(vc) - 0.5) * abs(vhNoise(vc * 0.45 + 4.0) - 0.5);',
      '    float vcr = (1.0 - smoothstep(0.0, 0.006, vl)) * vCraze; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.63, 0.62), max(vcr, vCraze * 0.35)); vFilm = max(vFilm, max(vcr, vCraze * 0.45)); }',
      '  diffuseColor.rgb = mix(diffuseColor.rgb, vDirt, vFilm * (1.0 - vCraze) * 0.9);',
      '  roughnessFactor = mix(roughnessFactor, 0.7, vFilm); }'].join('\n'))
    // Sky / environment reflection is what tells car glass from black plastic: a glass pane reflects
    // 10-30 % of the sky (more at grazing angles), so boost only the glossy lobe while leaving the
    // transparent tint and cabin showing through. Lamp lenses get a gentler boost.
    .replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;', [
      'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
      '{ float vCt = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);',
      '  float vFr = pow(1.0 - vCt, 4.0);',
      '  ' + HORIZON_FS('y'),
      '  float vRefl = mix(12.0, 28.0, vFr) * (1.0 - 0.55 * vFilm) * (1.0 - 0.72 * vAux.z) * vHz;',
      '  outgoingLight = totalDiffuse + totalSpecular * vRefl + totalEmissiveRadiance; }'].join('\n'))
    // grazing reflections stop the pane almost mirror-like: opacity rises with the Fresnel term
    .replace('#include <opaque_fragment>', [
      '{ float vCt = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);',
      '  float vFr = pow(1.0 - vCt, 4.0);',
      '  diffuseColor.a = mix(mix(mix(diffuseColor.a, 0.16, vAux.z), 0.92, vFilm), 1.0, vFr * (0.85 - 0.5 * vAux.z)); }',
      '#include <opaque_fragment>'].join('\n'));
}

// shattered windows and shot-out lamps per instance (src/vehicle_dx.js)
const VS_DX = (vs) => vs.replace('#include <common>', '#include <common>\n' + DX_VS_DECL).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + DX_VS);

const CACHE = new WeakMap();
// Materials for material library M (cached). tyreSrc: the scanned tyre's material, copied.
export function vehicleMaterials(M, tyreSrc = null) {
  const key = typeof M === 'object' || typeof M === 'function' ? M : CACHE;
  let m = CACHE.get(key);
  if (!m) {
    m = {};
    // clear coat roughness 0.12, not a mirror: the environment map has about 0.35 degrees per texel, and a
    // near-flat bonnet or roof magnifies a mirror-sharp reflection of it into polygon-shaped blotches
    m.paint = withAO(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.12 }), 'veh-paint', paintHook);
    m.trim = withAO(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0 }), 'veh-trim', trimHook);
    m.glass = withAO(new THREE.MeshPhysicalMaterial({
      vertexColors: true, roughness: 0.025, metalness: 0, transparent: true, opacity: 0.47, depthWrite: false,
      specularIntensity: 1, envMapIntensity: 1.8,
    }), 'veh-glass', glassHook);
    m.glass.userData.noShadow = true;
    const tex = decalTexture();
    m.plate = withAO(new THREE.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : 0xdedcd2, roughness: 0.5, metalness: 0.1, alphaTest: tex ? 0.5 : 0 }), 'veh-plate',
      (shader) => { shader.vertexShader = shader.vertexShader.replace(WPOS, WPOS_BATCH); });
    m.plate.userData.noShadow = true;
    CACHE.set(key, m);
  }
  if (tyreSrc && !m.tyre) {
    const t = new THREE.MeshStandardMaterial().copy(tyreSrc);
    t.userData = {};
    m.tyre = withAO(t, 'pbr', (shader) => { shader.vertexShader = shader.vertexShader.replace(WPOS, WPOS_BATCH); });
  }
  return m;
}
