// The initial menu shares the soldier atlases with the match. Its backdrop is
// a small static still of the selected map, so the menu never constructs the arena or its GI.
import * as THREE from 'three';
import { withSoldierAsset } from './soldier_asset.js';
import { embeddedBlob } from './asset_embed.js';

function loadBackdrop(mapKey) {
  const blob = embeddedBlob('menu/map_' + mapKey + '.webp') || embeddedBlob('menu/yard.webp');
  if (!blob) return Promise.resolve(null);
  const url = URL.createObjectURL(blob);
  return new THREE.TextureLoader().loadAsync(url).then((tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }).finally(() => URL.revokeObjectURL(url));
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
  scene.add(body, new THREE.HemisphereLight(0xf4f4ef, 0x867364, 2));
  const key = new THREE.DirectionalLight(0xffe6c5, 3);
  key.position.set(-2, 3, 2);
  scene.add(key);
  let lastAspect;

  const setMap = async (mapKey, force = false) => {
    if (disposed || (!force && mapKey === currentMap)) return;
    currentMap = mapKey;
    const seq = ++loadSeq;
    const tex = await loadBackdrop(mapKey).catch(() => null);
    if (!tex) return;
    if (disposed || seq !== loadSeq) { tex.dispose(); return; }
    const prev = scene.background;
    scene.background = tex;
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
    }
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
      body.traverse(o => { if (o.isSkinnedMesh) o.skeleton.dispose(); });
      if (scene.background?.dispose) scene.background.dispose();
      scene.clear();
    },
  };
}
