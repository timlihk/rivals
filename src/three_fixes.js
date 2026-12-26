// Corrections to three r170 that can be made from outside it. Imported once by src/materials.js.
import * as THREE from 'three';

// WebGLRenderer.setProgram asks every draw of a BatchedMesh whether its colour texture still matches the
// program ("object.colorTexture !== null") but the mesh keeps that texture in _colorsTexture: the name it
// reads does not exist, so the answer is "changed" for every batched mesh without colours, on every draw
// and every pass (the vehicles of a map: 8 to 12 program look-ups a frame on Central, each building the
// material's whole parameter set again, three's getParameters). The property it reads now exists.
export function fixBatchedColorCheck(Batched = THREE.BatchedMesh) {
  if (!Batched || Object.getOwnPropertyDescriptor(Batched.prototype, 'colorTexture')) return false;
  Object.defineProperty(Batched.prototype, 'colorTexture', { configurable: true, get() { return this._colorsTexture; } });
  return true;
}

fixBatchedColorCheck();
