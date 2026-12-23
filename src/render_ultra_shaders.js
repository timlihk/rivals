import { FILMIC_GLSL } from './tone_curve.js';
import { LOCAL_GLSL, MOMENT_GLSL } from './local_exposure.js';
import { TONE, TAA } from './config_camera.js';
import { HEAT_UV } from './barrel_heat.js';
// Full-screen shaders of the ultra frame (src/render_ultra.js). All read the world's HDR colour and its depth
// texture; view-space reconstruction uses the (jittered) projection the frame was drawn with.
import { RENDER } from './config_render.js';

const U = RENDER.ultra;
const f = (x) => Number(x).toFixed(4);

export const FS_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const COMMON = [
  'varying vec2 vUv;',
  'float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }',
].join('\n');

// Positions are rebuilt at depth-texel centres (a depth read at an off-centre uv would shift the point along
// the surface and show as banding on grazing floors).
const VIEWPOS = [
  'uniform highp sampler2D tDepth; uniform mat4 uProj, uInvProj; uniform vec2 uFull;',
  'vec3 viewPos(vec2 uv, float d) { vec4 p = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }',
  'vec2 snapUV(vec2 uv) { return (floor(uv * uFull) + 0.5) / uFull; }',
  'vec3 viewAt(vec2 uv) { uv = snapUV(uv); return viewPos(uv, texture2D(tDepth, uv).r); }',
  'vec2 toUV(vec3 v) { vec4 c = uProj * vec4(v, 1.0); return c.xy / c.w * 0.5 + 0.5; }',
].join('\n');

