// Air you can see, in every direction: one pass of the post chain (src/post.js) that marches each view ray
// through the atmosphere at half resolution and blends the result into the HDR frame before the weapon,
// the bloom and the tone curve see it.
//   - the sun's real shadow map is tested at every sample, so beams stand where light is and shade cuts them
//   - sky light is scattered into shaded air as well (weighted by the baked sky visibility of src/render_gi.js,
//     so air under a roof is dim, and thicker: dust)
//   - what lies behind the air is dimmed by it (extinction), not only veiled
//   - density falls off with height; past the marched distance geometry melts into the horizon colour
//   - blurred and upsampled with depth weights, so silhouettes stay clean
// It replaces the per-material march of src/pier_air.js on every map with an entry in AIR_LOOKS: while the
// pass runs, that march's strength uniform is held at zero (its programs are unchanged).
// Looks only. Switch it off for a measurement with ?air=0 in the address, or __game.post.air.off = true.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RENDER } from './config_render.js';
import { AIR, AIR_TIERS, AIR_LOOKS } from './air_volume_config.js';
import { AIR_VS, AIR_DEPTH_FS, AIR_MARCH_FS, AIR_BLUR_FS, AIR_COMPOSITE_FS, airCompositeFS } from './air_volume_shaders.js';
import { GI_UNIFORMS } from './gi_shader.js';
import { airU } from './pier_air.js';
import { DAYLIGHT } from './pier_sky.js';
import { CENTRAL_SKY } from './hk_sky.js';
import { PLATE_LOOKS } from './sky.js';

const URL_OFF = /[?&]air=0(&|$)/.test(globalThis.location?.search || '');
const URL_NOBEAM = /[?&]beam=0(&|$)/.test(globalThis.location?.search || ''); // measurement: the air without its sun shafts

// The frame's depth as a texture: the air pass reads it after the world is drawn. Under MSAA the depth
// samples are resolved into it only while the pass is on (AirVolumePass.configure sets resolveDepthBuffer).
export function withSceneDepth(target) {
  const depth = new THREE.DepthTexture(target.width, target.height);
  depth.type = THREE.UnsignedIntType;
  depth.format = THREE.DepthFormat;
  depth.minFilter = depth.magFilter = THREE.NearestFilter;
  depth.name = 'post.scene.depth';
  target.depthTexture = depth;
  return target;
}

// Which AIR_LOOKS entry a lighting rig is showing (the look tables are the identity of a map's look), and the
// fog density that look was authored with (the weather thickens the air relative to it).
function lookOf(lighting) {
  for (const key in DAYLIGHT) if (lighting.daylight === DAYLIGHT[key]) return [key, DAYLIGHT[key].density];
  if (lighting.lookCfg && lighting.lookCfg === CENTRAL_SKY) return ['hkcentral', CENTRAL_SKY.fogD];
  for (const key in PLATE_LOOKS) if (lighting.lookCfg && lighting.lookCfg === PLATE_LOOKS[key][1]) return [key, PLATE_LOOKS[key][1].fogDensity];
  return [null, 0];
}

const target = (name, format = THREE.RGBAFormat) => {
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, format, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  rt.texture.name = name;
  rt.texture.generateMipmaps = false;
  return rt;
};
const material = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({
  vertexShader: AIR_VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra,
});

