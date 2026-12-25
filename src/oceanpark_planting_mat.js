// Material of Headland Park's planting: one cut-out material for leaf cards and bark (one draw call per
// plant kind). Leaves are lit from both sides and let the low sun through (a backlit card takes the light on
// its far face, tinted yellow-green), stay glossy from the rain and move in the shared wind; bark is drawn
// from the surface noise in trunk coordinates. Vertex attribute aLeaf: (wind weight, kind, bark u, bark v m),
// kind 0 leaf, 1 palm trunk, 2 tree bark.
import * as THREE from 'three';
import { leafEdge } from './leaf_edge.js';
import { withAO } from './materials.js';
import { WIND_U } from './weather_wind.js';
import { parkU } from './oceanpark_uniforms.js';
import { parkNoise } from './oceanpark_noise.js';
import { leafAtlas } from './oceanpark_leaves.js';

export const PLANT = Object.freeze({ sway: 1.15, cut: 0.36 });
export const SCAN_EDGE = 0.45; // |cos| between a scanned-tree plane and the eye below which the plane is not drawn

const VS_DECL = 'attribute vec4 aLeaf; uniform vec4 wxWind; uniform float opWind; varying vec4 vLeaf;';
const VS_MOVE = `
vLeaf=aLeaf;
{ vec2 ip=vec2(0.);
  #ifdef USE_INSTANCING
  ip=instanceMatrix[3].xz;
  #endif
  float ph=dot(ip,vec2(.37,.23)), w=aLeaf.x, s=wxWind.z*opWind*${PLANT.sway.toFixed(2)};
  float sway=sin(wxWind.w*1.3+ph)*.6+sin(wxWind.w*2.9+ph*1.7)*.4;
  float flut=sin(wxWind.w*6.1+ph+position.x*2.3+position.z*1.9)*w;
  transformed.xz+=wxWind.xy*(w*(.35+.65*sway))*s+vec2(-wxWind.y,wxWind.x)*flut*s*.22;
  transformed.y+=flut*s*.28-w*w*s*.18; }
`;
function move(shader) {
  shader.uniforms.wxWind = WIND_U.wxWind; shader.uniforms.opWind = parkU.opWind;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + VS_DECL)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VS_MOVE);
}

const FS_DECL = 'varying vec4 vLeaf; uniform sampler2D opNoise; uniform vec3 opSun; float opBark=0.,opLit=0.;';
const FS_COLOUR = `
#include <map_fragment>
#ifdef OP_SCAN
// a photograph on an upright plane (src/tree_impostor.js): seen edge-on it is a smear, so it is left out
{ vec3 fn=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
  if(abs(dot(fn,normalize(vViewPosition)))<OP_SCAN) discard; }
#endif
opBark=step(.5,vLeaf.y);
if(opBark>.5){
  vec2 bq=vLeaf.zw;
  vec4 b1=texture2D(opNoise,vec2(bq.x*.9,bq.y*.11)), b2=texture2D(opNoise,bq*vec2(2.3,1.9));
  vec3 bark;
  if(vLeaf.y<1.5){                                   // palm: ring scars closing up the stem, fibre between
    float ring=fract(bq.y*7.5+b1.g*.35), scar=smoothstep(.0,.10,ring)*smoothstep(1.,.86,ring);
    bark=mix(vec3(.10,.085,.07),mix(vec3(.20,.175,.145),vec3(.27,.245,.215),b2.b),scar*(.55+.45*b1.r))*(.75+.45*b1.b);
  } else {                                           // tree: furrowed plates, lichen on the weather side
    float furrow=smoothstep(.30,.66,texture2D(opNoise,vec2(bq.x*.55,bq.y*.13)).g);
    bark=mix(vec3(.050,.042,.035),vec3(.145,.125,.105),furrow)*(.75+.5*b2.b);
    bark=mix(bark,vec3(.30,.32,.25),smoothstep(.66,.82,b1.r)*.45);
  }
  diffuseColor.rgb=bark*vColor.rgb; diffuseColor.a=1.;
}
`;
// Two-sided leaf light: a card whose shaded side faces the eye is lit through from behind.
const FS_NORMAL = `
#include <normal_fragment_maps>
if(opBark<.5){
  vec3 sunV=normalize((viewMatrix*vec4(opSun,0.)).xyz);
  float nl=dot(normal,sunV);
  if(nl<0.){ normal=normalize(normal-1.85*nl*sunV); diffuseColor.rgb*=vec3(1.02,1.10,.46)*.82; opLit=1.; }
}
`;
// Leaves are waxy, not mirrors: at roughness 0.42 with the full specular a crown seen toward the sun turned white
// (round 4 frames: mint-white trees along the whole promenade). LEAF_SPEC is the share of the specular kept.
export const LEAF_ROUGH = 0.6, LEAF_SPEC = 0.16;
const FS_ROUGH = `#include <roughnessmap_fragment>\nroughnessFactor=mix(${LEAF_ROUGH.toFixed(2)},.9,opBark);`;
// A scanned-tree plane takes no mirror light at all: a plane near edge-on to the eye reflected the sky as a pale wedge.
const FS_SPEC = `#include <lights_fragment_end>
#ifdef OP_SCAN
reflectedLight.directSpecular*=0.;reflectedLight.indirectSpecular*=0.;
#else
if(opBark<.5){reflectedLight.directSpecular*=${LEAF_SPEC.toFixed(2)};reflectedLight.indirectSpecular*=${LEAF_SPEC.toFixed(2)};}
#endif`;

const made = new Map();
// { leaf, depth }: the material and the depth material that casts the same moving, cut-out shadow.
// map: another picture than the painted leaf atlas (the scanned tree strip of src/tree_impostor.js).
export function plantMaterials(map = null) {
  if (made.has(map)) return made.get(map);
  const atlas = map || leafAtlas();
  const leaf = new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, alphaTest: PLANT.cut, side: THREE.DoubleSide, roughness: 0.5, metalness: 0 });
  const edge = leafEdge(leaf); // antialiased cut-out on the multisampled preset (src/leaf_edge.js)
  withAO(leaf, 'op-plant', (s) => {
    edge(s);
    s.uniforms.opNoise = parkU.opNoise; s.uniforms.opSun = parkU.opSun;
    move(s);
    s.vertexShader = s.vertexShader.replace(
      'vWPosAO = (modelMatrix * vec4(transformed, 1.0)).xyz;',
      '#ifdef USE_INSTANCING\nvWPosAO = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#else\nvWPosAO = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', '#include <clipping_planes_pars_fragment>\n' + FS_DECL)
      .replace('#include <map_fragment>', FS_COLOUR)
      .replace('#include <roughnessmap_fragment>', FS_ROUGH)
      .replace('#include <lights_fragment_end>', FS_SPEC)
      .replace('#include <normal_fragment_maps>', FS_NORMAL);
  });
  leaf.name = 'Headland planting';
  leaf.userData.mirrorCut = PLANT.cut;
  parkU.opNoise.value = parkNoise();
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: PLANT.cut, side: THREE.DoubleSide });
  depth.onBeforeCompile = move;
  depth.customProgramCacheKey = () => 'op-plant-depth';
  if (map) { leaf.name = 'Headland planting (scan)'; leaf.defines = { ...leaf.defines, OP_SCAN: SCAN_EDGE.toFixed(2) }; }
  made.set(map, { leaf, depth });
  return made.get(map);
}