// Half resolution: GTAO-style horizon AO (normal from depth), screen-space contact shadow toward the sun and
// linear view depth -> r, g, b.
export const SS_FS = [
  COMMON, VIEWPOS,
  'uniform vec3 uSunV; uniform float uFrame; uniform vec4 uAO, uCS;',
  '#define PI 3.14159265',
  'void main() {',
  '  vec2 uv0 = snapUV(vUv);',
  '  float d = texture2D(tDepth, uv0).r;',
  '  if (d >= 1.0) { gl_FragColor = vec4(1.0, 1.0, 1e5, 1.0); return; }',
  '  vec3 P = viewPos(uv0, d);',
  '  float z = -P.z;',
  '  vec2 px = 1.0 / uFull;',
  '  vec3 r = viewAt(uv0 + vec2(px.x, 0.0)), l = viewAt(uv0 - vec2(px.x, 0.0));',
  '  vec3 t = viewAt(uv0 + vec2(0.0, px.y)), b = viewAt(uv0 - vec2(0.0, px.y));',
  '  vec3 dx = abs(r.z - P.z) < abs(P.z - l.z) ? r - P : P - l;',
  '  vec3 dy = abs(t.z - P.z) < abs(P.z - b.z) ? t - P : P - b;',
  '  vec3 N = normalize(cross(dx, dy));',
  '  vec3 V = normalize(-P);',
  '  float n0 = ign(gl_FragCoord.xy + uFrame * 5.588238);',
  '  float n1 = fract(n0 + uFrame * 0.618034 + 0.31);',
  '  float ao = 1.0;',
  '  if (uAO.w > 0.5 && z < uAO.z) {',
  '    vec2 rUV = min(vec2(uProj[0][0], uProj[1][1]) * uAO.x / z * 0.5, vec2(0.12));',
  '    float acc = 0.0;',
  '    for (int s = 0; s < ' + (U.ao.slices | 0) + '; s++) {',
  '      float phi = (float(s) + n0) / ' + f(U.ao.slices) + ' * PI;',
  '      vec2 dir = vec2(cos(phi), sin(phi));',
  '      vec3 dv = vec3(dir, 0.0);',
  '      vec3 axis = normalize(cross(dv, V));',
  '      vec3 od = cross(V, axis);',
  '      vec3 pn = N - axis * dot(N, axis);',
  '      float pl = length(pn) + 1e-4;',
  '      float cn = clamp(dot(pn, V) / pl, -1.0, 1.0);',
  '      float n = sign(dot(pn, od)) * acos(cn);',
  '      float h[2];',
  '      for (int side = 0; side < 2; side++) {',
  '        float sg = side == 0 ? -1.0 : 1.0;',
  '        float mc = -1.0;',
  '        for (int j = 0; j < ' + (U.ao.steps | 0) + '; j++) {',
  '          float tt = (float(j) + n1) / ' + f(U.ao.steps) + ';',
  '          vec3 S = viewAt(uv0 + sg * dir * rUV * (tt * tt + 0.02));',
  '          vec3 D = S - P; float len = length(D);',
  '          float fo = clamp(1.0 - len * len / (uAO.x * uAO.x), 0.0, 1.0);',
  '          mc = max(mc, mix(-1.0, dot(D / max(len, 1e-4), V), fo));',
  '        }',
  '        float hh = sg * acos(clamp(mc, -1.0, 1.0));',
  '        h[side] = n + clamp(hh - n, -PI * 0.5, PI * 0.5);',
  '      }',
  '      float sn = sin(n);',
  '      acc += pl * 0.25 * ((-cos(2.0 * h[0] - n) + cn + 2.0 * h[0] * sn) + (-cos(2.0 * h[1] - n) + cn + 2.0 * h[1] * sn));',
  '    }',
  '    ao = clamp(acc / ' + f(U.ao.slices) + ', 0.0, 1.0);',
  '    ao = mix(pow(ao, uAO.y), 1.0, smoothstep(uAO.z * 0.7, uAO.z, z));',
  '  }',
  '  float cs = 1.0;',
  '  if (uCS.w > 0.5 && z < uCS.z && dot(N, uSunV) > 0.0) {',
  '    float len = uCS.x * (1.0 + z * 0.03);',
  '    float stp = len / ' + f(U.contact.steps) + ';',
  '    vec3 rp = P + N * (0.01 + z * 0.002) + uSunV * stp * n1;',
  '    float occ = 0.0;',
  '    for (int i = 0; i < ' + (U.contact.steps | 0) + '; i++) {',
  '      rp += uSunV * stp;',
  '      vec2 su = toUV(rp);',
  '      if (su.x < 0.0 || su.y < 0.0 || su.x > 1.0 || su.y > 1.0) break;',
  '      float dz = viewAt(su).z - rp.z;',
  '      if (dz > 0.015 * (1.0 + z * 0.05) && dz < uCS.y) { occ = 1.0 - float(i) / ' + f(U.contact.steps) + ' * 0.5; break; }',
  '    }',
  '    cs = 1.0 - occ * (1.0 - smoothstep(uCS.z * 0.6, uCS.z, z));',
  '  }',
  '  gl_FragColor = vec4(ao, cs, z, 1.0);',
  '}',
].join('\n');

// Depth-aware 4x4 blur of AO and contact (b, the depth, passes through).
export const SS_BLUR_FS = [
  COMMON,
  'uniform sampler2D tSS; uniform vec2 uTexel;',
  'void main() {',
  '  vec4 c = texture2D(tSS, vUv);',
  '  vec2 acc = c.rg; float ws = 1.0;',
  '  for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {',
  '    if (x == 0 && y == 0) continue;',
  '    vec4 s = texture2D(tSS, vUv + (vec2(float(x), float(y)) - 0.5) * uTexel);',
  '    float w = max(0.0, 1.0 - abs(s.b - c.b) / max(c.b, 0.1) * 30.0);',
  '    acc += s.rg * w; ws += w;',
  '  }',
  '  gl_FragColor = vec4(acc / ws, c.b, 1.0);',
  '}',
].join('\n');

