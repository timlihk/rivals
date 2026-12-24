// Loads the embedded soldier glTF once (parsing starts at import) and hands out skinned clones.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import soldierGlb from '../assets/soldier.glb';
import { withAO } from './materials.js';
import { mergeSoldier, buildAtlasCanvases, soldierSourceMaterials, closeSourceImages, swapAtlasCanvases, shrinkAtlasCanvases } from './soldier_atlas.js';
import { onTextureLevel, texScaleNow, textureLevel } from './texture_tier.js';
import { trackFigureMaterial } from './soldier_aa.js';
import { teamShader } from './soldier_team_shader.js';
import { clothShader } from './soldier_cloth_shader.js';
import { embeddedBlob } from './asset_embed.js';
import { HEADS } from './soldier_look_config.js';

let asset = null;
const waiting = [];

// The other men's faces (HEADS.file), decoded once. A page without the sheet, or a failed decode, gives null:
// every man then has the soldier's own face.
let facesSheet = null;
const facesReady = (async () => {
  try {
    const blob = typeof document !== 'undefined' && typeof createImageBitmap === 'function' ? embeddedBlob(HEADS.file) : null;
    if (blob) facesSheet = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  } catch (e) {
    console.error('Soldier faces failed to decode:', e && e.message ? e.message : e);
  }
})();

// The AO-volume hook samples the pre-skinning vertex position; move that sample after skinning so the
// soldier (and his corpse) pick up the volume where they actually are.
function skinnedAO(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('vWPosAO = (modelMatrix * vec4(transformed, 1.0)).xyz;', '')
    .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvWPosAO = (modelMatrix * vec4(transformed, 1.0)).xyz;');
}

// Full-detail garment/skin/gear shader path (SOLDIER_HQ): high and ultra only, so the tablet and low tiers
// keep their exact fragment cost; their look changes come from the atlas alone.
const isHq = (level) => level === 'high' || level === 'ultra';
function applyDetailTier(material, level) {
  if (!material) return;
  const hq = isHq(level || textureLevel());
  if (hq === !!material.defines.SOLDIER_HQ) return;
  if (hq) material.defines.SOLDIER_HQ = 1; else delete material.defines.SOLDIER_HQ;
  material.needsUpdate = true;
}

// The avatar's five primitives become one atlas-textured skinned mesh (soldier_atlas.js): one draw call.
function prepare(gltf) {
  const mesh = mergeSoldier(gltf.scene, texScaleNow('soldier'), facesSheet);
  applyDetailTier(mesh.material, textureLevel());
  trackFigureMaterial(mesh.material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // the bind-pose bounds do not follow the animated (or fallen) body
  mesh.frustumCulled = false;
  if (mesh.material.normalMap) mesh.material.normalScale.set(1.6, 1.6);
  withAO(mesh.material, 'soldier-skinned', (sh) => { skinnedAO(sh); teamShader(sh); clothShader(sh); });
  return { scene: gltf.scene, clips: gltf.animations, material: mesh.material };
}

function glbBuffer() {
  const bytes = soldierGlb;
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

function parse() {
  new GLTFLoader().parse(glbBuffer(), '', async (gltf) => {
    await facesReady;
    try {
      asset = prepare(gltf);
    } catch (e) {
      console.error('Soldier model failed to prepare:', e && e.message ? e.message : e);
      return;
    }
    for (const fn of waiting.splice(0)) fn(asset);
  }, (err) => {
    throw new Error('Soldier model failed to load: ' + (err && err.message ? err.message : err));
  });
}
parse();

// The atlas follows the texture preset (texture_tier.js): a smaller one is a downscale of the current
// canvases; a larger one is rebuilt from the glTF's source images (parsed again, rare: a preset raised
// from the menu). Every soldier shares the one material, so the swap reaches all of them.
let rebuilding = 0;
function resizeAtlas() {
  const mat = asset && asset.material, k = texScaleNow('soldier');
  if (!mat) return;
  applyDetailTier(mat, textureLevel());
  if (mat.userData.atlasScale === k) return;
  const job = ++rebuilding;
  if (k < mat.userData.atlasScale) {
    swapAtlasCanvases(mat, shrinkAtlasCanvases(mat, k));
    mat.userData.atlasScale = k;
    return;
  }
  new GLTFLoader().parse(glbBuffer(), '', (gltf) => {
    if (job !== rebuilding) return;
    const mats = soldierSourceMaterials(gltf.scene), now = texScaleNow('soldier');
    swapAtlasCanvases(mat, buildAtlasCanvases(mats, now, facesSheet));
    closeSourceImages(mats);
    mat.userData.atlasScale = now;
  }, (err) => console.error('Soldier atlas rebuild failed:', err && err.message ? err.message : err));
}
onTextureLevel(resizeAtlas);

// Calls fn({ scene, clips }) with a fresh skinned copy, now if the asset is parsed, else once it is.
export function withSoldierAsset(fn) {
  const give = (a) => fn({ scene: cloneSkinned(a.scene), clips: a.clips });
  if (asset) give(asset); else waiting.push(give);
}
