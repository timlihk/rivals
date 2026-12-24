// Screen-space reflections on the composer tiers (High; RENDER.reflect.tiers says which): the Ultra frame has
// had them (src/gi_ultra.js); the other tiers showed the sky's environment map in every wet road, puddle, pane and
// polished floor, whatever stood behind the viewer's line of reflection.
//   capture   one pass of the post chain (src/post.js), after the air and before the weapon: the finished world at
//             half resolution, colour in rgb with a mip chain (a rougher surface reads a blurrier level) and the
//             view distance in metres in alpha. No extra MSAA resolve: it reads what the passes before it resolved.
//   material  chained by the GI hook (src/gi_shader.js) under #define RFX: a surface smoother than `maxRough`
//             marches its reflected ray through last frame's capture (reprojected with last frame's matrix) and,
//             where it lands on something, shows that instead of the environment map. Rays that leave the screen
//             or pass behind things keep the environment map as before, faded in over the screen's edge.
// A map's planar mirror (src/surface_reflection.js) still replaces the whole specular term where it covers a
// surface; this fills in everything a plane cannot: walls, glass, containers, floors indoors, maps without a mirror.
// Looks only. ?reflect=0 in the address switches it off for a measurement (the programs are then the old ones).
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RENDER } from './config_render.js';
import { WX_UNIFORMS } from './weather_surface.js';

const R = RENDER.reflect;
const URL_OFF = /[?&]reflect=0(&|$)/.test(globalThis.location?.search || '');
const f = (x) => Number(x).toFixed(4);

export const RF_UNIFORMS = {
  rfOn: { value: 0 },                           // 1 only while the post chain draws the world and a capture exists
  rfTex: { value: null },                       // rgb last frame's world (mip-mapped), a view distance in metres
  rfPrevVP: { value: new THREE.Matrix4() },     // the view-projection that capture was drawn with
  rfP: { value: new THREE.Vector4(0, 0, 0, 0) }, // roughness limit, first step (m), thickness, mip levels
  rfK: { value: new THREE.Vector2(1, 0) },      // strength, per-frame dither phase (0 without temporal AA)
};

// tier -> its table in RENDER.reflect (null: no reflections, the stock programs)
export const reflectTier = (name) => (!URL_OFF && R.tiers[name]) || null;

export const RF_DECL = [
  '#ifdef RFX',
  'uniform float rfOn; uniform sampler2D rfTex; uniform mat4 rfPrevVP; uniform vec4 rfP; uniform vec2 rfK;',
  'float rfIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }',
  'vec3 rfProj(vec3 w) { vec4 c = rfPrevVP * vec4(w, 1.0); return vec3(c.xy / c.w * 0.5 + 0.5, c.w); }',
  '#endif',
].join('\n');

