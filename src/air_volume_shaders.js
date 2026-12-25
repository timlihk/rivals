// GLSL of the air pass (src/air_volume.js). Four programs, none of which varies by map, tier or weather:
// everything that changes is a uniform, so the pre-match warm frame compiles and draws all of them once.
//   depth      full resolution: the frame's depth as view distance in metres (AIR.zSky on the sky). A copy,
//              because the last program draws into the frame whose depth buffer that is, and WebGL refuses to
//              sample a texture attached to the framebuffer being drawn (checked in Chrome: INVALID_OPERATION)
//   march      half resolution: in-scattered light (rgb) and transmittance (a) along each view ray
//   blur       half resolution, separable, weighted by depth so air does not leak across silhouettes
//   composite  full resolution, blended into the HDR frame as  frame * a + rgb  (the frame's alpha is kept)
// Distances are read with texelFetch: half-resolution pixel q owns the full-resolution texel 2q, so the
// programs agree exactly on which depth a sample belongs to.
import { AIR } from './air_volume_config.js';
import { INTERIOR_LIGHT as IN } from './config_lighting.js';

const f = (x) => Number(x).toFixed(5);

export const AIR_VS = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';

export const AIR_DEPTH_FS = `
uniform highp sampler2D tDepth;
uniform vec2 uZ; // view distance = 1 / (uZ.x * ndcZ + uZ.y)
void main() {
  float d = texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).x;
  gl_FragColor = vec4(d >= 1.0 ? ${f(AIR.zSky)} : 1.0 / (uZ.x * (d * 2.0 - 1.0) + uZ.y));
}`;

// uZRect / uAirRect: the full- and half-resolution rects in use (below world scale 1 the pass runs in
// the lower-left corner of its full-size targets, src/world_rect.js); the whole targets at scale 1.
const COMMON = `
uniform highp sampler2D tZ;
uniform vec2 uZRect, uAirRect;
float airZ(ivec2 q) { return min(texelFetch(tZ, min(q, ivec2(uZRect) - 1), 0).x, ${f(AIR.zCap)}); }`;

