// One padded glyph per square cell. Hardware mipmaps keep the same engraving readable
// at every zoom step. The atlas is generated once with the platform's local sans font.
import * as THREE from 'three';

const CELL = 64;
const DIGITS = '0123456789';

export function createDigitAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = DIGITS.length * CELL;
  canvas.height = CELL;
  const ctx = canvas.getContext('2d');
  ctx.font = '600 52px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#101318';
  ctx.fillStyle = '#e8e8e2';
  for (let i = 0; i < DIGITS.length; i++) {
    const x = (i + 0.5) * CELL, y = CELL / 2;
    ctx.strokeText(DIGITS[i], x, y);
    ctx.fillText(DIGITS[i], x, y);
  }
  return new THREE.CanvasTexture(canvas);
}