// After the GI body (giN, giVDir and giSO are in scope). `cfg` is the tier's table: steps and refinement are
// compiled in, everything else is a uniform. With `cfg.film` the rain's water film is a second, smooth layer over
// open up-facing ground (src/weather_surface.js supplies the wetness): Fresnel-weighted, so the road ahead turns
// into a mirror toward the horizon and stays matt at one's feet, patchy like a road that drains unevenly. It
// shows the traced image where the ray lands and the sharp sky where it does not.
export function reflectBody(cfg) {
  const F = R.film, film = cfg.film > 0;
  return [
    '#ifdef RFX',
    '#if defined(RE_IndirectSpecular) && defined(USE_ENVMAP)',
    'if (rfOn > 0.5) {',
    '  float rfWet = 0.0;',
    '  vec3 rfN = giN;',
    ...(film ? [
      '  #ifdef WX_HOOKED',
      '  if (wxWet * wxOpenV > 0.001 && wxWN.y > ' + f(F.up[0]) + ') {',
      '    float rfPatch = wxNoise(vWPosAO.xz * 0.21) * 0.7 + wxNoise(vWPosAO.xz * 0.93) * 0.3;',
      '    rfWet = wxWet * wxOpenV * min(wxK.x, 1.0) * smoothstep(' + f(F.up[0]) + ', ' + f(F.up[1]) + ', wxWN.y) * mix(' + f(F.dry) + ', 1.0, smoothstep(' + f(F.patch[0]) + ', ' + f(F.patch[1]) + ', rfPatch)) * ' + f(cfg.film) + ';',
      '    rfN = normalize(mix(giN, wxWN, ' + f(F.flat) + ' * min(rfWet * 2.0, 1.0)));',
      '  }',
      '  #endif',
    ] : []),
    '  if (material.roughness < rfP.x || rfWet > 0.01) {',
    '    vec3 rfV = -giVDir, rfR = reflect(rfV, rfN);',
    '    float rfS = rfP.y * (' + f(1 - R.jitter / 2) + ' + ' + f(R.jitter) + ' * rfIgn(gl_FragCoord.xy + rfK.y)), rfT = rfS, rfL = 0.0;',
    '    vec3 rfHit = vec3(-1.0);',
    '    for (int i = 0; i < ' + (cfg.steps | 0) + '; i++) {',
    '      vec3 p = rfProj(vWPosAO + rfR * rfT);',
    '      if (p.z <= 0.05 || p.x < 0.0 || p.y < 0.0 || p.x > 1.0 || p.y > 1.0) break;',
    '      float dz = p.z - textureLod(rfTex, p.xy, 0.0).a;',
    '      if (dz > 0.0) { if (dz < rfP.z * (0.3 + rfT)) rfHit = vec3(p.xy, rfT); break; }',
    '      rfL = rfT; rfS *= ' + f(cfg.grow) + '; rfT += rfS;',
    '    }',
    '    float rfC = 0.0, rfD = 0.0;',
    '    if (rfHit.x >= 0.0) {',
    '      float a = rfL; rfD = rfHit.z;',
    '      for (int j = 0; j < ' + (cfg.refine | 0) + '; j++) {',
    '        float m = 0.5 * (a + rfD); vec3 p = rfProj(vWPosAO + rfR * m);',
    '        if (p.z - textureLod(rfTex, p.xy, 0.0).a > 0.0) { rfD = m; rfHit.xy = p.xy; } else a = m;',
    '      }',
    '      vec2 ed = smoothstep(0.0, ' + f(R.edge) + ', rfHit.xy) * smoothstep(1.0, ' + f(1 - R.edge) + ', rfHit.xy);',
    '      rfC = ed.x * ed.y * (1.0 - smoothstep(' + f(R.back[0]) + ', ' + f(R.back[1]) + ', dot(rfR, -rfV))) * rfK.x; // not a ray that comes back at the eye',
    '    }',
    // the reflected image spreads with the distance it travelled as well as with the roughness
    '    float rfSpread = clamp(0.35 + rfD * ' + f(R.spread) + ', 0.35, 1.0);',
    '    if (rfC > 0.0 && material.roughness < rfP.x) {',
    '      vec3 col = textureLod(rfTex, rfHit.xy, material.roughness / rfP.x * rfP.w * rfSpread).rgb;',
    '      vec3 rfSS = vec3(0.0), rfMS = vec3(0.0);',
    '      computeMultiscattering(geometryNormal, geometryViewDir, material.specularColor, material.specularF90, material.roughness, rfSS, rfMS);',
    '      reflectedLight.indirectSpecular += rfSS * rfC * smoothstep(rfP.x, rfP.x * ' + f(R.fadeFrom) + ', material.roughness) * (col - radiance * giSO);',
    '    }',
    ...(film ? [
      '    if (rfWet > 0.01) {',
      '      vec3 rfNV = normalize((viewMatrix * vec4(rfN, 0.0)).xyz);',
      '      float rfF = (' + f(F.f0) + ' + ' + f(1 - F.f0) + ' * pow(1.0 - clamp(dot(rfNV, geometryViewDir), 0.0, 1.0), 5.0)) * rfWet;',
      '      vec3 rfSky = getIBLRadiance(geometryViewDir, rfNV, ' + f(F.rough) + ') * giSO;',
      '      if (rfC > 0.0) rfSky = mix(rfSky, textureLod(rfTex, rfHit.xy, ' + f(F.lod) + ' * rfSpread).rgb, rfC);',
      '      reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * (1.0 - rfF) + rfSky * rfF;',
      '      reflectedLight.indirectDiffuse *= 1.0 - 0.5 * rfF;',
      '    }',
    ] : []),
    '  }',
    '}',
    '#endif',
    '#endif',
  ].join('\n');
}

