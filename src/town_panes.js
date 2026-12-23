// The glass of the casements that stand open in Old Town's enterable houses: clear panes that mirror the sky and
// the fronts across the street (the picture of src/town_glass.js, strongest at a glancing angle) and carry a film
// of dust, so an open window reads as glazed joinery and not as a hole in the wall. Drawn only: the opening stays
// an opening, and a shot pane leaves its frame (userData.seeThroughPane, src/destruct_glass.js).
import * as THREE from 'three';
import { withAO } from './materials.js';
import { TOWN_SKY_GLSL } from './town_glass.js';
import { townU } from './town_history.js';

// base: mirror share looking straight through; dust: the film's share and how much it varies; gain: the mirror's.
export const PANE = Object.freeze({ base: 0.07, dust: [0.07, 0.1], gain: 0.95, tint: [0.52, 0.5, 0.44] });
const f = (v) => v.toFixed(3);

const MIRROR = `
  {
    vec3 gV=normalize(vViewPosition), gR=inverseTransformDirection(reflect(-gV,normal),viewMatrix);
    float F=${f(PANE.base)}+${f(1 - PANE.base)}*pow(1.-abs(dot(normal,gV)),5.);
    float film=${f(PANE.dust[0])}+${f(PANE.dust[1])}*wxNoise(vWPosAO.xy*7.+vWPosAO.zy*5.);
    float a=clamp(F+film,0.,1.);
    outgoingLight=(townGlassSky(gR)*F*${f(PANE.gain)}+vec3(${PANE.tint.map(f).join(',')})*film*(outgoingLight*3.+.12))/max(a,.05);
    diffuseColor.a=a;
  }
#include <opaque_fragment>`;

export function casementGlass(M) {
  if (Object.hasOwn(M, 'casementPane')) return M.casementPane;
  const m = withAO(new THREE.MeshStandardMaterial({ color: 0xc6d6d0, transparent: true, roughness: 0.08, depthWrite: false, side: THREE.DoubleSide }), 'town-casement-pane', (shader) => {
    Object.assign(shader.uniforms, townU);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', TOWN_SKY_GLSL + '\nvoid main() {')
      .replace('#include <opaque_fragment>', MIRROR);
  });
  m.name = 'town/casement glazing'; // the name registers the panes as breakable glass (src/destruct_glass.js isGlassMat)
  Object.assign(m.userData, { noShadow: true, seeThroughPane: true });
  M.casementPane = m;
  return m;
}
