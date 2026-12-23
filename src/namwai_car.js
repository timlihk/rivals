// Nam Wai's parked cars: the shared vehicle kit, drawn through this map's own copy of its materials so the
// paint can differ here without touching the kit. The kit caches its materials per material library, so a
// library object of our own (inheriting everything from M) gets a separate set; only its paint is extended.
import { vehicleMaterials } from './vehicle_paint.js';
import { withAO } from './materials.js';

// Pale paint reads flat under the kit's coat (a 4 % mirror over a white base): the coat is made stronger on
// light colours, and faces that turn towards the ground are darkened as the road would shade them.
const UNDER = `{vec3 nwn=normalize((vec4(nonPerturbedNormal,0.)*viewMatrix).xyz);
diffuseColor.rgb*=mix(.30,1.,smoothstep(-.8,.02,nwn.y))*mix(.84,1.,smoothstep(0.,.55,nwn.y));}
`;
const COAT = `
#ifdef USE_CLEARCOAT
material.clearcoatF0=mix(material.clearcoatF0,vec3(.12),smoothstep(.22,.55,dot(diffuseColor.rgb,vec3(.333))));
#endif
`;
const libs = new WeakMap();
export function nwCarLib(M) {
  let lib = libs.get(M);
  if (!lib) {
    lib = Object.create(M);
    withAO(vehicleMaterials(lib).paint, 'veh-paint-nw', (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', UNDER + '#include <lights_physical_fragment>' + COAT);
    });
    libs.set(M, lib);
  }
  return lib;
}