export class AirVolumePass extends Pass {
  constructor(scene, camera, lighting) {
    super();
    this.scene = scene; this.camera = camera; this.lighting = lighting;
    this.needsSwap = false;
    this.enabled = false;
    this.off = URL_OFF;   // measurement switch: the pass is skipped and the per-material march comes back
    this.look = null; this.baseFog = 0; this.tier = null;
    this.sunFrac = 1;     // the sun relative to the map's clear-sky sun (src/post.js hands on what src/render_gi.js measured)
    this.beams = !URL_NOBEAM;
    this.z = target('post.air.z', THREE.RedFormat); // view distance, full resolution
    this.a = target('post.air.a'); this.b = target('post.air.b'); // half resolution
    const G = GI_UNIFORMS;
    // the rects in use (src/world_rect.js): the whole targets unless the world scale is below 1
    this.worldRect = null;
    const uZRect = { value: new THREE.Vector2(2, 2) }, uAirRect = { value: new THREE.Vector2(1, 1) };
    this.rect = { uZRect, uAirRect };
    this.march = material(AIR_MARCH_FS, {
      tZ: { value: this.z.texture }, uZRect, tShadow: { value: null }, giVol: G.giVol,
      uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uToShadow: { value: new THREE.Matrix4() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunRad: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uBeam: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() }, uHorizonSun: G.giFogSun,
      uAir: { value: new THREE.Vector4() }, uShape: { value: new THREE.Vector4() }, uLight: { value: new THREE.Vector4() },
      uMisc: { value: new THREE.Vector2() },
      giMin: G.giMin, giSize: G.giSize, giW: G.giW, giShadow: G.giShadow, giEdge: G.giEdge, giMode: G.giMode, giShadowK: G.giShadowK,
    });
    const tZ = { value: this.z.texture };
    this.depth = material(AIR_DEPTH_FS, { tDepth: { value: null }, uZ: { value: new THREE.Vector2() } });
    this.blur = material(AIR_BLUR_FS, { tZ, uZRect, uAirRect, tAir: { value: null }, uDir: { value: new THREE.Vector2(1, 0) }, uTaps: { value: 3 } });
    // frame * transmittance * AO + in-scattered light; the frame's alpha carries the distant-figure tag
    // (src/soldier_aa.js) and is kept
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white.name = 'post.air.white';
    white.needsUpdate = true;
    this.white = white;
    this.composite = material(AIR_COMPOSITE_FS, {
      tZ, uZRect, uAirRect, tAir: { value: this.a.texture }, tAo: { value: white }, aoMix: { value: 0 }, aoOn: { value: 0 },
      uAoK: { value: new THREE.Vector2(1, 1) }, uAoMax: { value: new THREE.Vector2(1, 1) },
    }, {
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    // the desktop world scale's variant: reads the resolved frame and writes the composite into
    // `redirect` (a plain chain-sized target, src/upscale_pass.js) instead of blending into the MSAA scene target
    const cu = this.composite.uniforms;
    this.compositeCopy = material(airCompositeFS(true), {
      tZ, uZRect, uAirRect, tAir: cu.tAir, tAo: cu.tAo, aoMix: cu.aoMix, aoOn: cu.aoOn, uAoK: cu.uAoK, uAoMax: cu.uAoMax, tFrame: { value: null },
    }, { blending: THREE.NoBlending });
    this.redirect = null;
    this.quad = new FullScreenQuad(this.march);
  }

  // Compile the copy variant now (loading): it is only drawn below world scale 1. Drawn into one texel of `into`.
  warmCopy(renderer, into) {
    if (!into || !this.enabled) return;
    const prev = renderer.getRenderTarget(), keep = into.viewport.clone();
    try {
      this.compositeCopy.uniforms.tFrame.value = this.white;
      into.viewport.set(0, 0, 1, 1);
      this.quad.material = this.compositeCopy;
      renderer.setRenderTarget(into);
      this.quad.render(renderer);
    } catch { /* compiled on first use instead */ }
    finally { into.viewport.copy(keep); renderer.setRenderTarget(prev); this.compositeCopy.uniforms.tFrame.value = null; }
  }

  // Called by the post chain whenever the quality tier or the map's look changes.
  configure(tierName, sceneTarget) {
    const [key, baseFog] = lookOf(this.lighting);
    this.tier = AIR_TIERS[tierName] || null;
    this.look = (key && AIR_LOOKS[key]) || null;
    this.baseFog = baseFog;
    this.enabled = !!(this.tier && this.look);
    if (sceneTarget) sceneTarget.resolveDepthBuffer = (this.active || this.keepDepth || this.needDepth) && sceneTarget.samples > 0;
    if (!this.enabled) { this.z.dispose(); this.a.dispose(); this.b.dispose(); }
  }

  get active() { return this.enabled && !this.off; }

  // When the AO pass's final multiply is folded into our composite, it hands over its denoised texture, and the
  // rect of it in use (uv scale and last texel centre, src/gtao_rect.js)
  setAo(texture, mix, rect = null) {
    const u = this.composite.uniforms;
    u.tAo.value = texture || this.white;
    u.aoMix.value = texture ? mix : 0;
    u.aoOn.value = texture ? 1 : 0;
    if (rect) { u.uAoK.value.copy(rect.uRectK.value); u.uAoMax.value.copy(rect.uRectMax.value); }
    else { u.uAoK.value.set(1, 1); u.uAoMax.value.set(1, 1); }
  }

  setSize(w, h) {
    const hw = Math.max(1, Math.ceil(w / 2)), hh = Math.max(1, Math.ceil(h / 2));
    this.z.setSize(w, h); this.a.setSize(hw, hh); this.b.setSize(hw, hh);
    this.setWorldRect(this.worldRect);
  }

  // The world's rect [w, h] (null = the whole targets): viewports and uniforms only, nothing is reallocated.
  setWorldRect(wh) {
    this.worldRect = wh;
    const w = wh ? Math.min(wh[0], this.z.width) : this.z.width, h = wh ? Math.min(wh[1], this.z.height) : this.z.height;
    const hw = Math.min(this.a.width, Math.max(1, Math.ceil(w / 2))), hh = Math.min(this.a.height, Math.max(1, Math.ceil(h / 2)));
    this.z.viewport.set(0, 0, w, h); this.a.viewport.set(0, 0, hw, hh); this.b.viewport.set(0, 0, hw, hh);
    this.rect.uZRect.value.set(w, h); this.rect.uAirRect.value.set(hw, hh);
  }

  // Before the world is drawn: the per-material march stands down while this pass carries the air.
  begin(sceneTarget) {
    if (sceneTarget && sceneTarget.samples > 0) sceneTarget.resolveDepthBuffer = this.active || !!this.keepDepth || !!this.needDepth; // keepDepth: the TAA reads it too; needDepth: the reflection capture
    if (this.active) airU.pierMist.value = 0;
  }

  update() {
    const L = this.lighting, sun = L.sun, fog = this.scene.fog, cam = this.camera, k = this.look, u = this.march.uniforms;
    const shadow = sun.shadow, map = shadow.map;
    u.tShadow.value = map ? map.texture : null;
    if (map) u.uToShadow.value.copy(shadow.matrix);
    u.uProjInv.value.copy(cam.projectionMatrixInverse);
    u.uCamWorld.value.copy(cam.matrixWorld);
    const pi = cam.projectionMatrixInverse.elements;
    this.depth.uniforms.uZ.value.set(pi[11], pi[15]);
    u.uSunDir.value.copy(L.sunDir);
    u.uSunRad.value.copy(sun.color).multiplyScalar(sun.intensity * k.sun * AIR.sunShare);
    const B = AIR.beam, bf = this.beams ? THREE.MathUtils.smoothstep(this.sunFrac, B.sunFrom, B.sunFull) : 0;
    u.uBeam.value.copy(sun.color).multiplyScalar(sun.intensity * k.sun * B.gain * (k.beam ?? 1) * (this.tier.beam ?? 1) * bf);
    u.uAmb.value.copy(fog.color).multiplyScalar(k.amb * AIR.skyShare);
    u.uAmb.value.r *= k.ambTint[0]; u.uAmb.value.g *= k.ambTint[1]; u.uAmb.value.b *= k.ambTint[2];
    u.uHorizon.value.copy(fog.color).multiplyScalar(k.horizon);
    u.uHorizon.value.r *= k.ambTint[0]; u.uHorizon.value.g *= k.ambTint[1]; u.uHorizon.value.b *= k.ambTint[2];
    // a weather preset with thicker fog thickens the air with it (the map's own fog density is the reference)
    const wx = this.baseFog > 0 ? Math.min(AIR.wxMax, Math.max(1, fog.density / this.baseFog)) : 1;
    u.uAir.value.set(k.sigma * wx, k.maxDist, k.farHaze, this.tier.steps);
    u.uShape.value.set(k.y0, 1 / k.scaleH, k.floor, k.indoor);
    u.uLight.value.set(map ? sun.shadow.intensity : 0, k.shade, k.near, k.far);
    u.uMisc.value.set(k.indoorAmb, RENDER.fog.sunPower);
  }

  render(renderer, writeBuffer, readBuffer) {
    const depth = readBuffer.depthTexture;
    if (this.off || !depth) return;
    this.update();
    const auto = renderer.autoClear, quad = this.quad;
    renderer.autoClear = false;
    this.depth.uniforms.tDepth.value = depth;
    quad.material = this.depth;
    renderer.setRenderTarget(this.z);
    quad.render(renderer);
    quad.material = this.march;
    renderer.setRenderTarget(this.a);
    quad.render(renderer);
    const bu = this.blur.uniforms;
    bu.uTaps.value = this.tier.blur;
    quad.material = this.blur;
    bu.tAir.value = this.a.texture; bu.uDir.value.set(1, 0);
    renderer.setRenderTarget(this.b);
    quad.render(renderer);
    bu.tAir.value = this.b.texture; bu.uDir.value.set(0, 1);
    renderer.setRenderTarget(this.a);
    quad.render(renderer);
    if (this.redirect) {
      this.compositeCopy.uniforms.tFrame.value = readBuffer.texture;
      quad.material = this.compositeCopy;
      renderer.setRenderTarget(this.redirect);
    } else {
      quad.material = this.composite;
      renderer.setRenderTarget(readBuffer);
    }
    quad.render(renderer);
    renderer.autoClear = auto;
  }

  dispose() {
    this.z.dispose(); this.a.dispose(); this.b.dispose(); this.white.dispose();
    this.depth.dispose(); this.march.dispose(); this.blur.dispose(); this.composite.dispose(); this.compositeCopy.dispose();
    this.quad.dispose();
  }
}
