// GLSL for the scope overlay (src/scope_overlay.js). One program per quality tier, generated from the same
// body with a QUALITY / STEPS define so the driver compiles only the maths that tier needs and the shaders
// can all be precompiled at boot.
//
// Input is a display-referred frame (the composer's tone-mapped output), so the pass is a lens/eye effect
// on top of the graded image, in the same space as the HUD. The pass is resolution independent: every
// quantity is in fractions of the viewport height (y units of the aspect-corrected uv), except the blur
// radius which is a uv radius.

const VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const LENS_UNIFORMS = `
uniform float uAspect, uRadius, uPupil, uDistort, uRim, uEdgeSoft, uPeripheryDark, uTubeDark, uAlpha;
uniform vec2 uShadow;`;

const LENS_COLOUR = `
vec3 lensColour(vec3 img, vec2 p, float r, float soft) {
  // tube vignette and the exit-pupil shadow: the overlap of the lens disc and the offset pupil disc
  float tube = 1.0 - uTubeDark * smoothstep(0.55, 1.0, r);
  float dPupil = length(p - uShadow * uRadius) - uRadius * uPupil;
  // outside the exit pupil the eye is only partly filled: the field dims hard (a crescent), but the lens
  // still forms an image, so it darkens to a floor instead of going flat black
  float shade = smoothstep(-soft * 0.5, soft * 1.8, dPupil);
  vec3 col = img * tube * (1.0 - 0.92 * shade);

  // the lens rim catches a little light, which is what makes the circle read as glass in a tube; a thin
  // blue fringe just inside it stands in for the coated edge
  float rim = smoothstep(0.985, 0.9985, r) * (1.0 - smoothstep(0.9985, 1.006, r));
  float fringe = smoothstep(0.94, 0.995, r) * (1.0 - smoothstep(0.995, 1.004, r));
  col += vec3(0.30, 0.40, 0.55) * rim * uRim;
  col += vec3(0.10, 0.16, 0.26) * fringe * uRim;

  return col;
}`;