// 4-tap box downsample (colour for the reflections, bloom's first level uses BLOOM_DOWN).
export const DOWN_FS = [
  COMMON,
  'uniform sampler2D tSrc; uniform vec2 uTexel;',
  'void main() {',
  '  vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-0.5, -0.5)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.5, -0.5)).rgb',
  '    + texture2D(tSrc, vUv + uTexel * vec2(-0.5, 0.5)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.5, 0.5)).rgb;',
  '  gl_FragColor = vec4(max(c * 0.25, 0.0), 1.0);',
  '}',
].join('\n');

// Sun light shafts: in-scattering along the view ray through both shadow cascades (quarter resolution).
export const SHAFT_FS = [
  COMMON,
  'uniform highp sampler2D tDepth; uniform sampler2D tNear, tFar; uniform mat4 uNearM, uFarM, uInvVP;',
  'uniform vec3 uCam, uSun; uniform vec4 uP; uniform vec2 uFog; uniform float uFrame, uNearOn;',
  '#include <packing>',
  'float vis(vec3 p) {',
  '  vec4 c = uNearM * vec4(p, 1.0);',
  '  if (uNearOn > 0.5 && all(greaterThan(c.xyz, vec3(0.0))) && all(lessThan(c.xyz, vec3(1.0)))) return step(c.z, unpackRGBAToDepth(texture2D(tNear, c.xy)) + 0.001);',
  '  c = uFarM * vec4(p, 1.0);',
  '  if (all(greaterThan(c.xyz, vec3(0.0))) && all(lessThan(c.xyz, vec3(1.0)))) return step(c.z, unpackRGBAToDepth(texture2D(tFar, c.xy)) + 0.001);',
  '  return 1.0;',
  '}',
  'void main() {',
  '  float d = texture2D(tDepth, vUv).r;',
  '  vec4 w = uInvVP * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); w.xyz /= w.w;',
  '  vec3 ray = w.xyz - uCam; float L = length(ray); vec3 dir = ray / max(L, 1e-4);',
  '  L = min(L, uP.z);',
  '  float stp = L / ' + f(U.shafts.steps) + ';',
  '  float t = stp * ign(gl_FragCoord.xy + uFrame * 5.588238);',
  '  float acc = 0.0;',
  '  for (int i = 0; i < ' + (U.shafts.steps | 0) + '; i++) {',
  '    vec3 p = uCam + dir * t;',
  '    acc += exp(-uFog.y * clamp(p.y - uFog.x, -10.0, 80.0)) * vis(p) * stp;',
  '    t += stp;',
  '  }',
  '  float g = uP.y, ct = dot(dir, uSun);',
  '  float ph = (1.0 - g * g) / (12.566371 * pow(1.0 + g * g - 2.0 * g * ct, 1.5));',
  '  gl_FragColor = vec4(vec3(acc * ph * uP.x), 1.0);',
  '}',
].join('\n');

// Additive composite of the shafts into the world colour (sun colour x intensity).
export const SHAFT_ADD_FS = [
  COMMON,
  'uniform sampler2D tShaft; uniform vec3 uSunC;',
  'void main() { gl_FragColor = vec4(texture2D(tShaft, vUv).r * uSunC, 1.0); }',
].join('\n');