export const AIR_MARCH_FS = `
#include <packing>
uniform highp sampler2D tZ;
uniform vec2 uZRect;
uniform sampler2D tShadow;
uniform highp sampler3D giVol;
uniform mat4 uProjInv, uCamWorld, uToShadow;
uniform vec3 uSunDir, uSunRad, uAmb, uHorizon, uHorizonSun, uBeam;
uniform vec4 uAir;   // sigma, maxDist, farHaze, steps
uniform vec4 uShape; // y0, 1 / scaleH, floor, indoor
uniform vec4 uLight; // shadow strength (0: no map), shade, near gain, far gain
uniform vec2 uMisc;  // indoorAmb, tightness of the sun's glow in the horizon colour
uniform vec3 giMin, giSize; uniform vec4 giW, giShadow; uniform float giEdge, giMode, giShadowK;

float airShape(float y) { return uShape.z + (1.0 - uShape.z) * exp(-max(y - uShape.x, 0.0) * uShape.y); }
float airHG(float mu, float g) { float g2 = g * g; return (1.0 - g2) / (12.566371 * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-4), 1.5)); }
// interleaved gradient noise: neighbouring pixels take different sample depths, the blur averages them
float airIGN(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

// The baked indirect-light volume at p: x = how much sky an upward patch sees there (1 in the open),
// y = the bake's coarse sun visibility (only meaningful past the sun's shadow box on the large maps).
vec2 airBaked(vec3 p) {
  if (giMode < 0.5) return vec2(1.0);
  vec3 q = (p - giMin) * giSize;
  vec3 e = min(q, 1.0 - q);
  float inside = smoothstep(-0.02, 0.02, min(e.x, e.z)) * step(0.0, q.y);
  float x = clamp(q.x, giEdge, 1.0 - giEdge) * 0.25;
  vec4 a = texture(giVol, vec3(x, q.y, q.z));
  float vis = clamp((a.x + 0.6667 * (a.z * 3.0 - 1.5)) / max(giW.x + 0.6667 * giW.y, 1e-3), 0.0, 1.0);
  float sun = 1.0;
  if (giShadow.w > 0.0) {
    float edge = smoothstep(giShadow.z, giShadow.w, max(abs(p.x - giShadow.x), abs(p.z - giShadow.y)));
    if (edge > 0.0) sun = mix(1.0, texture(giVol, vec3(x + 0.25, q.y, q.z)).a, edge * giShadowK);
  }
  return mix(vec2(1.0), vec2(vis, sun), inside);
}

void main() {
  ivec2 size = ivec2(uZRect);
  ivec2 fp = min(ivec2(gl_FragCoord.xy) * 2, size - 1);
  float z = texelFetch(tZ, fp, 0).x;
  vec2 ndc = (vec2(fp) + 0.5) / vec2(size) * 2.0 - 1.0;
  vec4 pv = uProjInv * vec4(ndc, 0.0, 1.0);
  vec3 ray = pv.xyz / -pv.z; // view-space ray per metre of view distance
  bool sky = z >= ${f(AIR.zSky * 0.9)};
  float dist = z * length(ray);
  vec3 eye = uCamWorld[3].xyz;
  vec3 rd = normalize(mat3(uCamWorld) * ray);
  float maxD = min(dist, sky ? uAir.y * ${f(AIR.skyReach)} : uAir.y);
  float mu = dot(rd, uSunDir);
  float phase = min(airHG(mu, ${f(AIR.lobes[0])}) * ${f(AIR.lobes[2])} + airHG(mu, ${f(AIR.lobes[1])}) * ${f(1 - AIR.lobes[2])}, ${f(AIR.phaseMax)});
  float beamPh = min(airHG(mu, ${f(AIR.beam.g)}), ${f(AIR.beam.max)});
  float jitter = airIGN(gl_FragCoord.xy);
  vec3 s0 = (uToShadow * vec4(eye, 1.0)).xyz, sd = (uToShadow * vec4(rd, 0.0)).xyz;
  vec3 acc = vec3(0.0);
  // the dome already is air lit by the sky: on sky pixels only the sun's beams are added, nothing is dimmed
  float T = 1.0, t0 = 0.0, steps = uAir.w, skyAmb = sky ? 0.0 : 1.0;
  for (int i = 0; i < 24; i++) {
    if (float(i) >= steps) break;
    float u = (float(i) + 1.0) / steps;
    float t1 = maxD * u * (${f(AIR.nearDense)} + ${f(1 - AIR.nearDense)} * u);
    float ds = t1 - t0, t = t0 + ds * jitter;
    vec3 p = eye + rd * t;
    vec2 baked = airBaked(p);
    float lit = baked.y;
    vec3 sc = s0 + sd * t;
    if (uLight.x > 0.0 && sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z > 0.0 && sc.z < 1.0)
      lit *= mix(1.0, step(sc.z - ${f(AIR.bias)}, unpackRGBAToDepth(texture2D(tShadow, sc.xy))), uLight.x);
    float openAir = smoothstep(${f(IN.airIndoorVisLo)}, ${f(IN.airIndoorVisHi)}, baked.x);
    float roof = 1.0 - openAir;
    float densK = mix(${f(IN.airIndoorDensityFloor)}, 1.0, openAir) + uShape.w * ${f(IN.airIndoorSunDust)} * roof * lit;
    float Ti = exp(-uAir.x * airShape(p.y) * densK * ds);
    float gain = mix(uLight.z, uLight.w, smoothstep(${f(AIR.nearFrom)}, ${f(AIR.nearTo)}, t));
    float ambVis = mix(uMisc.x * ${f(IN.airIndoorAmbScale)}, 1.0, openAir);
    vec3 src = uSunRad * (phase * lit * gain) + uAmb * (skyAmb * mix(uLight.y, 1.0, lit) * ambVis);
    src += uBeam * (beamPh * lit * smoothstep(${f(AIR.beam.from)}, ${f(AIR.beam.to)}, t)); // sun shafts (AIR.beam)
    acc += T * src * (1.0 - Ti);
    T *= Ti; t0 = t1;
  }
  // past the march, geometry melts into the horizon colour of its direction (no samples: mean density of the leg)
  if (!sky && dist > uAir.y) {
    float y1 = eye.y + rd.y * uAir.y, y2 = eye.y + rd.y * dist;
    float Tf = exp(-uAir.x * uAir.z * (dist - uAir.y) * 0.5 * (airShape(y1) + airShape(y2)));
    vec3 hc = uHorizon * (1.0 + uHorizonSun * pow(max(mu, 0.0), uMisc.y));
    acc += T * hc * (1.0 - Tf);
    T *= Tf;
  }
  gl_FragColor = vec4(acc, sky ? 1.0 : T);
}`;

