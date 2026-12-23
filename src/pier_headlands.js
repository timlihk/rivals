// Strata in silhouette across the estuary. Different azimuth profiles and fog hues separate the
// wooded headland, its distant ridge, and the air between the freighter and the opposite shore.
import * as THREE from 'three';
export function headlands(b) {
  for(let layer=0;layer<2;layer++){
    const pos=[],uv=[],idx=[],n=940,r=layer?246:193;
    for(let i=0;i<=n;i++){
      const a=i/n*Math.PI*2,c=Math.cos(a),s=Math.sin(a);
      const north=(1-s)*.5,west=(1-c)*.5;
      const bays=.5+.5*Math.sin(3*a+layer*1.4+.8);
      const shoulder=(.21+.63*north+.44*west)*(.34+.66*bays);
      const h=.85+shoulder*(13+4*Math.sin(5*a+layer)+4*Math.sin(11*a+layer*2)+2*Math.sin(23*a+layer)+1.05*Math.sin(63*a)+.39*Math.cos(139*a))*(layer?1.24:.86)+.17*Math.sin(325*a+4*Math.cos(a*73))+.11*Math.cos(181*a+2*Math.sin(17*a));
      pos.push(c*r,-3,s*r,c*r,h,s*r); uv.push(i/n,0,i/n,1);
      if(i<n){const k=i*2;idx.push(k,k+2,k+1,k+2,k+3,k+1);}
    }
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
    const mat=maritimeHaze[layer];b.add(mat,g);
  }
}
const maritimeHaze=[0x445762,0x657580].map(color=>{
  const m=new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide,fog:true});
  m.onBeforeCompile=s=>{
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 ridge;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nridge=position;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 ridge;')
      .replace('#include <fog_fragment>',`#ifdef USE_FOG
        float f=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth*.38);
        vec3 linearHaze=fogColor*vec3(.78,.85,.91);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,linearHaze,f*(.92-.16*smoothstep(1.,23.,ridge.y)));
      #endif`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        // Spurs and gullies fall from the skyline, woods break into clumps, and the shore is a pale strip of rock.
        float az=atan(ridge.z,ridge.x), fold=sin(az*93.+1.7*sin(az*31.)+ridge.y*.16)*.5+.5;
        float clump=sin(az*611.+ridge.y*1.9)*sin(az*377.-ridge.y*2.7);
        float lit=.5+.5*cos(az-.37+fold*.9);
        diffuseColor.rgb*=(.72+.30*fold+.07*clump)*mix(vec3(.86,.93,1.06),vec3(1.20,1.06,.88),lit*fold);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.50,.47),(1.-smoothstep(.2,1.5,ridge.y))*.55);`);
  };
  m.userData.noShadow=m.userData.noAOMesh=true;
  return m;
});
