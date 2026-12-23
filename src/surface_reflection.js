// HDR planar radiance replaces the environment specular only where the reflected scene covers the plane.
import * as THREE from 'three';
export const waterBend = .028;
export const mirrorUniforms = {
  puddleActors:{value:0}, pierMirrors:{value:0}, pierReflection:{value:null}, pierMatrix:{value:new THREE.Matrix4()},
  seaReflection:{value:null}, seaMatrix:{value:new THREE.Matrix4()},
};
export function reflectSurface(s, sea, wet, puddles=false) {
  Object.assign(s.uniforms,mirrorUniforms);
  const enabled=puddles?'puddleActors>.5 && wxPuddleWet>.001 && abs(vWPosAO.y)<.025':'pierMirrors>.5';
  s.fragmentShader=s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float pierMirrors,puddleActors; uniform sampler2D pierReflection,seaReflection; uniform mat4 pierMatrix,seaMatrix;');
  const matrix=sea?'seaMatrix':'pierMatrix', tex=sea?'seaReflection':'pierReflection';
  s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>', `
        if(${enabled}) {
          vec4 sc=${matrix}*vec4(vWPosAO,1.);
          vec3 nW=normalize(inverseTransformDirection(normal,viewMatrix));
          vec3 axis=normalize(vWPosAO-cameraPosition);vec2 bend=vec2(dot(nW,(vec4(1.,0.,0.,0.)*viewMatrix).xyz),dot(nW.xz,axis.xz));
          vec2 mirrorUV=sc.xy/sc.w+bend*${sea?waterBend:'.014'};
          vec4 bounce=texture2D(${tex},clamp(mirrorUV,.001,.999));
          float fres=.035+.965*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.);
          float mask=${wet}*clamp(bounce.a,0.,1.)*${sea?'1.0':'.94'};
          outgoingLight=mix(outgoingLight,outgoingLight-reflectedLight.indirectSpecular + bounce.rgb*fres,mask);
        }
        #include <opaque_fragment>`);
}
