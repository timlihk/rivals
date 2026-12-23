// GLSL of the composer chain's temporal anti-aliasing (src/taa_pass.js). One resolve per frame, after the world,
// its AO and the air, before the first-person weapon (which is drawn afterwards, unjittered, and never enters
// the history):
//   reprojection  camera motion from the depth of the nearest of the 3x3 (edges follow the foreground)
//   history       5-tap Catmull-Rom (bilinear in the cheap variant): sharp when the camera turns
//   clamp         variance clip in YCoCg, tighter with motion
//   rejection     a history sample whose depth lies outside the current 3x3 depth range is dropped (a soldier
//                 that moved, a disocclusion): skinned soldiers carry no motion vectors, they leave no trail
//   cut-outs      leaf pixels (scene alpha TAA.cutoutTag, src/taa_materials.js) keep a capped history
//   figures       soldier pixels (scene alpha TAA.figureTag) keep less history in a tighter box
//   reactive      additive effects (tracers, sparks, flashes) raise the scene alpha above 1: they keep little
//                 history, so they are neither dimmed nor smeared
//   blend         luminance-weighted (no flicker on specular highlights)
// The history target holds the resolved colour and the pixel's linear depth in alpha.
// Rects (src/world_rect.js): below the desktop world scale 1 the frame, its depth and the history live
// in the lower-left corner of their full-size targets. uv here is relative to the rect (0..1); cuv() maps a current
// frame / depth read into its texture (uCurK, clamped to uCurMax), the history reads use the rect the previous
// frame was written in (uHistRes px inside a uHistTex texture, clamped to uHistMax), so a level step keeps the
// history (resampled) instead of resetting it. At scale 1 every mapping is the identity.
import { TAA } from './config_camera.js';


const f = (v) => v.toFixed(4); // a GLSL float literal

