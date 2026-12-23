// Thin wires under temporal AA (phone-wire AA, after Emil Persson, "Phone-wire AA", Humus 2011).
// A wire thinner than a pixel is hit by the jittered sample on only some frames, and on the others the 3x3 of the
// resolve holds no wire, so the variance clip throws the history away (src/taa_shader.js): the wire fades and
// crawls. MSAA covers the same wire with four samples in every frame, which is why it held. Here each wire vertex
// knows its radius (attribute wireR) and the rod's axis (position - normal * wireR); the vertex shader widens the
// rod to at least WIRE.minPx pixels on screen and lowers its alpha by the same factor (and WIRE.fade more), so the
// wire is hit in every frame and covers about the area it really has (blended over what lies behind it, as MSAA
// blends it).
// The widening is off (uniform 0) whenever the frame is multisampled without TAA, so that picture is unchanged.
import * as THREE from 'three';
import { rodGeo } from './geo.js';
import { WIRE } from './config_camera.js';

// world radius per metre of view depth that WIRE.minPx pixels make; set each frame by the post chain (0 = off)
export const wireU = { uWirePx: { value: 0 }, uWireFade: { value: WIRE.fade } };

// The rod of src/geo.js with its radius on every vertex (normals point straight out from the axis).
export function wireRodGeo(x0, y0, z0, x1, y1, z1, r, seg = 4) {
  const g = rodGeo(x0, y0, z0, x1, y1, z1, r, seg);
  g.setAttribute('wireR', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(r), 1));
  return g;
}

// The pixel-to-world factor for a perspective camera drawn h pixels tall.
export function wirePxFor(camera, h, on) {
  if (!on || !camera || !camera.isPerspectiveCamera || !(h > 0)) return 0;
  return Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * 2 / (h * camera.zoom) * WIRE.minPx / 2;
}

const VERT_HEAD = 'attribute float wireR;\nuniform float uWirePx, uWireFade;\nvarying float vWireA;\n';
const VERT_BODY = `{
  vec3 wAxis = transformed - objectNormal * wireR;
  float wDepth = max(-(modelViewMatrix * vec4(wAxis, 1.0)).z, 1e-3);
  float wR = max(wireR, uWirePx * wDepth);
  float wK = wireR / max(wR, 1e-6);
  vWireA = wK * (1.0 - uWireFade * (1.0 - wK)); // the widened part fades a little more: a resolved line reads darker than MSAA's
  transformed = wAxis + objectNormal * wR;
  #ifndef FLAT_SHADED
  // a widened wire is shaded by its underside (what a wire overhead shows against the sky), not as a fat rod
  // whose sky-lit top and grazing rims cover a whole pixel
  vNormal = normalize(mix(vNormal, (viewMatrix * vec4(0.0, -1.0, 0.0, 0.0)).xyz, 1.0 - wK));
  #endif
}`;

function wireShader(shader) {
  shader.uniforms.uWirePx = wireU.uWirePx;
  shader.uniforms.uWireFade = wireU.uWireFade;
  shader.vertexShader = VERT_HEAD + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BODY);
  // the blend alpha is the wire's coverage alone, written last: the world's hooks use the scene alpha for their own
  // tags, and the blend state keeps the target's alpha anyway
  const fs = shader.fragmentShader, end = fs.lastIndexOf('}');
  shader.fragmentShader = 'varying float vWireA;\n' + fs.slice(0, end) + '  gl_FragColor.a = vWireA;\n' + fs.slice(end);
}

// A copy of base that draws wire rods (geometry from wireRodGeo only). One per base. It stays in the opaque list,
// so the air and AO passes treat it as the solid it is, but blends its colour (custom blending: three's OPAQUE
// define is off, the scene alpha that carries the TAA tags is kept) and is drawn after the other opaque meshes
// (orderWires), so it blends over what lies behind it.
const made = new WeakMap();
export function wireMaterial(base) {
  if (!base?.isMaterial) return base;
  if (made.has(base)) return made.get(base);
  const m = base.clone();
  made.set(base, m);
  const prev = base.onBeforeCompile;
  m.onBeforeCompile = function (shader, renderer) {
    if (prev) prev.call(this, shader, renderer);
    wireShader(shader);
  };
  const key = base.customProgramCacheKey?.bind(base);
  m.customProgramCacheKey = () => (key ? key() : '') + '|wire';
  Object.assign(m, {
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  m.name = (base.name || base.type) + ' wire';
  m.userData = { ...base.userData, thinWire: true };
  return m;
}

// Wire meshes draw after the rest of the opaque world (renderOrder sorts first in three's opaque list).
export function orderWires(world) {
  world?.traverse((o) => { if (o.isMesh && o.material?.userData?.thinWire) o.renderOrder = WIRE.order; });
}
