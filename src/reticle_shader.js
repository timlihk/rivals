// GPU reticle layer: draws a reticle spec (src/reticle_spec.js: capsules in mrad) as resolution-independent
// geometry, one draw call, no per-frame allocation.
//
// Stadia use analytic distance-to-segment coverage in device pixels. Each numeral uses a
// padded cell in the same draw, with its label anchor kept at the engraved position.
import * as THREE from 'three';
import { createDigitAtlas } from './reticle_digits.js';
import { RETICLE_MATH } from './reticle_math.js';

const ZERO2 = [0, 0];

const VERT = `
attribute vec2 aP0;      // segment start, mrad from the aiming point
attribute vec2 aP1;      // segment end, mrad (equal to aP0: a dot)
attribute float aW;      // stroke half-width or, for digit cells, the word's left anchor (mrad)
attribute float aIllum;  // 1 = illuminated, 0 = etched (light stroke, dark keyline), -1 = solid dark (posts)
attribute float aAlpha;
attribute float aMinPx;  // stroke floor for this element, CSS px half-width; for a digit cell: its least height, CSS px
attribute vec4 aLens;    // offsets of the two ends in lens radii (xy start, zw end): marks that keep their place
                         // in the glass at every magnification (outer posts, the range-mark columns)
attribute float aShow;   // CSS px per mrad at which the element is fully drawn (0: always); it fades out below
uniform float uLensPx;   // lens radius, device px
uniform vec2 uCentre;    // reticle centre, device px (y up)
uniform float uPxPerMrad;
uniform vec2 uRes;
uniform float uMinHalfPx;
uniform float uDpr;
varying vec2 vPix;       // fragment position, device px relative to the centre
varying vec3 vGlyph;
varying vec2 vA;
varying vec2 vB;
varying float vHw;
varying float vIllum;
varying float vAlpha;
void main() {
  vec2 p0 = aP0 * uPxPerMrad + aLens.xy * uLensPx;
  vec2 p1 = aP1 * uPxPerMrad + aLens.zw * uLensPx;
  float hw = max(aW * uPxPerMrad, max(uMinHalfPx, aMinPx * uDpr));
  float margin = 1.5 + 10.0 * max(aIllum, 0.0);              // AA ramp, plus the bloom halo of a lit element
  vec2 lo = min(p0, p1) - hw - margin;
  vec2 hi = max(p0, p1) + hw + margin;
  vec2 pos = mix(lo, hi, position.xy * 0.5 + 0.5);
  vGlyph = vec3(0.0);
  if (position.z > 0.0) {
    // Cell bounds describe the ink. Include the atlas padding around that ink.
    vec2 corner = position.xy * 0.5 + 0.5;
    vec2 inkSize = p1 - p0;
    // Scale a word about its top-left anchor as a unit, keeping the gap below its bar.
    float scale = clamp(inkSize.y, aMinPx * uDpr, max(17.0, aMinPx) * uDpr) / inkSize.y;
    vec2 anchor = vec2(aW * uPxPerMrad + aLens.x * uLensPx, p1.y);
    vec2 centre = anchor + ((p1 + p0) * 0.5 - anchor) * scale;
    pos = centre + (corner - 0.5) * inkSize * vec2(2.05, 1.62) * scale;
    vGlyph = vec3((position.z - 1.0 + corner.x) / 10.0, corner.y, 1.0);
  }
  float show = aShow > 0.0 ? smoothstep(0.75 * aShow, aShow, uPxPerMrad / uDpr) : 1.0;
  vPix = pos; vA = p0; vB = p1; vHw = hw; vIllum = aIllum; vAlpha = aAlpha * show;
  gl_Position = vec4((uCentre + pos) / uRes * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAG = `
