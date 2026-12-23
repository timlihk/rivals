// Uniforms shared by the Headland Park materials (src/oceanpark_materials.js) and its per-frame runtime.
import * as THREE from 'three';
import { WX_UNIFORMS } from './weather_surface.js';

export const parkU = {
  opTime: WX_UNIFORMS.wxTime,
  opNoise: { value: null },
  opSun: { value: new THREE.Vector3(0, 1, 0) },
  opSunCol: { value: new THREE.Color(1, 1, 1) },
  opDetail: { value: 1 }, opCaustics: { value: 1 }, opWind: { value: 1 }, opShaftK: { value: 1 },
  opFine: { value: 1 }, // 1: the surface shaders' desktop-only terms (src/oceanpark_fx.js `fine`); 0 on tablet and low
  opMirrorOn: { value: 0 }, opMirror: { value: null }, opMirrorM: { value: new THREE.Matrix4() },
};
