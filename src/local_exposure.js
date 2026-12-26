// Local exposure: the camera exposes each part of the frame a little for itself, as a modern engine's (or a phone's)
// tone mapping does. A doorway into a shed, the back of an arcade or a shaded container face is lifted toward the
// frame's average and a bright sky is held back, while the detail inside each region keeps its full contrast: the
// correction is one gain per pixel taken from a wide blur of the frame (the bloom pyramid, already there), never a
// lift added over the picture, so black stays black and nothing is veiled.
//   anchor  the frame's own average (nine taps of the coarsest bloom level, read in the vertex shader): the
//           correction only evens out differences inside the frame and leaves its overall exposure alone
//           By day a frame that is dark as a whole (the player stands in open shade and looks at it: the shaded
//           side of a container stack, a lane the sun does not reach) is measured against LOCAL.ref instead, the
//           level a camera would expose such a view toward: the anchor never falls below it, and the night guard
//           (darkFrom / darkTo), which used to switch the lift off for exactly these frames, is out of force.
//           `day` (DAY, set each frame by src/render_gi.js from the sun the weather leaves) is 0 under cloud, rain
//           and at night: there everything is as it was.
//   base    the wide blur at the pixel; where the pixel itself is far from it (a dark opening beside a sunlit wall)
//           the pixel's own level is used for most of it, which keeps the halo round such an edge small
// Tunables: src/config_camera.js LOCAL. Used by both display passes (src/render_passes.js, src/render_ultra_shaders.js).
import { LOCAL } from './config_camera.js';

const f = (v) => Number(v).toFixed(4);

export const LOCAL_VERT = `
uniform sampler2D coarseTex;
varying vec2 vUv;
varying float vAnchor;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0., 1.);
  float s = 0.;
  for (int i = 0; i < 9; i++) {
    vec2 p = (vec2(float(i - 3 * (i / 3)), float(i / 3)) + .5) / 3.;
    s += log2(max(dot(texture2D(coarseTex, p).rgb, vec3(.2126, .7152, .0722)), 1e-5));
  }
  vAnchor = s / 9.;
}`;

// `vec3 localExposure(vec3 c, vec3 base, float ev)`: scene-linear in and out; ev = log2 of the exposure in front
// of the curve (a frame that is dark as a whole, a night street, is left as dark as it was lit).
export const LOCAL_GLSL = `
varying float vAnchor;
uniform vec2 localK;
uniform float localDay;
vec3 localExposure(vec3 c, vec3 base, float ev) {
  const vec3 Y = vec3(.2126, .7152, .0722);
  float lb = log2(max(dot(base, Y), 1e-5)), lp = log2(max(dot(c, Y), 1e-5));
  lb = mix(lb, lp, ${f(LOCAL.edgeK)} * smoothstep(${f(LOCAL.edge[0])}, ${f(LOCAL.edge[1])}, abs(lp - lb)));
  float d = lb - vAnchor;
  float du = lb - max(vAnchor, mix(vAnchor, ${f(Math.log2(LOCAL.ref))} - ev, localDay));
  float up = max(0., -du - ${f(LOCAL.dead[0])}) * localK.x * mix(smoothstep(${f(LOCAL.darkFrom)}, ${f(LOCAL.darkTo)}, vAnchor + ev), 1., localDay);
  float down = max(0., d - ${f(LOCAL.dead[1])}) * localK.y;
  return c * exp2(min(up, ${f(LOCAL.maxUp)}) - min(down, ${f(LOCAL.maxDown)}));
}`;

// Daylight for the shade reference: one shared uniform (0..1), set each frame by src/render_gi.js.
export const DAY = { value: 0 };
export const dayFor = (sunFrac) => { const t = Math.min(1, Math.max(0, (sunFrac - LOCAL.day[0]) / (LOCAL.day[1] - LOCAL.day[0]))); return t * t * (3 - 2 * t); };

const URL_OFF = /[?&]local=0(&|$)/.test(globalThis.location?.search || ''); // measurement switch, as ?air=0

// Uniforms a display material needs for it; `on` false gives the picture as it was.
export const localUniforms = () => ({ coarseTex: { value: null }, localK: { value: [0, 0] }, localDay: DAY, moment: MOMENT });
export function setLocal(uniforms, coarse, on = true) {
  uniforms.coarseTex.value = coarse || null;
  uniforms.localK.value = on && coarse && !URL_OFF ? [LOCAL.shadows, LOCAL.highlights] : [0, 0];
}

// The kill moment: while a duel round ends in slow motion (game.timeScale below 1, src/mode_duel.js) the display
// passes close the frame in a little, as a film does on its last shot: the surroundings lose some colour and the
// corners darken, most at the kill and gone as time runs at full speed again. One shared uniform (0..1), set each
// frame by src/render_gi.js; `vec3 killMoment(vec3 c, vec2 uv)` works on display-encoded colour.
export const MOMENT = { value: 0 };
export const MOMENT_GLSL = `
uniform float moment;
vec3 killMoment(vec3 c, vec2 uv) {
  vec2 d = uv - .5;
  c = mix(c, vec3(dot(c, vec3(.2126, .7152, .0722))), ${f(LOCAL.moment[0])} * moment);
  return c * (1. - ${f(LOCAL.moment[1])} * moment * smoothstep(.04, .5, dot(d, d)));
}`;
export const momentFor = (state, timeScale) => (state === 'roundEnd' ? Math.min(1, Math.max(0, (1 - timeScale) / 0.7)) : 0);