export const TAA_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export const taaResolveFS = (cheap) => [
  cheap ? '#define CHEAP 1' : '',
  'uniform sampler2D tCur, tHist; uniform highp sampler2D tDepth; uniform mat4 uInvVP, uPrevVP;',
  'uniform vec2 uRes, uNF; uniform vec4 uT, uM; uniform float uReset;',
  'uniform vec2 uCurK, uCurMax, uHistRes, uHistTex, uHistMax;',
  'varying vec2 vUv;',
  'vec2 cuv(vec2 uv) { return min(uv * uCurK, uCurMax); }',
  'vec2 huvT(vec2 uv) { return min(uv * uHistRes / uHistTex, uHistMax); }',
  'float linZ(float d) { return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }',
  'vec3 toY(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }',
  'vec3 fromY(vec3 y) { return vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); }',
  'vec3 hist(vec2 uv) {',
  '#ifdef CHEAP',
  '  return max(texture2D(tHist, huvT(uv)).rgb, 0.0);',
  '#else',
  '  vec2 sp = uv * uHistRes; vec2 tp = floor(sp - 0.5) + 0.5; vec2 fr = sp - tp;',
  '  vec2 w0 = fr * (-0.5 + fr * (1.0 - 0.5 * fr)), w1 = 1.0 + fr * fr * (-2.5 + 1.5 * fr);',
  '  vec2 w2 = fr * (0.5 + fr * (2.0 - 1.5 * fr)), w3 = fr * fr * (-0.5 + 0.5 * fr);',
  '  vec2 w12 = w1 + w2; vec2 tc12 = (tp + w2 / w12) / uHistRes;',
  '  vec2 tc0 = (tp - 1.0) / uHistRes, tc3 = (tp + 2.0) / uHistRes;',
  '  vec3 r = texture2D(tHist, huvT(vec2(tc12.x, tc0.y))).rgb * (w12.x * w0.y)',
  '    + texture2D(tHist, huvT(vec2(tc0.x, tc12.y))).rgb * (w0.x * w12.y)',
  '    + texture2D(tHist, huvT(tc12)).rgb * (w12.x * w12.y)',
  '    + texture2D(tHist, huvT(vec2(tc3.x, tc12.y))).rgb * (w3.x * w12.y)',
  '    + texture2D(tHist, huvT(vec2(tc12.x, tc3.y))).rgb * (w12.x * w3.y);',
  '  float ws = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;',
  '  return max(r / ws, 0.0);',
  '#endif',
  '}',
  'void main() {',
  '  vec2 px = 1.0 / uRes;',
  '  vec4 c4 = texture2D(tCur, cuv(vUv)); vec3 cur = max(c4.rgb, 0.0);',
  '  float dc = texture2D(tDepth, cuv(vUv)).r;',
  '  vec3 m1 = vec3(0.0), m2 = vec3(0.0); float dmin = dc; vec2 duv = vUv; float zlo = 1e9, zhi = 0.0, n = 0.0, fig = 0.0, cut = 0.0;',
  '#ifdef CHEAP',
  '  for (int i = 0; i < 5; i++) {',
  '    vec2 o = (i == 0 ? vec2(0.0) : i == 1 ? vec2(1.0, 0.0) : i == 2 ? vec2(-1.0, 0.0) : i == 3 ? vec2(0.0, 1.0) : vec2(0.0, -1.0)) * px;',
  '#else',
  '  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {',
  '    vec2 o = vec2(float(x), float(y)) * px;',
  '#endif',
  '    vec4 t4 = texture2D(tCur, cuv(vUv + o)); vec3 s = toY(max(t4.rgb, 0.0)); m1 += s; m2 += s * s; n += 1.0;',
  `    fig = max(fig, step(t4.a, ${f(TAA.figureTag / 6)})); cut = max(cut, step(abs(t4.a - ${f(TAA.cutoutTag)}), 0.1));`,
  '    float dd = texture2D(tDepth, cuv(vUv + o)).r; float z = linZ(dd);',
  '    zlo = min(zlo, z); zhi = max(zhi, z);',
  '    if (dd < dmin) { dmin = dd; duv = vUv + o; }',
  '  }',
  '  vec4 wp = uInvVP * vec4(duv * 2.0 - 1.0, dmin * 2.0 - 1.0, 1.0); wp /= wp.w;',
  '  vec4 pc = uPrevVP * wp;',
  '  vec2 huv = vUv + (pc.xy / pc.w * 0.5 + 0.5 - duv);',
  '  float hz = texture2D(tHist, huvT(huv)).a * linZ(dmin) / max(pc.w, 1e-4);',
  `  float keep = step(zlo * (1.0 - uM.y) - 0.04, hz) * step(hz, zhi * (1.0 + uM.y) + 0.04);`,
  '  float move = clamp(length((huv - vUv) * uRes) / uM.x, 0.0, 1.0);',
  '  vec3 mean = m1 / n, sd = sqrt(max(m2 / n - mean * mean, 0.0));',
  '  vec3 h = toY(hist(huv));',
  '  float gam = mix(uT.z, uT.w, move);',
  `  gam = mix(gam, min(gam, ${f(TAA.cutoutGamma)}), cut);`,
  `  vec3 ex = mix(gam, min(gam, ${f(TAA.figureGamma)}), fig) * sd + 1e-4, v = h - mean, a = abs(v / ex);`,
  '  float m = max(a.x, max(a.y, a.z));',
  '  if (m > 1.0) h = mean + v / m;',
  '  vec3 hc = fromY(h);',
  '  float fb = mix(uT.x, uT.y, move) * keep;',
  '  fb *= 1.0 - clamp((c4.a - 1.0) * uM.z, 0.0, 1.0) * (1.0 - uM.w);',
  `  fb = mix(fb, min(fb, ${f(TAA.cutoutFeedback)}), cut); // a cut-out: wind sway, no motion vectors`,
  `  fb = mix(fb, min(fb, ${f(TAA.figureFeedback)}), fig); // a soldier: skinned, no motion vectors`,
  '  if (uReset > 0.5 || huv.x < 0.0 || huv.y < 0.0 || huv.x > 1.0 || huv.y > 1.0) fb = 0.0;',
  '  float wc = (1.0 - fb) / (1.0 + dot(cur, vec3(0.2126, 0.7152, 0.0722)));',
  '  float wh = fb / (1.0 + dot(hc, vec3(0.2126, 0.7152, 0.0722)));',
  '  vec3 o = (cur * wc + hc * wh) / max(wc + wh, 1e-5);',
  '  if (any(isnan(o)) || any(isinf(o))) o = cur;',
  '  gl_FragColor = vec4(o, linZ(dc));',
  '}',
].join('\n');

// Back into the scene target for the passes that follow: the resolved colour only. The blend state keeps the
// target's alpha (the distant-figure tag of src/soldier_aa.js travels on unchanged), and nothing reads the
// target it writes (no feedback loop without MSAA either).
export const TAA_COPY_FS = 'uniform sampler2D tTaa; uniform vec2 uK; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tTaa, vUv * uK).rgb, 1.0); }';

export const taaUniformValues = (cfg = TAA) => ({
  t: [cfg.feedback, cfg.feedbackMove, cfg.gamma, cfg.gammaMove],
  m: [cfg.moveFull, cfg.depthTol, cfg.reactive, cfg.reactiveFloor],
});
