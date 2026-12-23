// Procedural canvas textures of The Peak (posters, sign atlas, notice board) are painted at desktop
// resolution; the low and tablet tiers upload a half-size copy, like the photo sets' tex 0.5 tier.
import * as THREE from 'three';

export const leanCanvas = () => {
  const q = globalThis.__game?.qualityLevel;
  return q === 'low' || q === 'tablet';
};

export function canvasTexture(cv, lean) {
  if (!lean) return new THREE.CanvasTexture(cv);
  const out = document.createElement('canvas');
  out.width = cv.width >> 1; out.height = cv.height >> 1;
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(cv, 0, 0, out.width, out.height);
  return new THREE.CanvasTexture(out);
}
