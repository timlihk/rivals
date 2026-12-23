// Planar reflection of the lagoon: the play-area meshes (not the backdrop, not the water) drawn once more
// from the mirrored camera into a small target with a two-term light and each surface family's mean colour.
// The water material adds it over its sky reflection (src/oceanpark_water.js MIRROR). Reuses the world's
// vertex and index buffers and the soldier proxies of the Harbour Pier mirrors (src/soldier_mirror.js).
import * as THREE from 'three';
import { soldierMirrors } from './soldier_mirror.js';
import { parkU } from './oceanpark_uniforms.js';
import { oceanparkGround } from './oceanpark_ground.js';
import { OP_LAGOON } from './oceanpark_config.js';

export const LAGOON_AT = Object.freeze([28, -28]); // a point inside the mapped lagoon
const VS = `varying vec3 n,p,c; varying vec2 st;
void main(){
  st=uv;
  vec4 l=vec4(position,1.); vec3 nn=normal;
  #ifdef USE_INSTANCING
  l=instanceMatrix*l; nn=mat3(instanceMatrix)*nn;
  #endif
  vec4 w=modelMatrix*l; p=w.xyz; n=mat3(modelMatrix)*nn; c=vec3(1.);
  #ifdef USE_COLOR
  c=color.rgb;
  #endif
  #ifdef USE_INSTANCING_COLOR
  c*=instanceColor;
  #endif
  gl_Position=projectionMatrix*viewMatrix*w; }`;
const FS = `uniform vec3 tint,ambient,direct,sun,haze; uniform float density,surfaceY,cut; uniform sampler2D leaves;
varying vec3 n,p,c; varying vec2 st;
void main(){
  if(p.y<surfaceY+.02) discard;
  if(cut>0.&&texture2D(leaves,st).a<cut) discard;
  vec3 nn=normalize(n); if(!gl_FrontFacing) nn=-nn;
  float fog=1.-exp(-pow(length(cameraPosition-p)*density,2.));
  vec3 col=tint*c*(ambient*(.75+.25*nn.y)+direct*max(dot(nn,sun),0.));
  gl_FragColor=vec4(mix(col,haze,fog),1.); }`;

