// Scope overlay renderer for magnified optics: the full-screen pass that turns the frame into "looking
// through a scope". Draws the scope tube (a soft black vignette whose offset follows weapon sway: the eye
// box / "scope shadow"), the lens (barrel distortion, lateral chromatic fringe, coating and dust, rim
// highlight), the reticle/image parallax when the gun moves fast, and the blurred, darkened peripheral view
// around the tube. Then it draws the reticle on top (src/reticle_shader.js).
//
// One shader program per quality tier (src/scope_overlay_shaders.js); all of them precompilable. Nothing is
// allocated per frame: update() writes pre-allocated uniforms, render() issues two draws.
//
// Usage
//   const scope = new ScopeOverlay().init(renderer);
//   scope.setSize(width, height, renderer.getPixelRatio());
//   scope.setOptic('sniper');                       // OPTICS.sights id (src/aim_optics.js)
//   scope.update({ ads, sway, rateMrad, luma, fovDeg });
//   scope.render((target) => { renderer.setRenderTarget(target); renderer.render(scene, camera); });
//
// The input frame must be display-referred (tone-mapped, after the post chain): the pass is a lens effect
// on the graded image, in the same space as the HUD, so it must not run in linear HDR.
import * as THREE from 'three';
import { OPTICS, getSight, fovForMagnification } from './aim_optics.js';
import { pxPerMrad } from './reticle_math.js';
import { SCOPE_CFG, SCOPE_TIER_IDS, reticleUniforms, scopeState, scopeUniforms } from './scope_overlay_math.js';
import { SCOPE_VERT, scopeFragment } from './scope_overlay_shaders.js';
import { ReticleLayer } from './reticle_shader.js';
import { RETICLE_IDS, reticleSpec } from './reticle_spec.js';

// which reticle spec an OPTICS.sights entry shows; sights not listed here (iron) have no overlay reticle
const RETICLE_CLIP = 0.985; // of the lens radius: inside the soft edge of the glass
const SIGHT_RETICLE = { dot: 'dot', holo: 'holo', bdc: 'bdc', mildot: 'mildot', mildot_hash: 'mildot_hash' };

/**
 * @typedef {object} ScopeFrame
 * @property {number} [ads] ADS progress 0..1 (drives the fade and the clip-over of the gun)
 * @property {{xMrad: number, yMrad: number}} [sway] aim_optics.swayStep offsets (drives the scope shadow)
 * @property {number} [rateMrad] aim angular velocity, mrad/s (drives reticle/image parallax)
 * @property {number} [luma] scene luminance 0..1 (dot brightness, etch lift, coating glare)
 * @property {number} [fovDeg] current vertical fov, for reticle scale (FFP: the reticle is in mrad)
 * @property {number} [eyeBox] 0..1 eye-box strength; default from OPTICS.sights[].scopeShadow
 * @property {number} [lensRadius] lens radius as a fraction of the viewport height
 * @property {number} [peripheryDark] override of the tier's periphery darkening
 * @property {boolean} [hasBlur] a caller-provided blurred texture is bound (see setBlurTexture)
 * @property {number} [illumGain] extra multiplier on the illuminated reticle
 */

export class ScopeOverlay {
  /** @param {typeof SCOPE_CFG} [cfg] */
  constructor(cfg = SCOPE_CFG) {
    this.cfg = cfg;
    this.renderer = null;
    this.ready = false;
    this.tier = 'high';
    this.opticId = null;
    this.sight = null;
    this.eyeBox = 1;
    this.lensRadius = cfg.radius;
    this.peripheryDark = null;
    this.width = 1; this.height = 1; this.dpr = 1;
    this.deviceWidth = 1; this.deviceHeight = 1;
    this.rt = null;
    this.blurTexture = null;
    this.inputSpace = 'srgb';
    this.reticle = null;
    this.reticleSpec = null;
    this.reticleScale = 1;
    this.variant = 'illuminated';
    // everything the frame needs is written into these pre-allocated objects: update() allocates nothing
    this.state = scopeState({});
    this._scratch = { ads: {}, shadow: {}, parallax: {}, etch: {} };
    this._uniforms = { shadow: [0, 0], parallax: [0, 0], tint: [0, 0, 0] };
    this._reticleUniforms = { illumGain: 1, etchLift: 0, etchDarken: 1, alpha: 1 };
    this._input = {};
    this._reticleFrame = {};
    this.enabled = true;
  }

