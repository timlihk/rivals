// Lamps that light what stands under them, and warm light thrown back up off the sunlit boards.
// Eight downlights at most, analytic and unshadowed; the count is a per-tier switch (src/config_pier.js).
import * as THREE from 'three';

// x, y, z of the lit face, and a strength in the units of the surface shaders (radiance per unit albedo at 1 m).
export const PIER_LAMPS = Object.freeze([
  [-.1, 8.95, -18, 30], [-.1, 8.95, -6, 30], [-.1, 8.95, 6, 30], [-.1, 8.95, 18, 30],
  [-29.55, 7.6, -19.56, 24], [-29.55, 7.6, 19.56, 24], [29.55, 7.6, 19.56, 24], [29.55, 7.6, -19.56, 24],
]);
export const lampU = {
  pierLamps: { value: PIER_LAMPS.map((l) => new THREE.Vector4(...l)) },
  pierLampCount: { value: 0 }, pierDetail: { value: 1 }, pierBounce: { value: new THREE.Vector3() },
};
export function setPierLamp(i, gain) {
  if (i >= 0 && i < PIER_LAMPS.length) lampU.pierLamps.value[i].w = PIER_LAMPS[i][3] * Math.max(0, Math.min(1, gain));
}
export function resetPierLamps() {
  for (let i = 0; i < PIER_LAMPS.length; i++) lampU.pierLamps.value[i].w = PIER_LAMPS[i][3];
}
export function updateLamps(effects, daylight, sunDir) {
  lampU.pierLampCount.value = effects.lamps || 0;
  lampU.pierDetail.value = effects.detail || 0;
  // The boards return about a fifth of the low sun; a face sees that from below and from down-sun.
  lampU.pierBounce.value.set(...daylight.bounce).multiplyScalar((effects.bounce || 0) * Math.max(0, sunDir.y) * 2.4);
}
export const lampField = `
uniform vec4 pierLamps[8]; uniform float pierLampCount,pierDetail; uniform vec3 pierBounce;
vec3 pierGlow(vec3 p,vec3 n){
  vec3 sum=vec3(0.);
  for(int i=0;i<8;i++){
    if(float(i)>=pierLampCount)break;
    vec3 d=pierLamps[i].xyz-p; float r2=dot(d,d), inv=inversesqrt(r2);
    float cone=smoothstep(.56,.90,d.y*inv); // a pool about 5 m across under each lamp, bright enough to read in the stacks' shade
    sum+=vec3(1.,.74,.43)*(max(dot(n,d)*inv,0.)*cone*pierLamps[i].w/(1.+r2));
  }
  // Upward-facing ground gets none; uprights get most near the boards.
  float lift=(1.-max(n.y,0.))*(.35+.65*exp(-max(p.y,0.)*.38));
  return sum+pierBounce*lift;
}`;
export function lampSurface(s) {
  Object.assign(s.uniforms, lampU);
  s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>',
    '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*(1.-metalnessFactor)*pierGlow(vWPosAO,inverseTransformDirection(normal,viewMatrix));');
}
