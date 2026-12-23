// Continuous wet ground, shared by any map whose ground shader has a world-space water field.
// The field is a smooth scalar in "level" units (about .06 per metre of ground): below 0 water stands, then a
// soaked band, a damp halo and merely wet stone. A map supplies the field; this file turns it into bands,
// roughness and the planar mirror read with a blur that follows the roughness.
//   bands:   wetBands(field) -> x standing water, y soaked (10-30 cm), z damp halo (about a metre)
//   mirror:  reflectWetGround(shader, { wet, taps }) replaces the sharp planar reflection of
//            src/surface_reflection.js; the mirror target must carry mipmaps (src/pier_mirrors.js).
// To turn it on for another map: give its ground shader a field, call wetBands, set roughness from wetRough,
// and hook reflectWetGround on its ground material with that map's mirror (see src/pier_materials.js).
import * as THREE from 'three';
import { mirrorUniforms } from './surface_reflection.js';

export const WET = Object.freeze({
  soak: .040, halo: .16,          // widths of the soaked band and the damp halo, in field units
  rough: [.68, .42, .14, .05],     // wet stone, damp halo, soaked band, standing water
  mirror: [.10, .42, .88, 1],      // how much of the planar mirror each band shows
  lod: 8.5,                        // mirror mip level per unit of roughness
  stretch: .11,                    // vertical smear of the mirror per unit of roughness (fraction of the screen)
});
const f = (n) => n.toFixed(3);
export const wetU = { wetFx: { value: new THREE.Vector2(1, 1) } }; // x mirror taps, y rain rings (0 / 1)

export const wetGround = `
vec3 wetBands(float field,float aa,float grain){
  float e=max(.0035,aa*.05);
  float pool=1.-smoothstep(-e,e,field);
  float soak=1.-smoothstep(0.,${f(WET.soak)}*(.6+.8*grain),field);
  float damp=1.-smoothstep(${f(WET.soak * .5)},${f(WET.halo)}*(.7+.6*grain),field);
  return vec3(pool,soak,damp);
}
float wetRough(vec3 b,float base){
  float r=mix(base,${f(WET.rough[1])},b.z);
  r=mix(r,${f(WET.rough[2])},b.y);
  return mix(r,${f(WET.rough[3])},b.x);
}
float wetMirror(vec3 b){
  return max(max(b.x,b.y*${f(WET.mirror[2])}),max(b.z*${f(WET.mirror[1])},${f(WET.mirror[0])}));
}`;

// The planar mirror on wet ground: one mip-blurred tap, displaced by the surface normal and smeared along the
// screen's vertical in proportion to the roughness; the desktop tier averages three such taps.
export function reflectWetGround(s, { wet = 'pierWet', map = 'pierReflection', matrix = 'pierMatrix' } = {}) {
  Object.assign(s.uniforms, mirrorUniforms, wetU);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float pierMirrors,puddleActors; uniform sampler2D pierReflection,seaReflection; uniform mat4 pierMatrix,seaMatrix; uniform vec2 wetFx;')
    .replace('#include <opaque_fragment>', `
        if(pierMirrors>.5 && ${wet}>.004) {
          vec4 sc=${matrix}*vec4(vWPosAO,1.);
          vec3 nW=normalize(inverseTransformDirection(normal,viewMatrix));
          vec3 axis=normalize(vWPosAO-cameraPosition);
          vec2 bend=vec2(dot(nW,(vec4(1.,0.,0.,0.)*viewMatrix).xyz),dot(nW.xz,axis.xz));
          float wr=roughnessFactor, lod=.55+wr*${f(WET.lod)}; // never the bare top level: its texels show at this magnification
          vec2 uv0=sc.xy/sc.w+bend*vec2(.014,.014+.30*wr);
          float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
          vec4 bounce=vec4(0.);
          for(int i=0;i<3;i++){
            if(float(i)>=wetFx.x)break;
            float t=(float(i)+ign)/wetFx.x-.5;
            bounce+=textureLod(${map},clamp(uv0+vec2(0.,t*wr*${f(WET.stretch)}),.001,.999),lod);
          }
          bounce/=wetFx.x;
          float fres=.035+.965*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.);
          outgoingLight+=${wet}*.94*(bounce.rgb*fres-reflectedLight.indirectSpecular*clamp(bounce.a,0.,1.));
        }
        #include <opaque_fragment>`);
}