// Temporal AA: camera reprojection from depth (nearest depth of the 3x3 for edges), bicubic history,
// variance clipping in YCoCg, luminance-weighted blend. The view model (depth below uVm) has no motion
// vectors: it takes history at the same pixel with a tighter clip. History alpha holds linear depth: a
// history sample whose depth lies outside the current 3x3 depth range (a soldier that moved, a disocclusion,
// where the gun was) is dropped instead of blended, so moving soldiers leave no trail and do not turn
// see-through.
export const TAA_FS = [
  COMMON,
  'uniform sampler2D tCur, tHist; uniform highp sampler2D tDepth; uniform mat4 uInvVP, uPrevVP;',
  'uniform vec2 uRes, uNF; uniform vec4 uT; uniform float uVm, uReset;',
  'float linZ(float d) { return uNF.x * uNF.y / (uNF.y - d * (uNF.y - uNF.x)); }',
  'vec3 toY(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }',
  'vec3 fromY(vec3 y) { return vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); }',
  'vec3 hist(vec2 uv) {',
  // 5-tap Catmull-Rom (corners dropped)
  '  vec2 sp = uv * uRes; vec2 tp = floor(sp - 0.5) + 0.5; vec2 f = sp - tp;',
  '  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);',
  '  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);',
  '  vec2 w12 = w1 + w2; vec2 tc12 = (tp + w2 / w12) / uRes;',
  '  vec2 tc0 = (tp - 1.0) / uRes, tc3 = (tp + 2.0) / uRes;',
  '  vec3 r = texture2D(tHist, vec2(tc12.x, tc0.y)).rgb * (w12.x * w0.y)',
  '    + texture2D(tHist, vec2(tc0.x, tc12.y)).rgb * (w0.x * w12.y)',
  '    + texture2D(tHist, tc12).rgb * (w12.x * w12.y)',
  '    + texture2D(tHist, vec2(tc3.x, tc12.y)).rgb * (w3.x * w12.y)',
  '    + texture2D(tHist, vec2(tc12.x, tc3.y)).rgb * (w12.x * w3.y);',
  '  float ws = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;',
  '  return max(r / ws, 0.0);',
  '}',
  'void main() {',
  '  vec2 px = 1.0 / uRes;',
  '  vec3 cur = texture2D(tCur, vUv).rgb;',
  '  float dc = texture2D(tDepth, vUv).r;',
  '  vec3 m1 = vec3(0.0), m2 = vec3(0.0); float dmin = 1.0; vec2 duv = vUv; float zlo = 1e9, zhi = 0.0;',
  '  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {',
  '    vec2 o = vec2(float(x), float(y)) * px;',
  '    vec3 s = toY(texture2D(tCur, vUv + o).rgb); m1 += s; m2 += s * s;',
  '    float dd = texture2D(tDepth, vUv + o).r;',
  '    if (dd >= uVm) { float z = linZ(dd); zlo = min(zlo, z); zhi = max(zhi, z); if (dd < dmin) { dmin = dd; duv = vUv + o; } }',
  '  }',
  '  bool vm = dc < uVm;',
  '  vec2 huv = vUv; float keep = 1.0;',
  '  if (!vm) {',
  '    vec4 wp = uInvVP * vec4(duv * 2.0 - 1.0, dmin * 2.0 - 1.0, 1.0); wp /= wp.w;',
  '    vec4 pc = uPrevVP * wp;',
  '    huv = vUv + (pc.xy / pc.w * 0.5 + 0.5 - duv);',
  '    float hz = texture2D(tHist, huv).a * linZ(dmin) / max(pc.w, 1e-4);',
  '    keep = step(zlo * 0.96 - 0.04, hz) * step(hz, zhi * 1.04 + 0.04);',
  '  }',
  '  vec3 mean = m1 / 9.0, sd = sqrt(max(m2 / 9.0 - mean * mean, 0.0));',
  '  float gm = vm ? uT.w : uT.z;',
  '  vec3 h = toY(hist(huv));',
  '  vec3 ex = gm * sd + 1e-4, v = h - mean, a = abs(v / ex);',
  '  float m = max(a.x, max(a.y, a.z));',
  '  if (m > 1.0) h = mean + v / m;',
  '  vec3 hc = fromY(h);',
  '  float vel = length((huv - vUv) * uRes);',
  '  float fb = mix(uT.x, uT.y, clamp(vel / 8.0, 0.0, 1.0)) * keep;',
  // additive effects and rain raise the world alpha above 1 (src/taa_math.js reactiveBlend): little history there
  `  fb *= 1.0 - clamp((texture2D(tCur, vUv).a - 1.0) * ${TAA.reactive.toFixed(3)}, 0.0, 1.0) * ${(1 - TAA.reactiveFloor).toFixed(3)};`,
  '  if (uReset > 0.5 || huv.x < 0.0 || huv.y < 0.0 || huv.x > 1.0 || huv.y > 1.0) fb = 0.0;',
  '  float wc = (1.0 - fb) / (1.0 + dot(cur, vec3(0.2126, 0.7152, 0.0722)));',
  '  float wh = fb / (1.0 + dot(hc, vec3(0.2126, 0.7152, 0.0722)));',
  '  vec3 o = (cur * wc + hc * wh) / max(wc + wh, 1e-5);',
  '  if (any(isnan(o)) || any(isinf(o))) o = max(cur, 0.0);',
  '  gl_FragColor = vec4(o, vm ? 0.0 : linZ(dc));',
  '}',
].join('\n');