uniform sampler2D uDigits;
uniform vec3 uIllumColor;
uniform float uIllumGain;
uniform float uEtchLift;
uniform float uEtchDarken;
uniform float uAlpha;
uniform float uGlow;
uniform float uDpr;
uniform float uClipPx;   // > 0: nothing is drawn beyond this distance from the centre (the edge of the glass)
varying vec2 vPix;
varying vec3 vGlyph;
varying vec2 vA;
varying vec2 vB;
varying float vHw;
varying float vIllum;
varying float vAlpha;
float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}
void main() {
  float clip = uClipPx > 0.0 ? 1.0 - smoothstep(uClipPx - 2.0 * uDpr, uClipPx, length(vPix)) : 1.0;
  if (vAlpha * clip <= 0.001) discard;
  if (vGlyph.z > 0.5) {
    vec4 ink = texture2D(uDigits, vGlyph.xy);
    float opacity = ink.a * vAlpha * uAlpha * clip;
    gl_FragColor = vec4(ink.rgb * opacity, opacity);
    return;
  }
  float d = segDist(vPix, vA, vB);
  float cov = clamp((vHw - d) + 0.5, 0.0, 1.0);   // |grad d| = 1 in pixel space: an exact 1 px ramp
  vec3 col = vec3(0.0);
  float a = 0.0;
  if (vIllum > 0.5 && all(equal(vA, vB))) {
    // A lit dot: a solid disc of the emitter's colour that replaces what is under it (so it stays a dot on a
    // white wall and on a black doorway), and a tight glow that is gone two pixels out. No dark ring, no ball.
    float g = exp(-max(d - vHw, 0.0) * 0.9 / uDpr);
    a = cov * vAlpha;
    vec3 emitter = min(uIllumColor * max(uIllumGain, 1.0), vec3(1.0));
    col = emitter * cov * vAlpha + uIllumColor * g * uGlow * (1.0 - cov) * vAlpha * 0.22;
  } else if (vIllum > 0.5) {
    // Segments of a holographic ring overlap. Only the mark itself absorbs light.
    float g = exp(-max(d - vHw, 0.0) * 0.45);
    a = cov * vAlpha;
    col = (uIllumColor * (cov + g * uGlow) + vec3(cov * cov * 0.25 * vAlpha)) * uIllumGain * vAlpha;
  } else if (vIllum < -0.5) {
    // a solid post: dark against any scene but a black one, where it does not matter
    col = vec3(0.012 * cov * vAlpha);
    a = cov * vAlpha * 0.97;
  } else {
    float keyline = clamp(vHw + 1.1 - d, 0.0, 1.0);
    col = vec3((0.54 + uEtchLift) * cov * vAlpha);
    a = keyline * uEtchDarken * vAlpha;
  }
  gl_FragColor = vec4(col, a) * uAlpha * clip;
}`;

/**
 * Draws one reticle spec into the current render target. Geometry is uploaded once per spec; per frame only
 * a handful of uniforms change.
 */
export { FRAG as RETICLE_FRAG };

export class ReticleLayer {
  /** @param {THREE.WebGLRenderer} renderer */
  constructor(renderer) {
    this.renderer = renderer;
    this.spec = null;
    this.geometry = null;
    this.count = 0;
    this.enabled = true;
    this.widthPx = 1; this.heightPx = 1; this.dpr = 1;
    this.u = {
      uDigits: { value: createDigitAtlas() },
      uCentre: { value: new THREE.Vector2(0.5, 0.5) },
      uPxPerMrad: { value: 1 },
      uRes: { value: new THREE.Vector2(1, 1) },
      uMinHalfPx: { value: RETICLE_MATH.minHalfPx },
      uDpr: { value: 1 },
      uIllumColor: { value: new THREE.Color(1, 0.08, 0.03) },
      uIllumGain: { value: 1 },
      uEtchLift: { value: 0.02 },
      uEtchDarken: { value: 0.92 },
      uAlpha: { value: 1 },
      uGlow: { value: 0.5 },
      uLensPx: { value: 1 },
      uClipPx: { value: 0 },
    };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      premultipliedAlpha: true,
    });
    this.mesh = new THREE.Mesh(undefined, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.scene = new THREE.Scene();
    this.scene.add(this.mesh);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  /**
   * Upload a reticle spec. Safe to call on every optic change: it rebuilds the (small) buffer once.
   * @param {{ primitives: Array<object>, illumColor?: number[] }} spec
   * @param {string} [variant] 'illuminated' (default) or 'etched'
   * @returns {this}
   */
  setSpec(spec, variant = 'illuminated') {
    if (!spec || !Array.isArray(spec.primitives)) throw new TypeError('reticle_shader: not a reticle spec');
    this.spec = spec;
    this.variant = variant === 'etched' ? 'etched' : 'illuminated';
    const n = spec.primitives.length, verts = n * 6;
    const pos = new Float32Array(verts * 3);
    const p0 = new Float32Array(verts * 2);
    const p1 = new Float32Array(verts * 2);
    const aw = new Float32Array(verts);
    const ail = new Float32Array(verts);
    const aal = new Float32Array(verts);
    const amin = new Float32Array(verts);
    const alens = new Float32Array(verts * 4);
    const ashow = new Float32Array(verts);
    const corners = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
    for (let i = 0; i < n; i++) {
      const p = spec.primitives[i];
      const illum = p.dark ? -1 : this.variant === 'etched' ? 0 : p.illum ? 1 : 0;
      const la = p.la || ZERO2, lb = p.lb || ZERO2;
      const alpha = p.alpha === undefined ? 1 : p.alpha;
      for (let v = 0; v < 6; v++) {
        const k = i * 6 + v, c = v * 2;
        pos[k * 3] = corners[c]; pos[k * 3 + 1] = corners[c + 1]; pos[k * 3 + 2] = p.digit === undefined ? 0 : p.digit + 1;
        p0[k * 2] = p.a[0]; p0[k * 2 + 1] = p.a[1];
        p1[k * 2] = p.b[0]; p1[k * 2 + 1] = p.b[1];
        aw[k] = p.labelX ?? p.w; ail[k] = illum; aal[k] = alpha; amin[k] = p.minPx || 0;
        alens[k * 4] = la[0]; alens[k * 4 + 1] = la[1]; alens[k * 4 + 2] = lb[0]; alens[k * 4 + 3] = lb[1];
        ashow[k] = p.show || 0;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aP0', new THREE.BufferAttribute(p0, 2));
    g.setAttribute('aP1', new THREE.BufferAttribute(p1, 2));
    g.setAttribute('aW', new THREE.BufferAttribute(aw, 1));
    g.setAttribute('aIllum', new THREE.BufferAttribute(ail, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(aal, 1));
    g.setAttribute('aMinPx', new THREE.BufferAttribute(amin, 1));
    g.setAttribute('aLens', new THREE.BufferAttribute(alens, 4));
    g.setAttribute('aShow', new THREE.BufferAttribute(ashow, 1));
    this.disposeGeometry();
    this.geometry = g;
    this.mesh.geometry = g;
    this.count = n;
    const c = spec.illumColor || [1, 0.08, 0.03];
    this.u.uIllumColor.value.setRGB(c[0], c[1], c[2]);
    this.u.uGlow.value = Number.isFinite(spec.glow) ? spec.glow : 0.5;
    return this;
  }

  /**
   * Switch between the illuminated and the black-etched variant of the current reticle. The geometry is
   * shared; only the lit flag of each element changes, so this rebuilds the (tiny) buffer once.
   * @param {'illuminated'|'etched'} variant
   */
  setVariant(variant) {
    if (variant === this.variant || !this.spec) return;
    this.setSpec(this.spec, variant);
  }

  /**
   * @param {number} widthPx drawing buffer width, device px
   * @param {number} heightPx drawing buffer height, device px
   * @param {number} dpr device pixel ratio (the stroke floor is a CSS pixel value)
   */
  setSize(widthPx, heightPx, dpr = 1) {
    this.widthPx = Math.max(1, widthPx);
    this.heightPx = Math.max(1, heightPx);
    this.dpr = dpr > 0 ? dpr : 1;
    this.u.uRes.value.set(this.widthPx, this.heightPx);
    this.u.uMinHalfPx.value = RETICLE_MATH.minHalfPx * this.dpr;
    this.u.uDpr.value = this.dpr;
  }

  /**
   * Per-frame uniforms. No allocation.
   * @param {{ pxPerMrad?: number, cx?: number, cy?: number, alpha?: number, illumGain?: number,
   *   etchLift?: number, etchDarken?: number, clipPx?: number, lensPx?: number }} state `lensPx`: the lens
   *   radius in device px (lens-anchored marks); `clipPx`: cut the reticle at this radius (0: no cut)
   */
  update(state) {
    const u = this.u, s = state || {};
    const cx = Number.isFinite(s.cx) ? s.cx : this.widthPx / 2;
    const cy = Number.isFinite(s.cy) ? s.cy : this.heightPx / 2;
    u.uCentre.value.set(cx, cy);
    u.uPxPerMrad.value = Number.isFinite(s.pxPerMrad) && s.pxPerMrad > 0 ? s.pxPerMrad : 1;
    u.uAlpha.value = Number.isFinite(s.alpha) ? Math.min(1, Math.max(0, s.alpha)) : 1;
    u.uIllumGain.value = Number.isFinite(s.illumGain) ? Math.min(9, Math.max(0, s.illumGain)) : 1;
    u.uEtchLift.value = Number.isFinite(s.etchLift) ? Math.min(1, Math.max(0, s.etchLift)) : 0.02;
    u.uEtchDarken.value = Number.isFinite(s.etchDarken) ? Math.min(1, Math.max(0, s.etchDarken)) : 0.92;
    u.uClipPx.value = Number.isFinite(s.clipPx) && s.clipPx > 0 ? s.clipPx : 0;
    u.uLensPx.value = Number.isFinite(s.lensPx) && s.lensPx > 0 ? s.lensPx : 1;
  }

  /**
   * Draw into `target` (null / undefined: the canvas). Expects the caller to have set up the target and to
   * have cleared it if it is a fresh buffer.
   * @param {THREE.WebGLRenderTarget|null} [target]
   */
  render(target) {
    if (!this.enabled || !this.geometry || !this.count || this.u.uAlpha.value <= 0.001) return;
    const r = this.renderer;
    const prevAuto = r.autoClear;
    r.autoClear = false;
    const prevTarget = r.getRenderTarget();
    r.setRenderTarget(target || null);
    r.render(this.scene, this.camera);
    r.setRenderTarget(prevTarget);
    r.autoClear = prevAuto;
  }

  disposeGeometry() {
    if (this.geometry) { this.geometry.dispose(); this.geometry = null; this.mesh.geometry = null; this.count = 0; }
  }

  dispose() {
    this.disposeGeometry();
    this.u.uDigits.value.dispose();
    this.material.dispose();
    this.spec = null;
  }
}
