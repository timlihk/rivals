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


// Apply the black scope body after the tier has produced its normal display colour.
// All distances here are in lens radii, including the exit-pupil offset from shadowOffset().
export function installScopeGrade(material, uniforms) {
  Object.assign(material.uniforms, uniforms);
  const grade = material.fragmentShader.replace('void main()', 'void gradeFrame()');
  material.fragmentShader = grade + `
uniform float uAspect, uRadius, uPupil, uAlpha;
uniform vec2 uShadow;
void main() {
  gradeFrame();
  if (uAlpha <= 0.0) return;
  vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) / uRadius;
  float radius = length(p);
  float rim = 1.0 - smoothstep(0.97, 1.0, radius);
  float pupil = smoothstep(uPupil - 0.075, uPupil + 0.025, length(p - uShadow));
  // A moving or exhausted eye can shift the pupil substantially. Keep its shadow on the rim.
  float edgeShadow = smoothstep(0.88, 0.99, radius) * pupil;
  float transmission = rim * (1.0 - 0.32 * edgeShadow);
  gl_FragColor.rgb *= mix(1.0, transmission, uAlpha);
}`;
  material.needsUpdate = true;
}