const BODY = `
${LENS_UNIFORMS}
${LENS_COLOUR}
uniform sampler2D tScene;
uniform sampler2D tBlur;
uniform vec2 uRes;
uniform vec2 uParallax;
uniform float uCA;
uniform float uDirt;
uniform float uBlur;
uniform float uHasBlur;
uniform vec3 uTint;
uniform float uNoiseScale;
uniform float uNoiseThreshold;
uniform float uInputLinear;
varying vec2 vUv;

float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

// the pass works on a display-referred frame (sRGB-encoded, the game's post-chain output). A render-target
// input is linear (three.js always writes LinearSRGB into a render target), so it is encoded on the way in.
vec3 encSRGB(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, pow(c, vec3(0.4166667)) * 1.055 - 0.055, step(vec3(0.0031308), c));
}
vec3 frame(vec2 uv) {
  vec3 c = texture2D(tScene, uv).rgb;
  return uInputLinear > 0.5 ? encSRGB(c) : c;
}
vec3 frameBlur(vec2 uv) {
  vec3 c = texture2D(tBlur, uv).rgb;
  return uInputLinear > 0.5 ? encSRGB(c) : c;
}

void main() {
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * vec2(uAspect, 1.0);
  vec3 base = frame(uv);
  float r = length(p) / uRadius;
  float soft = uEdgeSoft * uRadius;                  // edge softness in y units, from a fraction of the radius
  float inLens = 1.0 - smoothstep(1.0 - uEdgeSoft, 1.0, r);

  // ---- the scope picture: parallax, barrel distortion, lateral chromatic fringe ----
  vec2 q = p - uParallax;
  float qr = length(q) / uRadius;
#if QUALITY >= 1
  vec2 qd = q * (1.0 + uDistort * qr * qr);
#else
  vec2 qd = q;
#endif
  vec2 suv = vec2(qd.x / uAspect, qd.y) + 0.5;
  vec3 img;
#if QUALITY >= 2
  float ca = uCA * qr * qr;
  vec2 dir = qr > 1e-4 ? normalize(q) : vec2(1.0, 0.0);
  img = vec3(
    frame(suv + vec2(dir.x * ca / uAspect, dir.y * ca)).r,
    frame(suv).g,
    frame(suv - vec2(dir.x * ca / uAspect, dir.y * ca)).b);
#else
  img = frame(suv);
#endif

#if QUALITY >= 1
  // coating and dust: round specks that sit on the glass (static in lens space, so they never swim), plus a
  // green-coating sheen toward the rim. Sparse on purpose: this must never read as noise.
  vec2 g = q * uNoiseScale;
  vec2 cellId = floor(g), cf = fract(g) - 0.5;
  float speck = smoothstep(uNoiseThreshold, 0.995, hash(cellId + 3.0)) * smoothstep(0.42, 0.06, length(cf));
  img = mix(img, img * 0.7 + 0.03, speck * uDirt * 0.7);
  img *= mix(vec3(1.0), uTint, smoothstep(0.5, 1.0, qr) * uDirt * 0.5);
#endif

  vec3 col = lensColour(img, p, r, soft);

  // ---- periphery: the naked-eye view around the tube, blurred and darkened ----
  vec3 periph;
#if STEPS >= 5
  if (uHasBlur > 0.5) periph = frameBlur(uv);
  else {
    vec2 t = vec2(uBlur / uAspect, uBlur);
    periph = 0.25 * (frame(uv + vec2(t.x, 0.0)) + frame(uv - vec2(t.x, 0.0))
                   + frame(uv + vec2(0.0, t.y)) + frame(uv - vec2(0.0, t.y)));
  }
#else
  periph = base;
#endif
  float fade = 1.0 - 0.3 * smoothstep(0.45, 1.45, length(p));
  periph *= (1.0 - uPeripheryDark) * fade;

  col = mix(periph, col, inLens);
  gl_FragColor = vec4(mix(base, col, uAlpha), 1.0);
}`;

/**
 * Fragment source for one tier.
 * @param {'low'|'medium'|'high'} tier
 * @returns {string} GLSL
 */
export function scopeFragment(tier) {
  if (tier !== 'low' && tier !== 'medium' && tier !== 'high') throw new RangeError('scope_overlay: unknown tier ' + tier);
  const q = tier === 'low' ? 0 : tier === 'medium' ? 1 : 2;
  const steps = tier === 'high' ? 5 : 1;
  return '#define QUALITY ' + q + '\n#define STEPS ' + steps + '\n' + BODY;
}

export { VERT as SCOPE_VERT };


// The scope picture, applied inside the tier's own display pass after it has produced its normal colour (so the
// image through the glass keeps the map's exposure, grade and tone curve, and no extra full-screen pass runs).
// All distances are in lens radii, including the exit-pupil offset from shadowOffset().
//
//   r < 1          the image: a gentle tube vignette, the moving exit-pupil shadow, a soft inner edge with a
//                  thin colour fringe (red, green and blue leave the glass at slightly different radii)
//   1 .. housing   the ocular housing: near black with a faint bevel, its outer edge out of focus
//   beyond         the rest of the view, dimmed; with uBlur > 0 (High, Ultra) also blurred. The blur calls the
//                  tier's own grade at offset coordinates, on those pixels only; with uBlur = 0 (tablet, Low)
//                  the surround is one multiply.
//
// Nothing here moves the image: the centre pixel is the display pass's own, so the aim point cannot shift.
export const SCOPE_GRADE = { housing: 1.17, housingSoft: 0.085, edge: 0.075, fringe: 0.04, bevel: 3.3, taps: 8 };

