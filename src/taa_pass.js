// Temporal anti-aliasing of the composer chain (src/post.js), shaders in src/taa_shader.js, tunables in
// src/config_camera.js (TAA, TAA_TIERS). Order of a frame:
//   begin()   before composer.render: the world camera's projection gets this frame's sub-pixel jitter
//   world, AO, air  draw jittered into the scene target (MSAA stays on where the tier has it)
//   render()  resolve against the history into history[cur] (colour + linear depth), copy the colour back into
//             the scene target (its alpha is kept by the blend state), restore the unjittered projection
//   weapon, bloom, camera response, final   unchanged; the first-person weapon is drawn unjittered on top and
//             never enters the history, the HUD is DOM and never touched
// History resets on: a camera cut (respawn, spectate switch: a jump or a sharp turn in one frame), a size change
// (a window resize, a tier change), the tier or setting switching it on, and an explicit resetHistory().
// The desktop world scale does not reset it: the history targets keep the chain size, the resolve runs
// in the world's rect (setWorldRect) and reads the previous frame's rect, resampled (src/taa_shader.js).
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { TAA } from './config_camera.js';
import { jitterAt, isCut } from './taa_math.js';
import { TAA_VERT, taaResolveFS, TAA_COPY_FS, taaUniformValues } from './taa_shader.js';
import { jitterProjection } from './render_math.js';
import { figureJitter } from './soldier_aa.js';

const histTarget = (w, h) => {
  const rt = new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
    type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
  rt.texture.name = 'post.taa.history';
  rt.texture.generateMipmaps = false;
  return rt;
};

function resolveMaterial(cheap) {
  const v = taaUniformValues();
  return new THREE.ShaderMaterial({
    name: cheap ? 'TAA.cheap' : 'TAA', vertexShader: TAA_VERT, fragmentShader: taaResolveFS(cheap),
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: {
      tCur: { value: null }, tHist: { value: null }, tDepth: { value: null },
      uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() },
      uRes: { value: new THREE.Vector2(1, 1) }, uNF: { value: new THREE.Vector2(0.1, 1000) },
      uT: { value: new THREE.Vector4(...v.t) }, uM: { value: new THREE.Vector4(...v.m) }, uReset: { value: 1 },
      uCurK: { value: new THREE.Vector2(1, 1) }, uCurMax: { value: new THREE.Vector2(1, 1) },
      uHistRes: { value: new THREE.Vector2(1, 1) }, uHistTex: { value: new THREE.Vector2(1, 1) }, uHistMax: { value: new THREE.Vector2(1, 1) },
    },
  });
}

// Colour from the resolve, alpha left as the scene target has it (blend: rgb = src, a = dst).
const copyMaterial = () => new THREE.ShaderMaterial({
  name: 'TAA.copy', vertexShader: TAA_VERT, fragmentShader: TAA_COPY_FS,
  uniforms: { tTaa: { value: null }, uK: { value: new THREE.Vector2(1, 1) } }, depthTest: false, depthWrite: false, toneMapped: false,
  blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
});

