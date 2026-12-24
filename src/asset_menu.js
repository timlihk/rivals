// The initial menu shares the soldier atlases with the match. Its backdrop is a small static still of the
// selected map, so the menu never constructs the arena or its GI. The still is taken from this scene's own
// camera height and field of view, so the soldier stands on the pictured ground:
// he is lit from the still's sun and sky (src/menu_stills.js) and casts his shadow onto it.
import * as THREE from 'three';
import { withSoldierAsset } from './soldier_asset.js';
import { lookGeometry, menuFace } from './soldier_look.js';
import { embeddedBlob } from './asset_embed.js';
import { coverCrop, menuLight } from './menu_scene_light.js';

function loadBackdrop(mapKey) {
  const blob = embeddedBlob('menu/map_' + mapKey + '.webp') || embeddedBlob('menu/map_pier.webp');
  if (!blob) return Promise.resolve(null);
  const url = URL.createObjectURL(blob);
  return new THREE.TextureLoader().loadAsync(url).then((tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }).finally(() => URL.revokeObjectURL(url));
}

// A soft round shade for under the boots.
function blobTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  r.addColorStop(0, 'rgba(0,0,0,1)'); r.addColorStop(0.55, 'rgba(0,0,0,0.5)'); r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

function groundShade(scene) {
  const cast = new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.5 }));
  cast.receiveShadow = true;
  const tex = blobTexture();
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.4, toneMapped: false }));
  blob.position.y = 0.004;
  scene.add(cast, blob);
  return { cast, blob, dispose() { cast.geometry.dispose(); cast.material.dispose(); blob.geometry.dispose(); blob.material.dispose(); tex.dispose(); } };
}

export async function createMenuScene(renderer, initialMap = 'pier') {
  let currentMap = initialMap;
  let loadSeq = 0;
  let disposed = false;
  const [background, soldier] = await Promise.all([
    loadBackdrop(initialMap), new Promise(withSoldierAsset),
  ]);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 20);
  if (background) scene.background = background;
  const body = soldier.scene;
  const mixer = new THREE.AnimationMixer(body);
  mixer.clipAction(soldier.clips.find(c => c.name === 'Idle')).play();
  mixer.update(0);
  body.rotation.y = -0.28;
  // each map's still has its own man in front of it
  const dress = (mapKey) => body.traverse((o) => {
    if (o.isSkinnedMesh && o.geometry.attributes.look) o.geometry = lookGeometry(o.geometry.userData.lookBase || o.geometry, 0, menuFace(mapKey));
  });
  dress(initialMap);
  const casters = [];
  body.traverse((o) => { if (o.isMesh && !o.castShadow) { o.castShadow = true; casters.push(o); } });
  const hemi = new THREE.HemisphereLight(0xf4f4ef, 0x867364, 2);
  const key = new THREE.DirectionalLight(0xffe6c5, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 16 });
  key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02;
  const shade = groundShade(scene);
  scene.add(body, hemi, key, key.target);
  let lastAspect;
  const dir = new THREE.Vector3();

  // The lights of the still behind: its sun turned from the still camera's frame into this scene.
  const relight = () => {
    const L = menuLight(currentMap);
    dir.fromArray(L.dir).transformDirection(camera.matrixWorld);
    key.position.copy(dir).multiplyScalar(7).setY(Math.max(1.5, dir.y * 7));
    key.target.position.set(0, 0.9, 0);
    key.color.setRGB(...L.key); key.intensity = L.keyK;
    hemi.color.setRGB(...L.sky); hemi.groundColor.setRGB(...L.ground); hemi.intensity = L.hemiK;
    shade.cast.material.opacity = L.shadow; shade.cast.visible = L.shadow > 0;
    shade.blob.material.opacity = L.blob;
  };
  const crop = (tex) => {
    if (!tex || !tex.isTexture) return;
    const c = coverCrop(camera.aspect);
    tex.repeat.set(...c.repeat); tex.offset.set(...c.offset);
  };

  const setMap = async (mapKey, force = false) => {
    if (disposed || (!force && mapKey === currentMap)) return;
    currentMap = mapKey;
    dress(mapKey);
    const seq = ++loadSeq;
    const tex = await loadBackdrop(mapKey).catch(() => null);
    if (!tex) return;
    if (disposed || seq !== loadSeq) { tex.dispose(); return; }
    const prev = scene.background;
    crop(tex);
    scene.background = tex;
    relight();
    if (prev && prev !== tex && prev.dispose) prev.dispose();
  };

  const draw = dt => {
    mixer.update(dt);
    const aspect = innerWidth / innerHeight;
    if (aspect !== lastAspect) {
      camera.aspect = lastAspect = aspect;
      camera.position.set(0, 1.12, 3.68);
      camera.lookAt(-0.48 * camera.aspect, 1.0, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      crop(scene.background);
      relight();
    }
    if (!renderer.shadowMap.autoUpdate) renderer.shadowMap.needsUpdate = true; // the idle soldier moves
    renderer.render(scene, camera);
  };
  return {
    scene, camera, draw, setMap,
    get map() { return currentMap; },
    restore() { return setMap(currentMap, true); },
    dispose() {
      disposed = true;
      loadSeq++;
      mixer.stopAllAction();
      mixer.uncacheRoot(body);
      for (const o of casters) o.castShadow = false;
      body.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
      if (scene.background?.dispose) scene.background.dispose();
      shade.dispose();
      key.shadow.map?.dispose();
      scene.clear();
    },
  };
}
