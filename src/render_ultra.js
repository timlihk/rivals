// Ultra tier frame (replaces the composer chain of src/post.js while the tier is on):
//   world (jittered, HDR, depth texture) -> half-res screen-space pass: AO + contact shadow + linear depth
//   (read back by the materials next frame, src/gi_ultra.js) -> half-res mip-mapped colour for reflections ->
//   quarter-res sun shafts added into the world -> view model drawn into depth range [0, vmDepth] (no depth
//   clear, so the world depth survives and the view model is masked by depth) -> TAA -> threshold-free bloom
//   -> display pass (tone mapping, output colour space, grade, vignette, dither) to the canvas.
// Render targets exist only while the tier is on. Features can be switched off one by one (setFeature) by
// uniforms and skipped passes, never by recompiling.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { RENDER } from './config_render.js';
import { GI_FLAGS, GI_UNIFORMS, refreshHooked } from './gi_shader.js';
import { UX_UNIFORMS } from './gi_ultra.js';
import { createNearCascade } from './render_csm.js';
import { halton, jitterProjection, createGovernor } from './render_math.js';
import { isCut } from './taa_math.js';
import { LOCAL_VERT, localUniforms, setLocal } from './local_exposure.js';
import { FS_VERT, SS_FS, SS_BLUR_FS, DOWN_FS, SHAFT_FS, SHAFT_ADD_FS, TAA_FS, BLOOM_DOWN_FS, BLOOM_UP_FS, ULTRA_FINAL_FS } from './render_ultra_shaders.js';

const U = RENDER.ultra;
export const FEATURES = ['ao', 'contact', 'ssr', 'pcss', 'shafts'];
const LABELS = { ao: 'ambient occlusion', contact: 'contact shadows', ssr: 'reflections', pcss: 'soft shadows', shafts: 'light shafts' };

const mat = (fs, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra });
const rt = (w, h, opts) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, depthBuffer: false, ...opts });

function makeMaterials(final) {
  const fu = final.material.uniforms; // shared with the other tiers' display pass (grade is linked to the sky)
  return {
    ss: mat(SS_FS, { tDepth: { value: null }, uProj: { value: new THREE.Matrix4() }, uInvProj: { value: new THREE.Matrix4() }, uFull: { value: new THREE.Vector2() }, uSunV: { value: new THREE.Vector3() }, uFrame: { value: 0 }, uAO: { value: new THREE.Vector4(U.ao.radius, U.ao.power, U.ao.maxDist, 1) }, uCS: { value: new THREE.Vector4(U.contact.length, U.contact.thickness, U.contact.maxDist, 1) } }),
    blur: mat(SS_BLUR_FS, { tSS: { value: null }, uTexel: { value: new THREE.Vector2() } }),
    down: mat(DOWN_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } }),
    shaft: mat(SHAFT_FS, { tDepth: { value: null }, tNear: { value: null }, tFar: { value: null }, uNearM: { value: new THREE.Matrix4() }, uFarM: { value: new THREE.Matrix4() }, uInvVP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3() }, uP: { value: new THREE.Vector4(0, U.shafts.g, U.shafts.maxDist, 0) }, uFog: { value: new THREE.Vector2(RENDER.fog.heightRef, RENDER.fog.falloff) }, uFrame: { value: 0 }, uNearOn: { value: 1 } }),
    shaftAdd: mat(SHAFT_ADD_FS, { tShaft: { value: null }, uSunC: { value: new THREE.Color() } }, { blending: THREE.AdditiveBlending, transparent: true }),
    taa: mat(TAA_FS, { tCur: { value: null }, tHist: { value: null }, tDepth: { value: null }, uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2(0.1, 1000) }, uT: { value: new THREE.Vector4(U.taa.feedback, U.taa.feedbackMove, U.taa.gamma, U.taa.gammaVm) }, uVm: { value: U.vmDepth }, uReset: { value: 1 } }),
    bdown: mat(BLOOM_DOWN_FS, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uKaris: { value: 0 } }),
    bup: mat(BLOOM_UP_FS, { tSrc: { value: null }, tBase: { value: null }, uTexel: { value: new THREE.Vector2() } }),
    debug: mat('varying vec2 vUv; uniform sampler2D tSS; uniform int uCh; void main() { vec4 s = texture2D(tSS, vUv); gl_FragColor = vec4(vec3(uCh == 0 ? s.r : uCh == 1 ? s.g : fract(s.b / 10.0)), 1.0); }', { tSS: { value: null }, uCh: { value: 0 } }),
    final: mat(ULTRA_FINAL_FS, { tColor: { value: null }, tBloom: { value: null }, tDepth: { value: null }, uVmNF: { value: new THREE.Vector2(0.01, 12) }, uDof: { value: new THREE.Vector4(0, U.vmDepth, U.dof.near, U.dof.far) }, uTexel: { value: new THREE.Vector2() }, uSharpen: { value: U.taa.sharpen }, uGain: { value: 1 }, uContrast: { value: 1.2 }, uBloomMix: { value: U.bloom.mix }, uBloomN: { value: U.bloom.levels }, toneMappingExposure: { value: 1 }, time: fu.time, barrelHeat:fu.barrelHeat, grain: { value: 0 }, vignette: fu.vignette, flash: fu.flash, desat: fu.desat, grade: fu.grade, dither: fu.dither, ...localUniforms() }, { toneMapped: true, vertexShader: LOCAL_VERT }),
  };
}

