// Top-down height render of the visible world, merged into the collider cover map so visual-only roofs
// (hut roofs, awnings, arches, skyline houses) keep the rain off too. One orthographic draw of the level
// into a small RGBA8 target (one texel per cover cell, height packed in two bytes) and one read-back.
import * as THREE from 'three';
import { decodeTopDown } from './weather_cover.js';
import { unbindPixelPack } from './weapon_thumbs.js';

const LO = -40, HI = 120; // m, height range of the packed encoding (~2.4 mm steps)

const VS = [
  '#include <common>',
  'varying float vY;',
  'void main() {',
  '  #include <begin_vertex>',
  '  vec4 w = vec4(transformed, 1.0);',
  '  #ifdef USE_INSTANCING',
  '  w = instanceMatrix * w;',
  '  #endif',
  '  w = modelMatrix * w;',
  '  vY = w.y;',
  '  gl_Position = projectionMatrix * viewMatrix * w;',
  '}',
].join('\n');
const FS = [
  'uniform float lo, hi;',
  'varying float vY;',
  'void main() {',
  '  float v = floor(clamp((vY - lo) / (hi - lo), 0.0, 1.0) * 65535.0 + 0.5);',
  '  float r = floor(v / 256.0);',
  '  gl_FragColor = vec4(r / 255.0, (v - r * 256.0) / 255.0, 1.0, 1.0);',
  '}',
].join('\n');

let mat = null;
const material = () => mat || (mat = new THREE.ShaderMaterial({
  uniforms: { lo: { value: LO }, hi: { value: HI } }, vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide,
}));

// Renders `world` (an Object3D, temporarily moved into a private scene) over the grid's extent and
// returns heights in grid order, or null if the GPU read-back is not available.
export function renderTopDown(renderer, world, grid) {
  const { nx, nz, cell, x0, z0 } = grid;
  const w = nx * cell, d = nz * cell;
  if (nx > renderer.capabilities.maxTextureSize || nz > renderer.capabilities.maxTextureSize) return null;
  const rt = new THREE.WebGLRenderTarget(nx, nz, { type: THREE.UnsignedByteType, depthBuffer: true, generateMipmaps: false });
  rt.texture.minFilter = rt.texture.magFilter = THREE.NearestFilter;
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0.5, HI - LO + 1);
  cam.position.set(x0 + w / 2, HI, z0 + d / 2);
  cam.up.set(0, 0, -1); // screen-up = -z, screen-right = +x (decodeTopDown relies on this)
  cam.lookAt(x0 + w / 2, LO, z0 + d / 2);
  cam.updateMatrixWorld();
  const scene = new THREE.Scene();
  scene.overrideMaterial = material();
  const parent = world.parent, hidden = [];
  world.traverse((o) => { if ((o.isPoints || o.isLine || o.isSprite) && o.visible) { o.visible = false; hidden.push(o); } });
  scene.add(world);
  const prevRT = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  let out = null;
  try {
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(scene, cam);
    const px = new Uint8Array(nx * nz * 4);
    unbindPixelPack(renderer);
    renderer.readRenderTargetPixels(rt, 0, 0, nx, nz, px);
    out = decodeTopDown(px, nx, nz, LO, HI);
  } catch (e) {
    out = null; // keep the collider-only map
  } finally {
    renderer.setRenderTarget(prevRT);
    renderer.setClearColor(prevClear, prevAlpha);
    if (parent) parent.add(world);
    for (const o of hidden) o.visible = true;
    rt.dispose();
  }
  return out;
}
