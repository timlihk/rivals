// Passes of the post chain (src/post.js): the first-person weapon overlay, screen-space AO at a reduced
// resolution that multiplies straight into the HDR frame, and the final display pass (lens + grade).
import { HEAT_UV } from './barrel_heat.js';
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { SimplexNoise } from 'three/examples/jsm/math/SimplexNoise.js';
import { RENDER } from './config_render.js';
import { weaponRect, FULL } from './viewmodel_rect.js';
import { installGtaoRect, applyGtaoRect } from './gtao_rect.js';
import { LENS_DECL, LENS_BODY, lensUniforms } from './lens_glare.js';
import { FILMIC_GLSL, mapContrast } from './tone_curve.js';
import { TONE, LENS_LOOK, displayGain } from './config_camera.js';
import { LOCAL_VERT, LOCAL_GLSL, MOMENT_GLSL, DAY, localUniforms, setLocal } from './local_exposure.js';
import { photoTrim } from './config_photo.js';

// Draws the weapon scene over the world without clearing colour, so the weapon never clips into walls.
// Only inside the weapon's screen rectangle (src/viewmodel_rect.js): the depth clear, the draws
// (scissor) and the MSAA resolve (resolve: src/rect_resolve.js, set by src/post.js) cover that rectangle, not the
// whole scene target; a full-target depth clear and resolve cost about as much as the weapon itself.
export class ViewmodelPass extends Pass {
  constructor(scene, camera) {
    super();
    this.scene = scene; this.camera = camera;
    this.needsSwap = false;
    this.resolve = null;
    this.whole = false; // the whole target as before (?vmrect=0, and the A/B probes: tools/weaponpass-shots.mjs)
    this.rect = null;   // the last rectangle drawn ([x, y, w, h], FULL or null), for the probes
  }
  render(renderer, writeBuffer, readBuffer) {
    const old = renderer.autoClear;
    const w = Math.floor(readBuffer.width), h = Math.floor(readBuffer.height);
    const rect = this.rect = this.whole ? FULL : weaponRect(this.scene, this.camera, w, h);
    if (rect === null) return; // nothing of the weapon scene is visible
    const part = rect !== FULL, rs = this.resolve;
    renderer.autoClear = false;
    try {
      if (part) {
        readBuffer.scissor.set(rect[0], rect[1], rect[2], rect[3]);
        readBuffer.scissorTest = true;
        if (rs) { rs.region = [rect[0], rect[1], rect[0] + rect[2], rect[1] + rect[3]]; rs.full = [readBuffer.width, readBuffer.height]; }
      }
      renderer.setRenderTarget(readBuffer);
      renderer.clearDepth();
      renderer.render(this.scene, this.camera);
    } finally {
      renderer.autoClear = old;
      if (part) {
        readBuffer.scissorTest = false;
        readBuffer.scissor.set(0, 0, readBuffer.width, readBuffer.height);
        if (rs) rs.region = null;
      }
    }
  }
}

// Every bloom mip receives one fullscreen triangle. Those targets only need colour.
export class ScaledBloomPass extends UnrealBloomPass {
  constructor(...args) {
    super(...args);
    this.scale = 1;
    for (const target of [this.renderTargetBright, ...this.renderTargetsHorizontal, ...this.renderTargetsVertical]) {
      target.depthBuffer = false;
    }
  }

  setSize(w, h) {
    super.setSize(Math.max(1, Math.round(w * this.scale)), Math.max(1, Math.round(h * this.scale)));
  }
}

// Six reductions, five reconstructions. The HDR scene stays untouched until the camera reads it.
// Keep the same resource count as the old bloom (including material and mesh UUIDs). In r170
// constructing an extra texture, material or mesh would consume the game's random stream.
const film = RENDER.post.film;
const vertexShader = 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const taps = `
  uniform sampler2D tDiffuse;
  uniform vec2 delta;
  varying vec2 vUv;
  vec3 four() {
    vec2 a = vec2(delta.x, -delta.y);
    return .25 * (texture2D(tDiffuse, vUv + delta).rgb + texture2D(tDiffuse, vUv - delta).rgb
                + texture2D(tDiffuse, vUv + a).rgb + texture2D(tDiffuse, vUv - a).rgb);
  }`;

