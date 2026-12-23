// A folded length of webbing on the existing sling points. Both ends stay
// pinned. Only the hanging section follows the visual recoil and carry motion.
import * as THREE from 'three';
import { FP_SLINGS } from './viewmodel_config.js';

const material = new THREE.MeshStandardMaterial({ color: 0x575446, roughness: .92, side: THREE.DoubleSide });
material.name = 'Woven sling';
material.onBeforeCompile = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 webUv;')
    .replace('#include <uv_vertex>','#include <uv_vertex>\nwebUv=uv;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 webUv;')
    .replace('#include <map_fragment>',`#include <map_fragment>
      vec2 yarn=webUv*vec2(22.,480.);
      float fade=1.-smoothstep(.22,.72,length(fwidth(yarn)));
      float rib=cos(6.283*yarn.y+sin(3.142*yarn.x));
      float hem=abs(abs(webUv.x-.5)-.39);
      float selvedge=exp(-hem*98.);
      diffuseColor.rgb*=.9+.21*rib*fade-.35*selvedge;
      diffuseColor.rgb+=vec3(.026,.024,.019)*selvedge*smoothstep(-.3,.6,sin(webUv.y*770.));`);
};

export function addSling(model, id) {
  const config = FP_SLINGS[id];
  if (!config) return;
  const [front,rear,sag] = config;
  const pos = [], uv = [], idx = [], spans = 20;
  for (let i=0; i<=spans; i++) {
    const t=i/spans, loose=4*t*(1-t);
    const x=front[0]+(rear[0]-front[0])*t-.025*loose;
    const y=front[1]+(rear[1]-front[1])*t-sag*loose;
    const z=front[2]+(rear[2]-front[2])*t;
    const twist=.2+.9*Math.sin(t*Math.PI*1.6);
    for (const side of [-1,1]) {
      const w=side*(.004+.0045*loose);
      pos.push(x+w*Math.cos(twist), y+w*Math.sin(twist), z);
      uv.push((side+1)/2,t);
    }
    if (i<spans) {
      const a=2*i;
      idx.push(a,a+2,a+1,a+1,a+2,a+3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); geo.setIndex(idx); geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo,material);
  mesh.name = 'webbing'; mesh.userData.rest = pos; mesh.userData.noGrip = true;
  model.group.add(mesh); model.parts.sling = mesh;
}

export function swingSling(mesh, target, dt) {
  if (!mesh) return;
  const data=mesh.userData, last=data.swing || 0;
  const next=last+(target-last)*(-Math.expm1(-dt*9));
  if (Math.abs(next-last)<.00003) return;
  data.swing=next;
  const p=mesh.geometry.attributes.position;
  for (let i=0;i<p.count;i++) {
    const t=(i>>1)/((p.count>>1)-1);
    p.setX(i,data.rest[3*i]+next*4*t*(1-t));
  }
  p.needsUpdate=true;
}