const SCOPE_GRADE_GLSL = `
uniform float uAspect, uRadius, uPupil, uAlpha, uBlur, uPeripheryDark, uTubeDark, uRim;
uniform vec2 uShadow;
float scopeIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float scopeEdge(float r) { return 1.0 - smoothstep(1.0 - ${SCOPE_GRADE.edge.toFixed(3)}, 1.0, r); }
void main() {
  sUv = vUv;
  gradeFrame();
  if (uAlpha <= 0.0) return;
  vec3 img = gl_FragColor.rgb;
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) / uRadius;
  float radius = length(p);
  vec3 col;
  if (radius < 1.0) {
    float pupil = smoothstep(uPupil - 0.075, uPupil + 0.025, length(p - uShadow));
    // A moving or exhausted eye can shift the pupil substantially. Keep its shadow on the rim.
    float edgeShadow = smoothstep(0.80, 0.99, radius) * pupil;
    float tube = 1.0 - uTubeDark * smoothstep(0.50, 1.0, radius);
    float f = ${SCOPE_GRADE.fringe.toFixed(3)} * uRim;
    vec3 edge = vec3(scopeEdge(radius + f), scopeEdge(radius), scopeEdge(radius - f));
    col = img * edge * tube * (1.0 - 0.34 * edgeShadow);
  } else {
    float housing = 1.0 - smoothstep(${SCOPE_GRADE.housing.toFixed(3)}, ${(SCOPE_GRADE.housing + SCOPE_GRADE.housingSoft).toFixed(3)}, radius);
    vec3 sur = img;
    if (uBlur > 0.0 && housing < 0.999) {
      float turn = scopeIgn(gl_FragCoord.xy) * 6.2831853;
      vec3 acc = vec3(0.0);
      for (int i = 0; i < ${SCOPE_GRADE.taps}; i++) {
        float a = turn + float(i) * 2.39996323, rr = sqrt((float(i) + 0.5) / ${SCOPE_GRADE.taps}.0) * uBlur;
        sUv = vUv + vec2(cos(a) / uAspect, sin(a)) * rr;
        gradeFrame();
        acc += gl_FragColor.rgb;
      }
      sUv = vUv;
      sur = acc / ${SCOPE_GRADE.taps}.0;
    }
    float l = dot(sur, vec3(0.2126, 0.7152, 0.0722));
    sur = mix(vec3(l), sur, 0.8) * (1.0 - uPeripheryDark);
    // the housing: a faint bevel just outside the glass, then black out to its defocused outer edge
    float bevel = smoothstep(1.0, 1.012, radius) * (1.0 - smoothstep(1.022, 1.05, radius));
    vec3 body = vec3(0.006) + vec3(0.030, 0.032, 0.036) * bevel * uRim * ${SCOPE_GRADE.bevel.toFixed(2)} * (0.6 + 0.4 * p.y / max(radius, 1e-4));
    col = mix(sur, body, housing);
  }
  gl_FragColor.rgb = mix(img, col, uAlpha);
}`;

/**
 * Wrap a display material's fragment shader with the scope picture. The shader's own main() becomes
 * gradeFrame(), reading its coordinates from sUv so the surround can ask for the graded frame elsewhere.
 * @param {{ fragmentShader: string, uniforms: object, needsUpdate?: boolean }} material
 * @param {object} uniforms uAspect, uRadius, uShadow, uPupil, uAlpha, uBlur, uPeripheryDark, uTubeDark, uRim
 */
export function installScopeGrade(material, uniforms) {
  Object.assign(material.uniforms, uniforms);
  material.fragmentShader = scopeGradeSource(material.fragmentShader);
  material.needsUpdate = true;
}

/** The wrapped fragment source (pure: the tests run it over both display shaders). */
export function scopeGradeSource(fragment) {
  const decl = /varying\s+vec2\s+vUv\s*;/;
  if (!decl.test(fragment) || !fragment.includes('void main()')) throw new Error('scope grade: unexpected display shader');
  const body = fragment.replace(/\bvUv\b/g, 'sUv').replace(/varying\s+vec2\s+sUv\s*;/, 'varying vec2 vUv; vec2 sUv;')
    .replace('void main()', 'void gradeFrame()');
  return body + SCOPE_GRADE_GLSL;
}