// Threshold-free bloom (13-tap downsample with a Karis average on the first level, 3x3 tent upsample).
export const BLOOM_DOWN_FS = [
  COMMON,
  'uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uKaris;',
  'vec3 k(vec3 c) { return uKaris > 0.5 ? c / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722))) : c; }',
  'vec3 s(vec2 o) { return texture2D(tSrc, vUv + o * uTexel).rgb; }',
  'void main() {',
  '  vec3 a = s(vec2(-2.0, 2.0)), b = s(vec2(0.0, 2.0)), c = s(vec2(2.0, 2.0));',
  '  vec3 d = s(vec2(-2.0, 0.0)), e = s(vec2(0.0)), ff = s(vec2(2.0, 0.0));',
  '  vec3 g = s(vec2(-2.0, -2.0)), h = s(vec2(0.0, -2.0)), i = s(vec2(2.0, -2.0));',
  '  vec3 j = s(vec2(-1.0, 1.0)), kk = s(vec2(1.0, 1.0)), l = s(vec2(-1.0, -1.0)), m = s(vec2(1.0, -1.0));',
  '  vec3 r = k((j + kk + l + m) * 0.25) * 0.5 + k((a + b + d + e) * 0.25) * 0.125 + k((b + c + e + ff) * 0.25) * 0.125',
  '    + k((d + e + g + h) * 0.25) * 0.125 + k((e + ff + h + i) * 0.25) * 0.125;',
  '  if (uKaris > 0.5) r = r / max(1.0 - dot(r, vec3(0.2126, 0.7152, 0.0722)), 1e-3);',
  '  gl_FragColor = vec4(max(r, 0.0), 1.0);',
  '}',
].join('\n');

export const BLOOM_UP_FS = [
  COMMON,
  'uniform sampler2D tSrc, tBase; uniform vec2 uTexel;',
  'void main() {',
  '  vec3 r = texture2D(tSrc, vUv).rgb * 4.0;',
  '  r += (texture2D(tSrc, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tSrc, vUv - vec2(uTexel.x, 0.0)).rgb',
  '    + texture2D(tSrc, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tSrc, vUv - vec2(0.0, uTexel.y)).rgb) * 2.0;',
  '  r += texture2D(tSrc, vUv + uTexel).rgb + texture2D(tSrc, vUv - uTexel).rgb',
  '    + texture2D(tSrc, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(tSrc, vUv + vec2(-uTexel.x, uTexel.y)).rgb;',
  '  gl_FragColor = vec4(texture2D(tBase, vUv).rgb + r / 16.0, 1.0);',
  '}',
].join('\n');