export class TemporalAAPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.needsSwap = false;
    this.enabled = false;
    this.cheap = false;
    this.mats = { full: resolveMaterial(false), cheap: resolveMaterial(true) };
    this.copy = copyMaterial();
    this.quad = new FullScreenQuad(null);
    this.hist = null;
    this.w = 1; this.h = 1;   // the rect the resolve runs in (the world's, px)
    this.fw = 1; this.fh = 1; // the history targets' size (the chain's)
    this.hw = 0; this.hh = 0; // the rect the history was last written in
    this.cur = 0; this.frame = 0; this.reset = true; this.jittered = false;
    this.saved = new THREE.Matrix4();
    this.vp = new THREE.Matrix4(); this.prevVP = new THREE.Matrix4(); this.invVP = new THREE.Matrix4();
    this.lastPos = null; this.lastDir = null;
    this._dir = new THREE.Vector3();
    this.resets = 0; // count, for tests and the debug overlay
  }

  // On / off for the tier and the setting. Off frees the history.
  setOn(on, cheap = false) {
    if (cheap !== this.cheap) { this.cheap = cheap; this.reset = true; }
    if (on === this.enabled) return;
    this.enabled = on;
    this.reset = true;
    if (!on) this.free();
  }

  resetHistory() { this.reset = true; }

  free() {
    if (!this.hist) return;
    for (const rt of this.hist) rt.dispose();
    this.hist = null;
  }

  setSize(w, h) {
    const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
    if (W === this.fw && H === this.fh && this.hist) return;
    this.fw = W; this.fh = H;
    this.free();
    this.reset = true;
    this.setWorldRect(this.rect);
  }

  // The world's rect [w, h] (null = the whole chain): the resolve's size changes, the history targets do not.
  setWorldRect(wh) {
    this.rect = wh || null;
    this.w = wh ? Math.min(this.fw, wh[0]) : this.fw;
    this.h = wh ? Math.min(this.fh, wh[1]) : this.fh;
  }

  // Before the composer draws: jitter the world camera for this frame. Returns true when it did.
  begin() {
    if (!this.enabled) return false;
    const cam = this.camera;
    cam.updateMatrixWorld();
    cam.getWorldDirection(this._dir);
    if (isCut(this.lastPos, this.lastDir, cam.position, this._dir)) this.reset = true;
    this.lastPos = (this.lastPos || new THREE.Vector3()).copy(cam.position);
    this.lastDir = (this.lastDir || new THREE.Vector3()).copy(this._dir);
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.saved.copy(cam.projectionMatrix);
    const [jx, jy] = jitterAt(this.frame);
    jitterProjection(cam, jx, jy, this.w, this.h);
    figureJitter.value.set((jx * 2) / this.w, (jy * 2) / this.h);
    // reprojection uses the unjittered matrices on both sides: the history holds the converged (unjittered) image,
    // and a jittered inverse would shift it by this frame's jitter (a still camera would flicker)
    this.invVP.copy(this.vp).invert();
    this.jittered = true;
    return true;
  }

  // Undo the jitter (also called after the composer, in case a pass threw before render()).
  end() {
    if (!this.jittered) return;
    const cam = this.camera;
    cam.projectionMatrix.copy(this.saved);
    cam.projectionMatrixInverse.copy(this.saved).invert();
    figureJitter.value.set(0, 0);
    this.jittered = false;
  }

  render(renderer, writeBuffer, readBuffer) {
    if (!this.jittered) return;
    const depth = readBuffer.depthTexture;
    if (!depth) { this.end(); return; }
    if (!this.hist) { this.hist = [histTarget(this.fw, this.fh), histTarget(this.fw, this.fh)]; this.hw = 0; }
    const out = this.hist[this.cur], prev = this.hist[1 - this.cur];
    const m = this.cheap ? this.mats.cheap : this.mats.full, u = m.uniforms, cam = this.camera;
    u.tCur.value = readBuffer.texture; u.tHist.value = prev.texture; u.tDepth.value = depth;
    u.uInvVP.value.copy(this.invVP); u.uPrevVP.value.copy(this.prevVP);
    u.uRes.value.set(this.w, this.h); u.uNF.value.set(cam.near, cam.far);
    // the current frame in the scene target's corner, the history in the rect it was written in last frame
    const cw = readBuffer.width, ch = readBuffer.height, hw = this.hw || this.w, hh = this.hh || this.h;
    u.uCurK.value.set(this.w / cw, this.h / ch); u.uCurMax.value.set((this.w - 0.5) / cw, (this.h - 0.5) / ch);
    u.uHistRes.value.set(hw, hh); u.uHistTex.value.set(this.fw, this.fh); u.uHistMax.value.set((hw - 0.5) / this.fw, (hh - 0.5) / this.fh);
    out.viewport.set(0, 0, this.w, this.h);
    this.copy.uniforms.uK.value.set(this.w / this.fw, this.h / this.fh);
    u.uReset.value = this.reset ? 1 : 0;
    if (this.reset) this.resets++;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    try {
      this.quad.material = m;
      renderer.setRenderTarget(out);
      this.quad.render(renderer);
      this.copy.uniforms.tTaa.value = out.texture;
      this.quad.material = this.copy;
      renderer.setRenderTarget(readBuffer);
      this.quad.render(renderer);
    } finally {
      renderer.autoClear = auto;
      this.end();
    }
    this.prevVP.copy(this.vp);
    this.hw = this.w; this.hh = this.h;
    this.cur = 1 - this.cur;
    this.reset = false;
    this.frame++;
  }

  dispose() {
    this.free();
    this.mats.full.dispose(); this.mats.cheap.dispose(); this.copy.dispose();
    this.quad.dispose();
  }
}
