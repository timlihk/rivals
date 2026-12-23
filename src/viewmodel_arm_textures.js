// Colour, normal and occlusion/roughness maps of the first-person arm. The textures exist from the first frame as
// one texel, so the material's program never changes; the pictures are decoded in the background and swapped in.
import * as THREE from 'three';
import { embeddedBlob } from './asset_embed.js';
import { FP_ARM } from './viewmodel_config.js';

const FILES = { color: 'hands/arm_color.webp', normal: 'hands/arm_normal.webp', orm: 'hands/arm_orm.webp' };
const sets = {};

function texel(rgb, colorSpace) {
  const t = new THREE.DataTexture(new Uint8Array([...rgb, 255]), 1, 1);
  t.colorSpace = colorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = FP_ARM.anisotropy; t.flipY = false;
  t.needsUpdate = true;
  return t;
}

async function load(texture, file, size) {
  const blob = embeddedBlob(file);
  if (!blob) throw new Error('Arm texture missing: ' + file);
  const image = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const fit = image.width > size
    ? await createImageBitmap(image, { resizeWidth: size, resizeHeight: size, resizeQuality: 'high' }) : image;
  texture.dispose(); // the texel's storage has another size
  texture.isDataTexture = false;
  texture.source = new THREE.Source(fit);
  texture.needsUpdate = true;
}

export function armTextures(detail) {
  const size = FP_ARM.texture[detail];
  if (sets[size]) return sets[size];
  const set = { color: texel([98, 95, 78], THREE.SRGBColorSpace), normal: texel([128, 128, 255], THREE.NoColorSpace), orm: texel([255, 200, 0], THREE.NoColorSpace) };
  sets[size] = set;
  if (typeof createImageBitmap === 'function' && typeof document !== 'undefined') {
    for (const k of Object.keys(FILES)) load(set[k], FILES[k], size).catch((e) => console.error('First-person arm texture failed:', e));
  }
  return set;
}