  /**
   * Create the programs, the full-screen quad and the reticle layer. Idempotent.
   * @param {THREE.WebGLRenderer} renderer
   * @returns {this}
   */
  init(renderer) {
    if (!renderer || !renderer.isWebGLRenderer) throw new TypeError('ScopeOverlay.init needs a THREE.WebGLRenderer');
    if (this.ready) return this;
    this.renderer = renderer;
    this.u = {
      tScene: { value: null },
      tBlur: { value: null },
      uRes: { value: new THREE.Vector2(1, 1) },
      uAspect: { value: 1 },
      uRadius: { value: this.cfg.radius },
      uShadow: { value: new THREE.Vector2() },
      uPupil: { value: 1 },
      uParallax: { value: new THREE.Vector2() },
      uDistort: { value: 0 },
      uCA: { value: 0 },
      uDirt: { value: 0 },
      uBlur: { value: 0 },
      uRim: { value: 0 },
      uEdgeSoft: { value: this.cfg.edgeSoft },
      uPeripheryDark: { value: 0.85 },
      uTubeDark: { value: this.cfg.tubeDark },
      uAlpha: { value: 0 },
      uHasBlur: { value: 0 },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uNoiseScale: { value: 1 },
      uNoiseThreshold: { value: 0.75 },
      uInputLinear: { value: 0 },
    };
    // one program per tier; the uniforms object is shared so update() writes once
    this.materials = {};
    for (const id of SCOPE_TIER_IDS) {
      this.materials[id] = new THREE.ShaderMaterial({
        uniforms: this.u,
        vertexShader: SCOPE_VERT,
        fragmentShader: scopeFragment(id),
        depthTest: false,
        depthWrite: false,
        transparent: false,
        toneMapped: false,
      });
      this.materials[id].name = 'scope-' + id;
    }
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.materials[this.tier]);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.reticle = new ReticleLayer(renderer);
    this.ready = true;
    return this;
  }

  /**
   * Bind the optic from the aim_optics table. Also picks its reticle and eye-box strength, and how the lens
   * is presented (`overlay: true` optics are drawn as a tube; the others as a full-height window).
   * @param {string} id OPTICS.sights id: iron, reddot, holo, acog, dmr, sniper, ...
   * @param {{ reticle?: string, variant?: 'illuminated'|'etched' }} [opts] `reticle` overrides the table
   * @returns {this}
   */
  setOptic(id, opts = {}) {
    const sight = getSight(id);
    this.opticId = id;
    this.sight = sight;
    this.eyeBox = Math.min(1, Math.max(0, sight.scopeShadow));
    // a sight with an overlay is a sealed tube; the others are a window you look through at 1x
    this.lensRadius = sight.overlay ? this.cfg.radius : Math.max(0.9, this.cfg.radius);
    this.peripheryDark = sight.overlay ? null : 0.3;
    const rid = opts.reticle || SIGHT_RETICLE[sight.reticle] || null;
    if (rid) this.setReticle(rid, opts);
    else if (sight.reticle === 'post') this.setReticle(null);
    return this;
  }

  /**
   * Bind a reticle spec by id (RETICLE_IDS) or by spec object. `null` clears it.
   * @param {string|object|null} id
   * @param {{ variant?: string }} [opts]
   * @returns {this}
   */
  setReticle(id, opts = {}) {
    if (!this.reticle) throw new Error('ScopeOverlay.setReticle before init');
    if (id === null) {
      this.reticleSpec = null;
      this.reticle.disposeGeometry();
      return this;
    }
    const spec = typeof id === 'string' ? reticleSpec(id) : id;
    if (typeof id === 'string' && RETICLE_IDS.indexOf(id) < 0) throw new RangeError('ScopeOverlay: unknown reticle ' + id);
    this.reticleSpec = spec;
    this.variant = opts.variant === 'etched' ? 'etched' : 'illuminated';
    this.reticle.setSpec(spec, this.variant);
    return this;
  }

  /**
   * Apparent size of the reticle, as a multiplier on its angular subtension (default 1: the reticle data in
   * src/aim_reticles.js is drawn exactly, which keeps mil ranging honest).
   *
   * This exists because the game's 1x field of view (80 deg) is much wider than a human's, so at 4x the view
   * is ~3x wider than a real 4x optic's: a mrad-true reticle then looks ~3x smaller than a real one. A
   * designer who wants the real optic's look sets 2-2.5 here; a designer who wants the reticle to measure
   * mils exactly keeps 1 and reads ranges with reticleScale folded in (divide measured mils by the scale).
   * Either way the reticle stays first focal plane: it keeps its mrad size and grows with magnification.
   * @param {number} scale > 0
   */
  setReticleScale(scale) {
    if (!Number.isFinite(scale) || !(scale > 0)) throw new RangeError('ScopeOverlay: reticleScale must be > 0');
    this.reticleScale = Math.min(8, Math.max(0.1, scale));
    return this;
  }

  /**
   * Illuminated or black-etched variant of the current reticle.
   * @param {'illuminated'|'etched'} variant
   */
  setVariant(variant) {
    if (!this.reticle) return;
    this.variant = variant === 'etched' ? 'etched' : 'illuminated';
    this.reticle.setVariant(this.variant);
  }

  /** @param {'low'|'medium'|'high'} tier */
  setTier(tier) {
    if (SCOPE_TIER_IDS.indexOf(tier) < 0) throw new RangeError('ScopeOverlay: unknown tier ' + tier);
    this.tier = tier;
    if (this.quad) this.quad.material = this.materials[tier];
  }

  /**
   * The colour space of the texture handed to render(): 'srgb' (default) for a display-referred frame such as
   * the post chain's output, 'linear' for a render-target texture (three.js always writes linear values into
   * a render target, so a texture straight out of one has to be encoded by this pass).
   * @param {'srgb'|'linear'} space
   */
  setInputSpace(space) {
    if (space !== 'srgb' && space !== 'linear') throw new RangeError('ScopeOverlay: unknown input space ' + space);
    this.inputSpace = space;
  }

  /**
   * A caller-provided blurred frame for the periphery (a half- or quarter-resolution downsample of the
   * scene). Without one the pass blurs the periphery itself with 4 taps (high tier) or skips it.
   * @param {THREE.Texture|null} tex
   */
  setBlurTexture(tex) {
    this.blurTexture = tex || null;
  }

  /**
   * Viewport size. Call on resize and DPR change; nothing is allocated per frame afterwards.
   * @param {number} widthCss CSS px
   * @param {number} heightCss CSS px
   * @param {number} [dpr] device pixel ratio
   */
  setSize(widthCss, heightCss, dpr = 1) {
    this.width = Math.max(1, widthCss);
    this.height = Math.max(1, heightCss);
    this.dpr = dpr > 0 ? dpr : 1;
    this.deviceWidth = Math.max(1, Math.round(this.width * this.dpr));
    this.deviceHeight = Math.max(1, Math.round(this.height * this.dpr));
    if (!this.ready) return;
    this.u.uRes.value.set(this.deviceWidth, this.deviceHeight);
    this.u.uAspect.value = this.deviceWidth / this.deviceHeight;
    this.reticle.setSize(this.deviceWidth, this.deviceHeight, this.dpr);
    if (this.rt) this.rt.setSize(this.deviceWidth, this.deviceHeight);
  }

  /**
   * Per-frame state. Heals and bounds every input (see scopeState), then writes the uniforms. No allocation.
   * @param {ScopeFrame} frame
   */
  update(frame) {
    if (!this.ready) return;
    const f = frame || {};
    const input = this._input;
    input.ads = f.ads; input.sway = f.sway; input.rateMrad = f.rateMrad; input.luma = f.luma;
    input.blur = f.blur; input.hasBlur = !!(this.blurTexture || f.hasBlur);
    input.illumGain = f.illumGain; input.tier = this.tier;
    input.eyeBox = f.eyeBox ?? this.eyeBox; input.lensRadius = f.lensRadius ?? this.lensRadius;
    input.peripheryDark = f.peripheryDark ?? this.peripheryDark;
    const state = scopeState(input, this.state, this._scratch);
    const v = scopeUniforms(state, this.tier, this._uniforms), u = this.u;
    u.uShadow.value.set(v.shadow[0], v.shadow[1]);
    u.uPupil.value = v.pupil;
    u.uParallax.value.set(v.parallax[0], v.parallax[1]);
    u.uDistort.value = v.distort;
    u.uCA.value = v.ca;
    u.uDirt.value = v.dirt;
    u.uBlur.value = v.blur;
    u.uRim.value = v.rim;
    u.uEdgeSoft.value = v.edgeSoft;
    u.uPeripheryDark.value = v.peripheryDark;
    u.uTubeDark.value = v.tubeDark;
    u.uRadius.value = v.radius;
    u.uAlpha.value = v.alpha;
    u.uTint.value.set(v.tint[0], v.tint[1], v.tint[2]);
    u.uNoiseScale.value = v.noiseScale;
    u.uNoiseThreshold.value = v.noiseThreshold;
    // reticle: FFP projection of the same mrad geometry at the current field of view
    const r = reticleUniforms(state, this._reticleFrame);
    const fov = this.reticleSpec?.plane === 'sfp' && f.focusMag
      ? fovForMagnification(f.focusMag) : f.fovDeg || OPTICS.baseFovDeg;
    r.pxPerMrad = pxPerMrad(fov, this.deviceHeight) * this.reticleScale;
    r.cx = this.deviceWidth / 2; r.cy = this.deviceHeight / 2;
    // a tube's stadia end at the glass: the posts run to the lens edge and are cut there
    r.lensPx = v.radius * this.deviceHeight;
    r.clipPx = this.sight && this.sight.overlay ? r.lensPx * RETICLE_CLIP : 0;
    this.reticle.update(r);
  }

  /**
   * Composite the overlay over an input frame and draw the reticle.
   * @param {THREE.Texture|((target: THREE.WebGLRenderTarget) => void)} [input] the display-referred frame,
   *   or a callback that renders the scene into the target the overlay gives it; omit to reuse the last one
   * @param {THREE.WebGLRenderTarget|null} [target] output target (null: the canvas)
   */
  render(input, target) {
    if (!this.ready || !this.enabled) return;
    const r = this.renderer;
    const prevAuto = r.autoClear, prevTarget = r.getRenderTarget();
    let tex = null;
    let linear = this.inputSpace === 'linear' ? 1 : 0;
    if (typeof input === 'function') {
      this.ensureTarget();
      input(this.rt, r);
      tex = this.rt.texture;
      linear = 1; // three.js always encodes a render target as LinearSRGB, so the pass has to do the sRGB step
    } else if (input && input.isTexture) tex = input;
    else tex = this.u.tScene.value;
    if (!tex) return;
    this.u.uInputLinear.value = linear;
    this.u.tScene.value = tex;
    this.u.tBlur.value = this.blurTexture || tex;
    this.u.uHasBlur.value = this.blurTexture ? 1 : 0;
    r.autoClear = false;
    r.setRenderTarget(target || null);
    r.render(this.scene, this.camera);
    this.reticle.render(target || null);
    r.setRenderTarget(prevTarget);
    r.autoClear = prevAuto;
  }

  /**
   * The uniforms the in-game scope picture reads (installScopeGrade): this overlay's own, so update() drives
   * the display pass too. `alpha` is the caller's: it is 0 whenever no tube is up.
   * @param {{ value: number }} alpha
   */
  gradeUniforms(alpha) {
    const u = this.u;
    return {
      uAspect: u.uAspect, uRadius: u.uRadius, uShadow: u.uShadow, uPupil: u.uPupil, uAlpha: alpha,
      uBlur: u.uBlur, uPeripheryDark: u.uPeripheryDark, uTubeDark: u.uTubeDark, uRim: u.uRim,
    };
  }

  /** Compile all tier programs now instead of on the first aimed frame. */
  precompile() {
    if (!this.ready) return this;
    const r = this.renderer, prev = this.quad.material;
    for (const id of SCOPE_TIER_IDS) {
      this.quad.material = this.materials[id];
      r.compile(this.scene, this.camera);
    }
    this.quad.material = prev;
    return this;
  }

  ensureTarget() {
    const w = this.deviceWidth, h = this.deviceHeight;
    if (!this.rt) {
      this.rt = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.UnsignedByteType, depthBuffer: true, stencilBuffer: false,
        colorSpace: THREE.LinearSRGBColorSpace,
      });
      this.rt.texture.minFilter = THREE.LinearFilter;
      this.rt.texture.magFilter = THREE.LinearFilter;
    } else if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    return this.rt;
  }

  dispose() {
    if (!this.ready) return;
    for (const id of SCOPE_TIER_IDS) this.materials[id].dispose();
    if (this.quad) this.quad.geometry.dispose();
    if (this.rt) this.rt.dispose();
    if (this.reticle) this.reticle.dispose();
    this.materials = null;
    this.rt = null;
    this.reticle = null;
    this.ready = false;
  }
}

export { SCOPE_CFG, SCOPE_TIERS, SCOPE_TIER_IDS, scopeTier, scopeState, scopeUniforms } from './scope_overlay_math.js';