const VS = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// One bilinear tap at the centre of a half-resolution pixel is the mean of the four frame pixels under it.
// Very bright pixels (the sun's glint, a muzzle flash) are held down so one of them cannot fill a blurred level.
const FS = `
uniform sampler2D tColor; uniform highp sampler2D tDepth;
uniform vec2 uZ, uDepthK; // view distance = 1 / (uZ.x * ndcZ + uZ.y); the depth texture's rect in use
varying vec2 vUv;
void main() {
  float d = texture2D(tDepth, vUv * uDepthK).x;
  gl_FragColor = vec4(min(texture2D(tColor, vUv).rgb, vec3(${f(R.clamp)})), d >= 1.0 ? ${f(R.zSky)} : 1.0 / (uZ.x * (d * 2.0 - 1.0) + uZ.y));
}`;

export class ReflectCapturePass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.needsSwap = false;
    this.enabled = false;
    this.cfg = null;
    this.jitter = false;  // temporal AA is on: the dither may change every frame
    this.depthK = null;   // [kx, ky]: the world's rect of the depth texture below world scale 1 (src/world_rect.js)
    this.target = null;
    this.w = 2; this.h = 2;
    this.frame = 0; this.fresh = false; this.resting = false;
    this.uniforms = RF_UNIFORMS; // tuning and probes
    this.vp = new THREE.Matrix4();
    this.material = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { tColor: { value: null }, tDepth: { value: null }, uZ: { value: new THREE.Vector2() }, uDepthK: { value: new THREE.Vector2(1, 1) } },
    });
    this.quad = new FullScreenQuad(this.material);
  }

  // Called by the post chain when the tier changes. Returns the tier's table (null = off).
  configure(tierName) {
    this.cfg = reflectTier(tierName);
    this.enabled = !!this.cfg;
    this.fresh = false;
    RF_UNIFORMS.rfOn.value = 0;
    if (!this.enabled) { this.free(); return null; }
    RF_UNIFORMS.rfP.value.set(this.cfg.maxRough, this.cfg.step0, this.cfg.thickness, this.cfg.mips);
    RF_UNIFORMS.rfK.value.x = this.cfg.strength ?? 1;
    this.resizeTarget();
    return this.cfg;
  }

  free() {
    if (this.target) this.target.dispose();
    this.target = null;
    RF_UNIFORMS.rfTex.value = null;
  }

  resizeTarget() {
    if (!this.cfg) return;
    const w = Math.max(2, Math.round(this.w * this.cfg.scale)), h = Math.max(2, Math.round(this.h * this.cfg.scale));
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
      this.target.texture.name = 'post.reflect';
    } else if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    this.fresh = false;
  }

  setSize(w, h) { this.w = w; this.h = h; this.resizeTarget(); }

  // Around the world draw: the materials trace only while a capture of the frame before exists. A tier with
  // `wetOnly` (the tablet) rests while the ground is dry: no capture, and the materials skip their block.
  begin() {
    this.resting = !!this.cfg?.wetOnly && !(WX_UNIFORMS.wxWet.value > R.wetFrom);
    if (this.resting) this.fresh = false;
    RF_UNIFORMS.rfOn.value = this.enabled && this.fresh && this.target ? 1 : 0;
    RF_UNIFORMS.rfK.value.y = this.jitter ? (this.frame % 64) * 7.31 : 0;
  }
  end() { RF_UNIFORMS.rfOn.value = 0; }

  render(renderer, writeBuffer, readBuffer) {
    const depth = readBuffer.depthTexture;
    if (!depth || !this.target || this.resting) { this.fresh = false; return; }
    const u = this.material.uniforms, cam = this.camera, pi = cam.projectionMatrixInverse.elements;
    u.tColor.value = readBuffer.texture; u.tDepth.value = depth;
    u.uZ.value.set(pi[11], pi[15]);
    if (this.depthK) u.uDepthK.value.set(this.depthK[0], this.depthK[1]); else u.uDepthK.value.set(1, 1);
    renderer.setRenderTarget(this.target);
    this.quad.render(renderer);
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    RF_UNIFORMS.rfPrevVP.value.copy(this.vp);
    RF_UNIFORMS.rfTex.value = this.target.texture;
    this.fresh = true;
    this.frame++;
  }

  dispose() { this.free(); this.material.dispose(); this.quad.dispose(); }
}
