// Browser side of tools/f4-impostor-bake.mjs: draws a scanned tree from `n` directions round it, with no
// perspective and on a clear ground, lit from the sky and from above with its own shadows, into one strip.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xdfe8f0, 0x5a6240, 2.1));
const sun = new THREE.DirectionalLight(0xfff4e0, 2.6);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);

// url: the glb; n: directions over half a turn; size: pixels a frame. -> { png (data URL), width, height (m), tris }
async function bake(url, n, size) {
  const gltf = await new Promise((ok, no) => new GLTFLoader().load(url, ok, undefined, no));
  let tris = 0;
  gltf.scene.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true; m.material.side = THREE.DoubleSide; m.material.shadowSide = THREE.DoubleSide;
    tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  });
  scene.add(gltf.scene);
  const box = new THREE.Box3().setFromObject(gltf.scene, true), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const half = Math.max(s.x, s.z) / 2 * 1.02, h = s.y * 1.02, r = Math.hypot(half, h);
  const cam = new THREE.OrthographicCamera(-half, half, h, 0, 0.1, r * 4);
  for (const k of ['left', 'right', 'top', 'bottom']) sun.shadow.camera[k] = (k === 'left' || k === 'bottom' ? -1 : 1) * r;
  sun.shadow.camera.far = r * 4; sun.shadow.camera.updateProjectionMatrix();
  sun.target.position.set(c.x, box.min.y + s.y / 2, c.z);
  renderer.setSize(size, size);
  const strip = document.createElement('canvas'); strip.width = size * n; strip.height = size;
  const g = strip.getContext('2d');
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI;
    cam.position.set(c.x + Math.sin(a) * r * 2, box.min.y, c.z + Math.cos(a) * r * 2);
    cam.lookAt(c.x, box.min.y, c.z);
    // light from above and a little from the viewer's left, the same in every frame
    sun.position.set(c.x + Math.sin(a - 0.7) * r * 0.7, box.min.y + r * 2, c.z + Math.cos(a - 0.7) * r * 0.7);
    renderer.render(scene, cam);
    g.drawImage(renderer.domElement, i * size, 0);
  }
  return { png: strip.toDataURL('image/png'), width: half * 2, height: h, tris };
}
window.__bake = { bake, ready: true };