// Display pass: light sharpening of the resolved frame, bloom mix, the renderer's tone mapping and output
// colour space, then the same display-space finish as the other tiers (FinalShader in render_passes.js:
// grade, vignette, flash) plus dithering.
export const ULTRA_FINAL_FS = [
  COMMON, HEAT_UV,
  'uniform sampler2D tColor, tBloom; uniform highp sampler2D tDepth; uniform vec2 uTexel, uVmNF; uniform float uSharpen, uBloomMix, uBloomN;',
  'uniform vec4 uDof;', // x: strength (aim fraction, 0 = off), y: view-model depth range, z: near, w: far focus (m)
  'uniform float time, grain, vignette, flash, desat, dither, uGain, uContrast; uniform vec4 grade;',
  FILMIC_GLSL, LOCAL_GLSL, MOMENT_GLSL,
  'float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
  'void main() {',
  '  vec2 imageUV=heatUV(vUv,uTexel,time);',
  '  vec3 c = texture2D(tColor, imageUV).rgb;',
  '  vec3 nb = texture2D(tColor, imageUV + vec2(uTexel.x, 0.0)).rgb + texture2D(tColor, imageUV - vec2(uTexel.x, 0.0)).rgb',
  '    + texture2D(tColor, imageUV + vec2(0.0, uTexel.y)).rgb + texture2D(tColor, imageUV - vec2(0.0, uTexel.y)).rgb;',
  '  float lc = dot(c, vec3(0.2126, 0.7152, 0.0722)), ln = dot(nb, vec3(0.2126, 0.7152, 0.0722)) * 0.25;',
  '  c *= max(0.0, 1.0 + uSharpen * (lc - ln) / (lc + ln + 1e-3));',
  // aiming: the near part of the view model (rear sight, hands) goes soft; world pixels never mix in
  '  if (uDof.x > 0.0) {',
  '    float dv = texture2D(tDepth, vUv).r;',
  '    if (dv < uDof.y) {',
  '      float zv = uVmNF.x * uVmNF.y / (uVmNF.y - dv / uDof.y * (uVmNF.y - uVmNF.x));',
  '      float coc = uDof.x * (1.0 - smoothstep(uDof.z, uDof.w, zv));',
  '      if (coc > 0.02) {',
  '        vec3 acc = texture2D(tColor, imageUV).rgb; float ws = 1.0;',
  '        for (int i = 0; i < 12; i++) {',
  '          float a = float(i) * 2.39996323, r = sqrt((float(i) + 0.5) / 12.0) * coc * 7.0;',
  '          vec2 o = vUv + vec2(cos(a), sin(a)) * r * uTexel;',
  '          float w = step(texture2D(tDepth, o).r, uDof.y);',
  '          acc += texture2D(tColor, o).rgb * w; ws += w;',
  '        }',
  '        c = acc / ws;',
  '      }',
  '    }',
  '  }',
  '  vec3 wide = texture2D(tBloom, imageUV).rgb / uBloomN;',
  '  c = mix(c, wide, uBloomMix);',
  '  if (localK.x > 0.0) c = localExposure(c, wide, log2(toneMappingExposure * uGain));',
  `  vec3 col = filmicCurve(c * toneMappingExposure * uGain, uContrast, ${TONE.saturation.toFixed(4)}, ${TONE.hueKeep.toFixed(4)});`, // the camera layer's transform (src/tone_curve.js)
  '  col = linearToOutputTexel(vec4(col, 1.0)).rgb;',
  '  col *= grade.rgb;',
  '  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));',
  '  col = mix(vec3(l), col, grade.w * (1.0 - desat));',
  '  vec2 d = vUv - 0.5;',
  '  col = killMoment(col * (1.0 - vignette * smoothstep(0.12, 0.62, dot(d, d))), vUv);',
  '  float n = hash(gl_FragCoord.xy + fract(time) * 517.0) - 0.5;',
  '  col += n * grain * (1.0 - l * 0.6);',
  '  col += vec3(1.0, 0.96, 0.9) * flash;',
  '  col += (hash(gl_FragCoord.xy * 1.37 + fract(time * 7.0) * 113.0) + hash(gl_FragCoord.yx + 41.0 + fract(time * 3.0) * 71.0) - 1.0) * dither / 255.0;',
  '  gl_FragColor = vec4(col, 1.0);',
  '}',
].join('\n');