export function lagoonMirror(game) {
  const y = oceanparkGround().yAt(LAGOON_AT[0], LAGOON_AT[1]) + OP_LAGOON.depth;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), target = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const shared = { direct: { value: new THREE.Color() }, ambient: { value: new THREE.Color() }, sun: { value: game.lighting.sunDir },
    haze: { value: game.scene.fog.color }, density: { value: 0 }, surfaceY: { value: y } };
  const soldiers = soldierMirrors(scene, shared, game.camera.position);
  const mats = new Map(), proxies = new Map(), bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), clear = new THREE.Color();
  let rt = null, built = false;
  const proxyMat = (m) => {
    if (mats.has(m)) return mats.get(m);
    const t = m.userData.mirrorTint, tint = t ? new THREE.Color(t[0], t[1], t[2]) : (m.vertexColors ? new THREE.Color(1, 1, 1) : m.color?.clone() || new THREE.Color(.2, .2, .2));
    const pm = new THREE.ShaderMaterial({ uniforms: { ...shared, tint: { value: tint }, cut: { value: m.userData.mirrorCut || 0 }, leaves: { value: m.userData.mirrorCut ? m.map : null } }, vertexShader: VS, fragmentShader: FS, vertexColors: !!m.vertexColors, side: m.side });
    mats.set(m, pm);
    return pm;
  };
  function build() {
    built = true;
    for (const o of game.world.children) {
      const m = o.material;
      if (!o.isMesh || !m || m.transparent || m.userData.waterSurface || m.userData.noMirror || o.userData.noAO) continue;
      let mesh;
      if (o.isInstancedMesh) {
        mesh = new THREE.InstancedMesh(o.geometry, proxyMat(m), o.count);
        mesh.instanceMatrix = o.instanceMatrix; mesh.instanceColor = o.instanceColor;
      } else mesh = new THREE.Mesh(o.geometry, proxyMat(m));
      mesh.matrixAutoUpdate = false; mesh.matrix.copy(o.matrix); mesh.frustumCulled = o.frustumCulled;
      proxies.set(o, mesh);
      scene.add(mesh);
    }
  }
  // The world hides meshes by quality tier (src/oceanpark_tier.js), so each proxy follows its source.
  function sync() { for (const [o, mesh] of proxies) mesh.visible = o.visible; }
  const frustum = new THREE.Frustum(), view = new THREE.Matrix4();
  const POOL = new THREE.Box3(new THREE.Vector3(10.5, y - 0.2, -50.8), new THREE.Vector3(46.3, y + 0.2, -5.8));
  let tick = 0;
  const api = {
    // budget: target width in px (0: off); every: redraw cadence in frames (the last picture is reused between)
    update(budget, nearby = [], every = 1) {
      const g = game, c = g.camera, r = g.renderer;
      // only when the pool is in view: the eye above the water, within sight of it, the water inside the frustum
      let on = budget > 0 && c.position.y > y + 0.05 && Math.hypot(c.position.x - LAGOON_AT[0], c.position.z - LAGOON_AT[1]) < 170;
      if (on) on = frustum.setFromProjectionMatrix(view.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)).intersectsBox(POOL);
      parkU.opMirrorOn.value = Number(on);
      if (!on) { if (rt && !budget) api.release(); return; }
      if (rt && every > 1 && ++tick % every) return;
      if (!built) build();
      sync();
      soldiers.update(nearby);
      const width = Math.min(budget, Math.max(192, Math.round(r.domElement.width * 0.4))), height = Math.max(1, Math.round(width / c.aspect));
      if (!rt) { rt = new THREE.WebGLRenderTarget(width, height, { format: THREE.RGBAFormat, samples: budget >= 512 ? 4 : 0 }); rt.texture.name = 'Lagoon reflection'; }
      rt.setSize(width, height);
      parkU.opMirror.value = rt.texture;
      shared.haze.value = g.scene.fog.color; shared.density.value = g.scene.fog.density;
      shared.direct.value.copy(g.lighting.sun.color).multiplyScalar(g.lighting.sun.intensity * 0.30);
      shared.ambient.value.copy(g.scene.fog.color).multiplyScalar(0.42);
      camera.position.copy(c.position); camera.position.y = 2 * y - c.position.y;
      c.getWorldDirection(target).reflect(up).add(camera.position);
      camera.up.copy(up).applyQuaternion(c.quaternion).reflect(up);
      camera.lookAt(target); camera.updateMatrixWorld();
      camera.projectionMatrix.copy(c.projectionMatrix);
      parkU.opMirrorM.value.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      const previous = r.getRenderTarget(), alpha = r.getClearAlpha(), shadows = r.shadowMap.enabled;
      r.getClearColor(clear); r.setClearColor(0x000000, 0); r.shadowMap.enabled = false;
      r.setRenderTarget(rt); r.clear(); r.render(scene, camera);
      r.setRenderTarget(previous); r.setClearColor(clear, alpha); r.shadowMap.enabled = shadows;
    },
    warm(budget, nearby = []) {
      const g = game, c = g.camera, r = g.renderer;
      if (!(budget > 0) || !r) return;
      const keepOn = parkU.opMirrorOn.value;
      parkU.opMirrorOn.value = 1;
      if (!built) build();
      sync();
      soldiers.update(nearby);
      const savedCull = [];
      for (const child of scene.children) {
        if (child.frustumCulled) { savedCull.push(child); child.frustumCulled = false; }
      }
      const width = Math.min(budget, Math.max(192, Math.round(r.domElement.width * 0.4))), height = Math.max(1, Math.round(width / c.aspect));
      if (!rt) { rt = new THREE.WebGLRenderTarget(width, height, { format: THREE.RGBAFormat, samples: budget >= 512 ? 4 : 0 }); rt.texture.name = 'Lagoon reflection'; }
      rt.setSize(width, height);
      parkU.opMirror.value = rt.texture;
      shared.haze.value = g.scene.fog.color; shared.density.value = g.scene.fog.density;
      shared.direct.value.copy(g.lighting.sun.color).multiplyScalar(g.lighting.sun.intensity * 0.30);
      shared.ambient.value.copy(g.scene.fog.color).multiplyScalar(0.42);
      camera.position.copy(c.position); camera.position.y = 2 * y - c.position.y;
      c.getWorldDirection(target).reflect(up).add(camera.position);
      camera.up.copy(up).applyQuaternion(c.quaternion).reflect(up);
      camera.lookAt(target); camera.updateMatrixWorld();
      camera.projectionMatrix.copy(c.projectionMatrix);
      parkU.opMirrorM.value.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
      const previous = r.getRenderTarget(), alpha = r.getClearAlpha(), shadows = r.shadowMap.enabled;
      r.getClearColor(clear); r.setClearColor(0x000000, 0); r.shadowMap.enabled = false;
      try {
        r.setRenderTarget(rt); r.clear(); r.render(scene, camera);
      } finally {
        r.setRenderTarget(previous); r.setClearColor(clear, alpha); r.shadowMap.enabled = shadows;
        for (const child of savedCull) child.frustumCulled = true;
        parkU.opMirrorOn.value = keepOn;
      }
    },
    release() { rt?.dispose(); rt = null; parkU.opMirror.value = null; parkU.opMirrorOn.value = 0; },
    dispose() { api.release(); soldiers.dispose(); for (const m of mats.values()) m.dispose(); scene.clear(); },
  };
  return api;
}