// Partial Karis weighting within one footprint. SmoothWidth is also createMeter's declaration
// hook. Leave the first reduction's alpha alone after it writes the 8 x 9 meter patch.
const firstDown = taps + `
  #include <common>
  uniform float smoothWidth;
  vec4 group(vec2 offset) {
    vec3 c = texture2D(tDiffuse, vUv + offset).rgb;
    float w = 1. / (1. + smoothWidth * luminance(c));
    return vec4(c * w, w);
  }
  void main() {
    vec2 a = vec2(delta.x, -delta.y);
    vec4 sum = group(delta) + group(-delta) + group(a) + group(-a) + 4. * group(vec2(0.));
    gl_FragColor = vec4(sum.rgb / sum.w, 1.);
  }`;

// Pack the horizontal flare in spare alpha at 1/8 resolution. Only this secondary reflection
// selects hot sources. Every colour, including dark surfaces, participates in the pyramid.
const streak = `
  float mask() {
    float line = 0., weights = 0.;
    for (int i = -6; i <= 6; ++i) {
      float x = float(i);
      vec3 c = texture2D(fine, vUv + vec2(x * delta.x, 0.)).rgb;
      float y = dot(c, vec3(.2126, .7152, .0722));
      float w = exp(-abs(x) * .35);
      weights += w;
      line += max(0., y - ${film.streakStart.toFixed(3)}) * w;
    }
    return line / weights;
  }`;

// Fixed to the lens. Two sizes of out-of-focus spots and a finer scattering of dust.
// Compute once at half resolution. The camera lights it locally with the reconstructed bloom.
const dirt = `
  float spots(vec2 p) {
    vec3 h = fract(floor(p).xyx * vec3(.1031, .1137, .0973));
    h += dot(h, h.yzx + 33.33);
    h = fract((h.xxy + h.yzz) * h.zyx);
    float r = length(fract(p) - .25 - .5 * h.xy);
    return (1. - smoothstep(.015, .09 + .16 * h.y, r)) * smoothstep(.48, .98, h.z);
  }
  float mask() {
    vec2 p = (vUv - .5) * vec2(delta.y / delta.x, 1.);
    return smoothstep(.08, .42, length(p)) *
      (.45 * spots(p * 9.) + .65 * spots(p * 24.) + spots(p * 71.));
  }`;

function filter(source) {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader: source, depthWrite: false, depthTest: false, toneMapped: false,
    uniforms: { tDiffuse: { value: null }, delta: { value: new THREE.Vector2() } },
  });
}

function tent(mask) {
  // Four bilinear reads at half-texel offsets give separable 1:2:1 weights at a texel centre.
  const mat = filter(taps + `
    uniform sampler2D fine;
    uniform float scatter;
    ${mask}
    void main() {
      gl_FragColor = vec4(mix(texture2D(fine, vUv).rgb, four(), scatter), mask());
    }`);
  mat.uniforms.fine = { value: null };
  mat.uniforms.scatter = { value: film.scatter };
  return mat;
}

const target = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });

export class CameraBloomPass extends Pass {
  constructor() {
    super();
    this.needsSwap = false;
    this.scale = 1;
    this.nMips = film.levels - 1;
    this.renderTargetBright = target();
    this.renderTargetsVertical = Array.from({ length: this.nMips }, target);
    this.renderTargetsHorizontal = Array.from({ length: this.nMips }, target);
    this.down = [this.renderTargetBright, ...this.renderTargetsVertical];
    this.up = this.renderTargetsHorizontal;
    this.materialHighPassFilter = filter(firstDown);
    this.materialHighPassFilter.uniforms.smoothWidth = { value: film.karis };
    this.reduce = [this.materialHighPassFilter, ...this.renderTargetsVertical.map(() =>
      filter(taps + 'void main(){gl_FragColor=vec4(four(),1.);}'))];
    this.expand = tent('float mask(){return 0.;}');
    this.flare = tent(streak);
    this.dust = tent(dirt);
    this.quad = new FullScreenQuad(null);
  }