export const AIR_BLUR_FS = `
${COMMON}
uniform sampler2D tAir; uniform vec2 uDir; uniform float uTaps;
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy), last = ivec2(uAirRect) - 1, dir = ivec2(uDir);
  float zc = airZ(q * 2);
  vec4 acc = vec4(0.0); float ws = 0.0;
  for (int i = -4; i <= 4; i++) {
    if (abs(float(i)) > uTaps) continue;
    ivec2 t = clamp(q + dir * i, ivec2(0), last);
    float w = (1.0 - abs(float(i)) / (uTaps + 1.5)) * max(0.0, 1.0 - abs(airZ(t * 2) - zc) / (${f(AIR.blurTol)} * zc + 0.02));
    acc += texelFetch(tAir, t, 0) * w; ws += w;
  }
  gl_FragColor = ws > 1e-4 ? acc / ws : texelFetch(tAir, q, 0);
}`;

// copy: true is the variant of the desktop world scale: instead of blending into the 4x MSAA scene
// target (a second render pass over the whole multisampled target, the costliest part of a small world in a
// full-size target), it reads the resolved frame (tFrame) and writes frame * T * AO + air into a plain target.
// The blend it replaces is linear in the frame, so the result equals the resolve of the blended samples.
export const airCompositeFS = (copy) => `${copy ? '#define COPY_FRAME 1' : ''}
${COMMON}
uniform sampler2D tAir, tAo;
uniform float aoMix, aoOn;
uniform vec2 uAoK, uAoMax; // the AO texture's rect (src/gtao_rect.js)
#ifdef COPY_FRAME
uniform sampler2D tFrame;
#endif
void airOut(ivec2 p, vec4 a, float ao) {
#ifdef COPY_FRAME
  vec4 fr = texelFetch(tFrame, p, 0);
  gl_FragColor = vec4(fr.rgb * (a.a * ao) + a.rgb, fr.a);
#else
  gl_FragColor = vec4(a.rgb, a.a * ao);
#endif
}
// The frame is multiplied by the ambient occlusion before the air blend: multiplying the air
// transmittance by AO gives frame * T * AO + air in one pass (the same product, one less full-screen draw).
float aoAt(ivec2 p) {
  if (aoOn < 0.5) return 1.0;
  vec2 uv = min((vec2(p) + 0.5) / uZRect * uAoK, uAoMax);
  return max(0.0, mix(1.0, texture2D(tAo, uv).r, aoMix)); // aoMix may exceed 1 (src/config_photo.js PHOTO_AO)
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), last = ivec2(uAirRect) - 1;
  ivec2 q = p / 2, odd = p - q * 2;
  float ao = aoAt(p);
  // a quarter of the pixels are the texel their half-resolution sample was marched for: no weighing needed
  if (odd.x + odd.y == 0) { airOut(p, texelFetch(tAir, min(q, last), 0), ao); return; }
  float zc = airZ(p);
  vec4 acc = vec4(0.0); float ws = 0.0;
  for (int k = 0; k < 4; k++) {
    ivec2 o = ivec2(k & 1, k >> 1);
    if (o.x > odd.x || o.y > odd.y) continue; // a neighbour this pixel does not lie between
    ivec2 t = min(q + o, last);
    float w = 1.0 / (${f(AIR.upTol)} + abs(airZ(t * 2) - zc) / zc);
    acc += texelFetch(tAir, t, 0) * w; ws += w;
  }
  airOut(p, acc / ws, ao);
}`;
export const AIR_COMPOSITE_FS = airCompositeFS(false);