export function createUltra(renderer, scene, camera, vmScene, vmCamera, lighting, final) {
  const M = makeMaterials(final);
  const quad = new FullScreenQuad(null);
  const csm = createNearCascade(scene, lighting);
  const feat = Object.fromEntries(FEATURES.map((k) => [k, true]));
  let on = false, T = null, W = 2, H = 2, frame = 0, reset = true, cur = 0, lastT = -1;
  const gov = createGovernor(U.govern);
  const lastPos = new THREE.Vector3(), lastDir = new THREE.Vector3(), dir = new THREE.Vector3();
  let seen = false;
  const vp = new THREE.Matrix4(), prevVP = new THREE.Matrix4(), invVP = new THREE.Matrix4(), savedP = new THREE.Matrix4(), savedVmP = new THREE.Matrix4();

  // Full-screen pass; renderer.autoClear is off for the whole ultra frame (see render), so a pass that
  // blends into its target (the shafts) keeps what is there.
  const draw = (m, target, clear = true) => {
    quad.material = m;
    renderer.setRenderTarget(target);
    if (clear) renderer.clear(true, false, false);
    quad.render(renderer);
  };

  function alloc() {
    free();
    const hw = W >> 1, hh = H >> 1, qw = W >> 2, qh = H >> 2;
    const depth = new THREE.DepthTexture(W, H, THREE.UnsignedIntType);
    T = {
      world: rt(W, H, { depthBuffer: true, depthTexture: depth }),
      ss0: rt(hw, hh), ss: rt(hw, hh),
      color: rt(hw, hh, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }),
      shaft: rt(qw, qh),
      hist: [rt(W, H), rt(W, H)],
      down: [], up: [],
    };
    for (let i = 0, w = hw, h = hh; i < U.bloom.levels; i++, w >>= 1, h >>= 1) {
      T.down.push(rt(Math.max(1, w), Math.max(1, h)));
      T.up.push(i < U.bloom.levels - 1 ? rt(Math.max(1, w), Math.max(1, h)) : null);
    }
    UX_UNIFORMS.uxSS.value = T.ss.texture;
    UX_UNIFORMS.uxColor.value = T.color.texture;
    UX_UNIFORMS.uxRes.value.set(T.ss.width, T.ss.height, 1 / T.ss.width, 1 / T.ss.height);
    reset = true;
  }
  function free() {
    if (!T) return;
    for (const k of ['world', 'ss0', 'ss', 'color', 'shaft']) T[k].dispose();
    T.world.depthTexture.dispose();
    for (const r of [...T.hist, ...T.down, ...T.up]) if (r) r.dispose();
    T = null;
    UX_UNIFORMS.uxSS.value = null; UX_UNIFORMS.uxColor.value = null;
  }

  // Unjittered view-projection of a camera.
  const viewProj = (cam, out) => out.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);

  function screenSpace() {
    const s = M.ss.uniforms;
    s.tDepth.value = T.world.depthTexture;
    s.uProj.value.copy(camera.projectionMatrix); s.uInvProj.value.copy(camera.projectionMatrixInverse);
    s.uFull.value.set(W, H);
    s.uSunV.value.copy(lighting.sunDir).transformDirection(camera.matrixWorldInverse);
    s.uFrame.value = frame % 64;
    s.uAO.value.w = feat.ao ? 1 : 0;
    s.uCS.value.w = feat.contact && lighting.sun.intensity > 0.05 ? 1 : 0;
    draw(M.ss, T.ss0);
    M.blur.uniforms.tSS.value = T.ss0.texture;
    M.blur.uniforms.uTexel.value.set(1 / T.ss0.width, 1 / T.ss0.height);
    draw(M.blur, T.ss);
    if (feat.ssr) {
      M.down.uniforms.tSrc.value = T.world.texture;
      M.down.uniforms.uTexel.value.set(1 / W, 1 / H);
      draw(M.down, T.color);
    }
  }

  function shafts() {
    const sun = lighting.sun, fog = scene.fog;
    const sf = THREE.MathUtils.smoothstep(api.sunFrac, U.shafts.sunFrom, U.shafts.sunFull);
    const k = U.shafts.density * Math.min(U.shafts.fogMax, fog && fog.density ? fog.density / 0.003 : 1) * U.shafts.strength * sf;
    if (!feat.shafts || !sun.shadow.map || sun.intensity < 0.05 || k <= 0) return;
    const s = M.shaft.uniforms, n = csm.light.shadow;
    s.tDepth.value = T.world.depthTexture;
    s.tFar.value = sun.shadow.map.texture; s.uFarM.value.copy(sun.shadow.matrix);
    s.uNearOn.value = csm.on && n.map ? 1 : 0;
    if (n.map) { s.tNear.value = n.map.texture; s.uNearM.value.copy(n.matrix); }
    s.uInvVP.value.copy(invVP);
    s.uCam.value.copy(camera.position); s.uSun.value.copy(lighting.sunDir);
    s.uP.value.x = k; s.uFrame.value = frame % 64;
    draw(M.shaft, T.shaft);
    M.shaftAdd.uniforms.tShaft.value = T.shaft.texture;
    M.shaftAdd.uniforms.uSunC.value.copy(sun.color).multiplyScalar(sun.intensity);
    draw(M.shaftAdd, T.world, false);
  }

  // Screen overlays of the view-model scene (the weather's lens drops: full-screen, no depth test) are drawn
  // after TAA instead, so they neither smear under reprojection nor mask the whole screen as view model.
  const overlays = [];
  const isOverlay = (o) => o.isMesh && o.visible && o.renderOrder >= 999 && o.material && o.material.depthTest === false;
  // The view model over the world without a depth clear: its depth is squeezed into [0, vmDepth].
  function viewModel() {
    const gl = renderer.getContext();
    overlays.length = 0;
    for (const o of vmScene.children) if (isOverlay(o)) { overlays.push(o); o.visible = false; }
    renderer.setRenderTarget(T.world);
    gl.depthRange(0, U.vmDepth);
    try { renderer.render(vmScene, vmCamera); } finally { gl.depthRange(0, 1); }
  }
  function drawOverlays(target) {
    if (!overlays.length) return;
    renderer.setRenderTarget(target);
    for (const o of overlays) { o.visible = true; renderer.render(o, vmCamera); }
  }

  function taa() {
    const t = M.taa.uniforms, out = T.hist[cur], prev = T.hist[1 - cur];
    t.tCur.value = T.world.texture; t.tHist.value = prev.texture; t.tDepth.value = T.world.depthTexture;
    t.uInvVP.value.copy(invVP); t.uPrevVP.value.copy(prevVP);
    t.uRes.value.set(W, H); t.uReset.value = reset ? 1 : 0; t.uNF.value.set(camera.near, camera.far);
    draw(M.taa, out);
    return out;
  }

  function bloom(src) {
    const d = M.bdown.uniforms, u = M.bup.uniforms, n = T.down.length;
    let input = src;
    for (let i = 0; i < n; i++) {
      d.tSrc.value = input.texture; d.uTexel.value.set(1 / input.width, 1 / input.height); d.uKaris.value = i === 0 ? 1 : 0;
      draw(M.bdown, T.down[i]);
      input = T.down[i];
    }
    let up = T.down[n - 1];
    for (let i = n - 2; i >= 0; i--) {
      u.tSrc.value = up.texture; u.tBase.value = T.down[i].texture; u.uTexel.value.set(1 / up.width, 1 / up.height);
      draw(M.bup, T.up[i]);
      up = T.up[i];
    }
    return up;
  }

  function present(src, bl) {
    const f = M.final.uniforms;
    f.tColor.value = src.texture; f.tBloom.value = bl.texture;
    setLocal(f, T.down[T.down.length - 1].texture);
    f.uTexel.value.set(1 / W, 1 / H);
    f.toneMappingExposure.value = renderer.toneMappingExposure;
    f.tDepth.value = T.world.depthTexture;
    f.uVmNF.value.set(vmCamera.near, vmCamera.far);
    f.uDof.value.x = api.dof ? api.ads * U.dof.strength : 0;
    draw(M.final, null);
    if (api.debug >= 0) { M.debug.uniforms.tSS.value = T.ss.texture; M.debug.uniforms.uCh.value = api.debug; draw(M.debug, null); }
  }

  const api = {
    csm, feat, labels: LABELS, uniforms: UX_UNIFORMS, giUniforms: GI_UNIFORMS, materials: M,
    taa: true, // the `taa` setting: off draws unjittered with no history
    dof: false, ads: 0, // depth of field while aiming (setting 'dof'; aim fraction from the weapons, render_gi.js)
    sunFrac: 1, // sun intensity relative to the map's clear-sky sun (render_gi.js); shafts fade out under cloud
    debug: -1, // screenshots / tuning: 0 shows the AO buffer, 1 the contact shadows, 2 the linear depth
    get on() { return on; },
    displayMaterial: M.final, // display-space overlays share the final pass on every tier
    worldTarget() { if (!on) return null; if (!T) alloc(); return T.world; },
    enable(v) {
      if (v === on) return;
      on = v;
      GI_FLAGS.ultra = v;
      csm.enable(v);
      refreshHooked(scene, vmScene);
      if (!v) free();
      reset = true;
      api.restoreFeatures();
      UX_UNIFORMS.uxOn.value = 0;
      GI_UNIFORMS.giW.value.w = v ? U.ssr.specOcc : RENDER.gi.specOcc;
    },
    setSize(w, h) {
      W = Math.max(4, Math.round(w)); H = Math.max(4, Math.round(h));
      if (T) alloc();
    },
    setFeature(k, v) {
      if (!(k in feat)) return;
      feat[k] = v;
      const F = UX_UNIFORMS.uxFeat.value;
      F.set(feat.ao ? U.ao.strength : 0, feat.contact ? U.contact.strength : 0, feat.ssr ? 1 : 0, feat.pcss ? 1 : 0);
    },
    resetHistory() { reset = true; },
    // Frame-time step-down (called every frame with the page time in s): switches off the next feature of
    // RENDER.ultra.govern.order when the mean frame time stays over budget; onStep(feature | 'tier') reports it.
    onStep: null,
    inMatch: false, // set every frame by render_gi.js; menus and loading never cost a feature
    govern(time) {
      if (!api.inMatch) { lastT = -1; gov.reset(); return; }
      const ms = lastT < 0 ? 0 : (time - lastT) * 1000;
      lastT = time;
      const k = gov.feed(ms);
      if (!k) return;
      if (k !== 'tier') api.setFeature(k, false);
      if (api.onStep) api.onStep(k);
    },
    // Back to every feature (a new tier choice).
    restoreFeatures() { gov.restore(); for (const k of FEATURES) api.setFeature(k, true); },
    resetGovernor() { lastT = -1; gov.reset(); },
    render() {
      if (!on) return;
      if (!T) alloc();
      camera.updateMatrixWorld();
      vmCamera.updateMatrixWorld();
      viewProj(camera, vp);
      camera.getWorldDirection(dir);
      if (!api.taa || isCut(seen ? lastPos : null, seen ? lastDir : null, camera.position, dir)) reset = true; // respawn, spectate switch
      lastPos.copy(camera.position); lastDir.copy(dir); seen = true;
      const j = api.taa ? halton(frame % U.taa.samples) : [0, 0];
      savedP.copy(camera.projectionMatrix); savedVmP.copy(vmCamera.projectionMatrix);
      jitterProjection(camera, j[0], j[1], W, H);
      jitterProjection(vmCamera, j[0], j[1], W, H);
      invVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
      csm.update(camera);
      const X = UX_UNIFORMS;
      X.uxPrevVP.value.copy(prevVP);
      X.uxFrame.value = frame % 64;
      X.uxCsm.value.z = csm.penumbra();
      X.uxOn.value = 1;
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      try {
        renderer.setRenderTarget(T.world);
        renderer.clear();
        renderer.render(scene, camera);
        X.uxOn.value = 0;
        screenSpace();
        shafts();
        viewModel();
        const res = taa();
        drawOverlays(res);
        present(res, bloom(res));
      } finally {
        renderer.autoClear = auto;
        for (const o of overlays) o.visible = true;
        overlays.length = 0;
        camera.projectionMatrix.copy(savedP); camera.projectionMatrixInverse.copy(savedP).invert();
        vmCamera.projectionMatrix.copy(savedVmP); vmCamera.projectionMatrixInverse.copy(savedVmP).invert();
        X.uxOn.value = 0;
      }
      prevVP.copy(vp);
      cur = 1 - cur;
      reset = false;
      frame++;
    },
    dispose() { api.enable(false); for (const m of Object.values(M)) m.dispose(); quad.dispose(); },
  };
  api.setFeature('ao', true);
  return api;
}