  setSize(w, h) {
    w = Math.max(RENDER.meter.grid, Math.round(w * this.scale / 2));
    h = Math.max(RENDER.meter.grid + 1, Math.round(h * this.scale / 2));
    for (let i = 0; i < this.down.length; i++) {
      this.down[i].setSize(w, h);
      this.up[i]?.setSize(w, h);
      w = Math.ceil(w / 2); h = Math.ceil(h / 2);
    }
  }

  draw(renderer, mat, src, dest, radius) {
    mat.uniforms.tDiffuse.value = src.texture;
    mat.uniforms.delta.value.set(radius / src.width, radius / src.height);
    this.quad.material = mat;
    renderer.setRenderTarget(dest);
    this.quad.render(renderer);
  }

  render(renderer, writeBuffer, readBuffer) {
    let src = readBuffer;
    for (let i = 0; i < this.down.length; i++) {
      this.draw(renderer, this.reduce[i], src, this.down[i], i ? .75 : 1.);
      src = this.down[i];
    }
    for (let i = this.up.length - 1; i >= 0; i--) {
      const mat = i === 0 ? this.dust : i === film.streakLevel ? this.flare : this.expand;
      mat.uniforms.fine.value = this.down[i].texture;
      this.draw(renderer, mat, src, this.up[i], .5);
      src = this.up[i];
    }
  }

  dispose() {
    releaseTargets(bloomTargets(this));
    for (const mat of this.reduce) mat.dispose();
    this.dust.dispose(); this.flare.dispose(); this.expand.dispose();
    this.quad.dispose();
  }
}

// Render targets a pass owns, for releasing them while the pass is off (src/post.js releaseIdle).
export const bloomTargets = (b) => [b.renderTargetBright, ...b.renderTargetsHorizontal, ...b.renderTargetsVertical];
export const gtaoTargets = (g) => [g.normalRenderTarget, g.gtaoRenderTarget, g.pdRenderTarget].filter(Boolean);
// dispose() frees the GPU side only (three r170 allocates a disposed target again on its next use); a
// target that was never drawn into has no listener and nothing happens.
export function releaseTargets(list) { for (const rt of list) rt.dispose(); }

const _sunView = new THREE.Vector3();

// View-space normal of a pixel from the frame's depth, packed as MeshNormalMaterial packs it. Per axis the
// neighbour whose depth continues the surface best is used (the other one lies across an edge); the sky keeps the
// clear colour's normal. uSceneRect: the part of the depth texture the world was drawn into, in texels.
const DEPTH_NORMAL_FS = `
uniform highp sampler2D tDepth; uniform mat4 uInvProj; uniform vec2 uSceneRect;
varying vec2 vUv;
float fd(ivec2 p) { return texelFetch(tDepth, clamp(p, ivec2(0), ivec2(uSceneRect) - 1), 0).x; }
vec3 vp(ivec2 p, float d) { vec4 v = uInvProj * vec4(vec3((vec2(p) + 0.5) / uSceneRect, d) * 2.0 - 1.0, 1.0); return v.xyz / v.w; }
void main() {
  ivec2 p = ivec2(vUv * uSceneRect);
  float c0 = fd(p);
  if (c0 >= 1.0) { gl_FragColor = vec4(0.4667, 0.4667, 1.0, 1.0); return; }
  ivec2 dx = ivec2(1, 0), dy = ivec2(0, 1);
  float l1 = fd(p - dx), l2 = fd(p - 2 * dx), r1 = fd(p + dx), r2 = fd(p + 2 * dx);
  float b1 = fd(p - dy), b2 = fd(p - 2 * dy), t1 = fd(p + dy), t2 = fd(p + 2 * dy);
  vec3 ce = vp(p, c0);
  vec3 ddx = abs(2.0 * l1 - l2 - c0) < abs(2.0 * r1 - r2 - c0) ? ce - vp(p - dx, l1) : vp(p + dx, r1) - ce;
  vec3 ddy = abs(2.0 * b1 - b2 - c0) < abs(2.0 * t1 - t2 - c0) ? ce - vp(p - dy, b1) : vp(p + dy, t1) - ce;
  gl_FragColor = vec4(normalize(cross(ddx, ddy)) * 0.5 + 0.5, 1.0);
}`;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generate a deterministic GTAO Poisson-denoise noise texture independent of global Math.random state. */
export function generateSeededPdNoise(size = 64, seed = RENDER.post.aoNoiseSeed) {
  const simplex = new SimplexNoise({ random: mulberry32(seed) });
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size; j++) {
      const o = (i * size + j) * 4;
      data[o] = (simplex.noise(i, j) * 0.5 + 0.5) * 255;
      data[o + 1] = (simplex.noise(i + size, j) * 0.5 + 0.5) * 255;
      data[o + 2] = (simplex.noise(i, j + size) * 0.5 + 0.5) * 255;
      data[o + 3] = (simplex.noise(i + size, j + size) * 0.5 + 0.5) * 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

// GTAO whose buffers run at `scale` of the frame and whose denoised result is multiplied directly onto
// the frame (no full-screen copy, no buffer swap). Particles, lines and `userData.noAO` objects are left out,
// and so are `userData.noGTAO` ones (distant backdrop that stays in the GI albedo but gains nothing from screen AO).
export class ScaledGTAOPass extends GTAOPass {
  constructor(scene, camera, w, h, scale) {
    super(scene, camera, Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
    this.scale = scale;
    this.needsSwap = false;
    // the AO and denoise targets only receive full-screen passes; the normal target keeps its depth texture
    this.gtaoRenderTarget.depthBuffer = false;
    this.pdRenderTarget.depthBuffer = false;
    // 24-bit depth is all the AO needs and matches the scene depth precision (no stencil buffer)
    this.depthTexture.format = THREE.DepthFormat;
    this.depthTexture.type = THREE.UnsignedIntType;
    // Ambient-only AO (a map's daylight.aoAmbient): in the denoise pass, a pixel the sun reaches (one tap of
    // the sun's shadow map, facing the sun) gets its occlusion lifted, so AO stops dimming sunlit faces.
    // Remember only changes. A team scene contains thousands of descendants of
    // hidden holders, none of which can contribute to the normal pass.
    this.hiddenForAO = [];
    this.shownForAO = [];
    this.hideForAO = o => {
      if (o.isPoints || o.isLine || o.isSprite || o.userData.noAO || o.userData.noGTAO) {
        this.hiddenForAO.push(o);
        o.visible = false;
      }
    };
    this.sunLight = null; this.sunAmbient = 0;
    this.deferBlend = false;
    const pd = this.pdMaterial;
    Object.assign(pd.uniforms, { sunAo: { value: new THREE.Vector4() }, sunAoMap: { value: null }, sunAoM: { value: new THREE.Matrix4() } });
    pd.fragmentShader = pd.fragmentShader.replace('void main()', 'uniform vec4 sunAo; uniform sampler2D sunAoMap; uniform mat4 sunAoM;\nvoid main()')
      .replace('gl_FragColor = FRAGMENT_OUTPUT;', `if (sunAo.w > 0.0) {
        vec4 sp = sunAoM * vec4(viewPos, 1.0);
        float lit = 1.0;
        if (sp.x > 0.0 && sp.x < 1.0 && sp.y > 0.0 && sp.y < 1.0 && sp.z < 1.0) lit = step(sp.z - 0.0025, unpackRGBAToDepth(texture2D(sunAoMap, sp.xy)));
        lit *= smoothstep(0.04, 0.3, dot(viewNormal, sunAo.xyz));
        denoised = mix(denoised, vec3(1.0), lit * sunAo.w);
      }
      gl_FragColor = FRAGMENT_OUTPUT;`);
    installGtaoRect(this); // the desktop world scale draws it into a corner of its targets (src/gtao_rect.js)
    this.worldRect = null; // [w, h] of the world in chain pixels while the world scale is below 1, else null
    // With depthNormals on, the normals are rebuilt from the depth the world pass already wrote
    // (one full-screen pass at the AO's size) and the AO reads that depth too: the scene is not drawn a second time.
    this.depthNormals = false;
    this.depthNormalMaterial = new THREE.ShaderMaterial({
      uniforms: { tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uSceneRect: { value: new THREE.Vector2(1, 1) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: DEPTH_NORMAL_FS, blending: THREE.NoBlending, depthTest: false, depthWrite: false,
    });
  }
  // Normals of the frame from its depth texture (the scene target's, resolved), into the AO's normal target.
  renderDepthNormals(renderer, depth) {
    const u = this.depthNormalMaterial.uniforms, wr = this.worldRect;
    u.tDepth.value = depth;
    u.uInvProj.value.copy(this.camera.projectionMatrixInverse);
    u.uSceneRect.value.set(wr ? Math.min(wr[0], depth.image.width) : depth.image.width, wr ? Math.min(wr[1], depth.image.height) : depth.image.height);
    this.renderPass(renderer, this.depthNormalMaterial, this.normalRenderTarget, 0x7777ff, 1.0);
  }
  // the world's rect (null = the whole target): viewports and uniforms only, the targets keep their size
  setWorldRect(wh) { this.worldRect = wh; return applyGtaoRect(this, wh); }
  generateNoise(size = 64) { return generateSeededPdNoise(size, RENDER.post.aoNoiseSeed); }
  setScale(s) { this.scale = s; }
  setSize(w, h) { super.setSize(Math.max(1, Math.round(w * this.scale)), Math.max(1, Math.round(h * this.scale))); applyGtaoRect(this, this.worldRect); }
  overrideVisibility() {
    this.scene.traverseVisible(this.hideForAO);
  }
  restoreVisibility() {
    const hide = this.hiddenForAO, show = this.shownForAO;
    for (let i = 0; i < hide.length; i++) hide[i].visible = true;
    for (let i = 0; i < show.length; i++) show[i].visible = false;
    hide.length = show.length = 0;
  }
  render(renderer, writeBuffer, readBuffer) {
    const sceneDepth = this.depthNormals ? readBuffer.depthTexture : null;
    if (sceneDepth) this.renderDepthNormals(renderer, sceneDepth);
    else this.renderSceneNormals(renderer);
    const ownDepth = this.depthTexture, gu = this.gtaoMaterial.uniforms, du = this.pdMaterial.uniforms;
    gu.tDepth.value = du.tDepth.value = sceneDepth || ownDepth;
    this.renderAo(renderer, readBuffer);
  }
  // The scene drawn again with a normal material (and its own depth): what the pass did before change 10, and
  // still does where the frame has no depth texture to read.
  renderSceneNormals(renderer) {
    this.overrideVisibility();
    // The normals shader never samples shadows, and hiding noAO objects (plus normal-cell
    // proxies) makes this pass unsuitable for updating the sun shadow map. Keep the shadow
    // map rendered by worldPass untouched during the normals override pass.
    const shadow = renderer.shadowMap, auto = shadow.autoUpdate, needs = shadow.needsUpdate;
    shadow.autoUpdate = false;
    shadow.needsUpdate = false;
    // This is the immediate successor of worldPass. Its camera and poses
    // are unchanged, and normal-cell proxies already have identity matrices.
    const update = this.scene.matrixWorldAutoUpdate;
    this.scene.matrixWorldAutoUpdate = false;
    try {
      this.showNormalCells?.(this.hiddenForAO, this.shownForAO);
      this.renderOverride(renderer, this.normalMaterial, this.normalRenderTarget, 0x7777ff, 1.0);
    }
    finally {
      this.scene.matrixWorldAutoUpdate = update;
      shadow.autoUpdate = auto; shadow.needsUpdate = needs;
      this.restoreVisibility();
    }
  }
  renderAo(renderer, readBuffer) {
    const u = this.gtaoMaterial.uniforms, cam = this.camera;
    u.cameraNear.value = cam.near; u.cameraFar.value = cam.far;
    u.cameraProjectionMatrix.value.copy(cam.projectionMatrix);
    u.cameraProjectionMatrixInverse.value.copy(cam.projectionMatrixInverse);
    u.cameraWorldMatrix.value.copy(cam.matrixWorld);
    this.renderPass(renderer, this.gtaoMaterial, this.gtaoRenderTarget, 0xffffff, 1.0);
    this.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(cam.projectionMatrixInverse);
    const sun = this.sunAmbient > 0 && this.sunLight, pu = this.pdMaterial.uniforms;
    if (sun && sun.shadow.map) {
      pu.sunAoMap.value = sun.shadow.map.texture;
      pu.sunAoM.value.multiplyMatrices(sun.shadow.matrix, cam.matrixWorld);
      _sunView.copy(sun.position).sub(sun.target.position).normalize().transformDirection(cam.matrixWorldInverse);
      pu.sunAo.value.set(_sunView.x, _sunView.y, _sunView.z, this.sunAmbient);
    } else { pu.sunAo.value.w = 0; pu.sunAoMap.value = null; }
    this.renderPass(renderer, this.pdMaterial, this.pdRenderTarget, 0xffffff, 1.0);
    // With the air pass on, its composite multiplies the frame by this AO texture itself (one less
    // full-screen draw and render-target switch); otherwise blend here as before.
    if (this.deferBlend) return;
    this.blendMaterial.uniforms.intensity.value = this.blendIntensity;
    this.blendMaterial.uniforms.tDiffuse.value = this.pdRenderTarget.texture;
    this.renderPass(renderer, this.blendMaterial, readBuffer);
  }
}

// Last HDR pass, in the old OutputPass slot. The display target can be 8-bit on touch and FXAA
// expects sRGB. Do all grading here, before a single transfer, leaving alpha for figurePost.
// The picture is Ultra's (src/render_ultra_shaders.js ULTRA_FINAL_FS): the same exposure, curve and contrast, then the
// map's white balance and saturation on the encoded values. The per-map split tints, black lift, gain and saturation
// that used to follow the curve here are gone: a lift of .006-.022 is added in linear light, where it is 20-40 levels
// of grey-blue over every shadow, and with the teal shadow tint it was the veil that High and the tablet had and
// Ultra did not (measured per part: tools/photo-shots.mjs --ablate=1, tools/photo-tone.py).
// Three supplies toneMappingExposure even for a custom shader. The meter injects its EV factor
// after the lens mix, directly before the curve. Use a string literal to retain the hook in minified builds.
const exposureHook = '// tone mapping';
export const CameraShader = {
  name: 'Camera',
  vertexShader: LOCAL_VERT,
  uniforms: {
    ...localUniforms(),
    tDiffuse: { value: null }, bloomTex: { value: null }, lineTex: { value: null },
    filmic: { value: true }, graded: { value: false }, bloomMix: { value: 0 },
    grade: { value: new THREE.Vector4(1, 1, 1, 1) }, desat: { value: 0 }, gain: { value: 1 },
    lookSat: { value: TONE.saturation }, contrast: { value: TONE.contrast }, hueKeep: { value: TONE.hueKeep },
    vignette: { value: LENS_LOOK.vignette },
  },
  fragmentShader: `
    #include <tonemapping_pars_fragment>
    uniform sampler2D tDiffuse;
    uniform sampler2D bloomTex, lineTex;
    uniform bool filmic, graded;
    uniform float gain, desat, bloomMix, lookSat, contrast, hueKeep, vignette;
    ${FILMIC_GLSL}
    ${LOCAL_GLSL}
    ${MOMENT_GLSL}
    uniform vec4 grade;
    varying vec2 vUv;

    // The camera layer's display transform (src/tone_curve.js): one curve, applied once, exposure in front of it.
    vec3 response(vec3 hdr) {
      if (!filmic) return NeutralToneMapping(hdr);
      return filmicCurve(hdr * toneMappingExposure, contrast, lookSat, hueKeep);
    }
    // display-encoded in and out, in ULTRA_FINAL_FS's order: white balance, saturation, vignette
    vec3 printFilm(vec3 c) {
      c *= grade.rgb;
      c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, grade.a * (1. - desat));
      vec2 d = vUv - .5;
      return killMoment(c * (1. - vignette * smoothstep(.08, .55, dot(d, d))), vUv);
    }
    void main() {
      gl_FragColor = texture2D(tDiffuse, vUv);
      if (bloomMix > 0.) {
        vec4 b = texture2D(bloomTex, vUv);
        vec3 hdr = mix(gl_FragColor.rgb, b.rgb, bloomMix);
        hdr += b.rgb * b.a * ${film.dirt.toFixed(4)};
        vec4 wide = texture2D(lineTex, vUv);
        hdr += vec3(.62, .80, 1.) * wide.a * ${film.streak.toFixed(4)};
        gl_FragColor.rgb = localK.x > 0. ? localExposure(hdr, wide.rgb, log2(toneMappingExposure * gain)) : hdr;
      }
      ${exposureHook}
      vec3 c = response(max(gl_FragColor.rgb * gain, vec3(0.)));
      c = sRGBTransferOETF(vec4(max(c, vec3(0.)), 1.)).rgb;
      if (graded) c = printFilm(c);
      gl_FragColor.rgb = c;
    }`,
};

// Map changes are uniform updates only. Do not retain a previous map's look or a disabled RT.
export function setCamera(output, finish, bloom, cfg, tier, mapId = null) {
  const u = output.uniforms, f = cfg?.film;
  const active = tier !== 'low' && tier !== 'ultra';
  const lit = active && bloom.enabled;
  u.graded.value = finish.graded.value = active;
  u.filmic.value = active && (f?.toneMapping ?? RENDER.post.toneMapping) === 'filmic';
  u.grade = finish.grade;
  u.desat = finish.desat;
  u.bloomTex.value = lit ? bloom.up[0].texture : null;
  u.lineTex.value = lit ? bloom.up[film.streakLevel].texture : null;
  u.bloomMix.value = lit ? film.mix : 0;
  setLocal(u, lit ? bloom.down[bloom.down.length - 1].texture : null);
  u.localDay = DAY; // the shared object: ShaderPass cloned the shader's uniforms
  u.contrast.value = mapContrast((f?.curve ?? film.curve) + photoTrim(mapId).curve);
  u.vignette.value = LENS_LOOK.vignette;
  // exposure of the display transform: Ultra's own trim, so both frames expose the same scene alike
  u.gain.value = active ? displayGain(mapId) : 1;
  if (!active) return;
  finish.grain.value = LENS_LOOK.grain;
  finish.ca.value = LENS_LOOK.ca;
  finish.vignette.value = 0;
}

// Display-referred finish after tone mapping: chromatic aberration toward the edges, white balance and
// saturation (per map and weather), a gentle S-curve, vignette, film grain, the flash-bang white-out and a
// triangular dither of about one 8-bit step (removes banding in the sky, fog and dark gradients).
export const FinalShader = {
  uniforms: {
    graded: { value: false }, barrelHeat: { value:new THREE.Vector3() }, harbour: { value: 0 }, tDiffuse: { value: null }, time: { value: 0 },
    grain: { value: 0.035 }, vignette: { value: 0.28 }, ca: { value: 0.0011 },
    sharpen: { value: 0 }, figureSharpen: { value: 0 }, texel: { value: new THREE.Vector2(1 / 1024, 1 / 768) },
    flash: { value: 0 }, desat: { value: 0 }, grade: { value: new THREE.Vector4(1, 1, 1, 1) }, dither: { value: 1 },
    curve: { value: 0.18 }, toeK: { value: 1 }, ...lensUniforms(),
  },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: [
    'uniform bool graded; uniform sampler2D tDiffuse; uniform float time, grain, vignette, ca, flash, desat, dither, sharpen, figureSharpen, harbour, curve, toeK; uniform vec4 grade; uniform vec2 texel;',
    LENS_DECL,
    HEAT_UV,
    'varying vec2 vUv;',
    'float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
    'void main() {',
    '  vec2 imageUV=heatUV(vUv,texel,time);',
    '  vec2 d = vUv - 0.5;',
    '  float r2 = dot(d, d);',
    '  vec3 col;',
    '  if (ca > 0.0) {',
    '    vec2 off = d * ca * (0.4 + r2 * 3.0);',
    '    col = vec3(texture2D(tDiffuse, imageUV + off).r, texture2D(tDiffuse, imageUV).g, texture2D(tDiffuse, imageUV - off).b);',
    '  } else col = texture2D(tDiffuse, imageUV).rgb;',
    // unsharp mask on the display-referred frame: this pass also upsamples the render chain into the
    // canvas on a tablet, and a bilinear upscale alone looks soft (QUALITY[...].sharpen)
    // figureSharpen: the same unsharp mask on distant-soldier pixels only (alpha 0 where src/soldier_aa.js tags
    // them, 1 everywhere else), undoing what the MSAA resolve averages out of a figure a few pixels wide
    '  float sharp = sharpen;',
    '  if (figureSharpen > 0.0) sharp += figureSharpen * (1.0 - clamp(texture2D(tDiffuse, imageUV).a, 0.0, 1.0));',
    '  if (sharp > 0.0) {',
    '    vec3 nb = texture2D(tDiffuse, imageUV + vec2(texel.x, 0.0)).rgb + texture2D(tDiffuse, imageUV - vec2(texel.x, 0.0)).rgb',
    '            + texture2D(tDiffuse, imageUV + vec2(0.0, texel.y)).rgb + texture2D(tDiffuse, imageUV - vec2(0.0, texel.y)).rgb;',
    '    col += (col - nb * 0.25) * sharp;',
    '  }',
    '  float l = luminance(col);',
    '  if (!graded) {',
    '    col *= grade.rgb;',
    '    if(harbour>.5){float toe=1.-smoothstep(.08,.55,dot(col,vec3(.21,.72,.07)));col+=toe*vec3(-.004,.005,.015)*toeK;}',
    '    l = dot(col, vec3(0.2126, 0.7152, 0.0722));',
    '    col = mix(vec3(l), col, grade.w * (1.0 - desat));',
    '    col = mix(col, col * col * (3.0 - 2.0 * col), curve);',
    '  }',
    LENS_BODY,
    '  col *= 1.0 - vignette * smoothstep(0.12, 0.62, r2);',
    '  float n = hash(gl_FragCoord.xy + fract(time) * 517.0) - 0.5;',
    // grain by luminance: strongest in the mid-tones, a quarter of it at black and at white (LENS_LOOK)
    `  col += n * grain * mix(${LENS_LOOK.grainShadow.toFixed(3)}, 1.0, clamp(4.0 * l * (1.0 - l), 0.0, 1.0));`,
    '  col += vec3(1.0, 0.96, 0.9) * flash;',
    '  col += (hash(gl_FragCoord.xy * 1.37 + fract(time * 7.0) * 113.0) + hash(gl_FragCoord.yx + 41.0 + fract(time * 3.0) * 71.0) - 1.0) * dither / 255.0;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}',
  ].join('\n'),
};
