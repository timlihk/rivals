// A surviving overhead cableway. The two bent frames stand on dolphins outside the playing deck.
// Rail girders, stiffeners, trolley and festoon are above all playable surfaces.
import * as THREE from 'three';
import { fixture } from './pier_fabrication.js';
import { registryOf } from './destruct_registry.js';

const hot=new THREE.MeshStandardMaterial({ color:0xd8cfb6, emissive:new THREE.Color(3.2,2.2,1.25), roughness:.38 });
export function loadingRunway(b,M) {
  const f=fixture(b,1.7,0,0), steel=M.paint(.25,.29,.30), dark=M.steel, cream=M.paint(.46,.46,.40);
  for(const s of [-1,1]){
    const z=s*25.5;
    for(const sx of [-1,1]){
      const x=sx*3.35, headX=sx*1.70;
      f.cylinder(M.wall,x,-.86,z,.71,.81,2.95);
      f.box(dark,x,.63,z,1.4,.14,1.4);
      f.beam(steel,[x,.7,z],[headX,9.3,z],.55,.7);
      f.beam(steel,[x,3.8,z],[0,8.8,z],.21,.24);
      // bolted splices in each leg, a gusset where the knee brace lands, and stiffeners under the head
      for(const t of [.3,.62]){
        const at=(k)=>[x+(headX-x)*k,.7+8.6*k,z];
        f.beam(dark,at(t-.012),at(t+.012),.69,.84);
        for(const d of [-.06,.06]) f.beam(dark,at(t+d-.004),at(t+d+.004),.60,.75);
      }
      f.box(dark,x*.80,3.95,z,.62,.7,.29,.02);
      f.box(dark,x,.92,z,.04,.46,1.2); f.box(dark,x,.92,z,1.2,.46,.04);
    }
    f.box(steel,0,9.25,z,5.45,.76,1.8,.065);
    f.box(cream,0,8.74,z,5.0,.26,2.1);
    f.rail(dark,[-2.6,9.55,z+.82],[2.6,9.55,z+.82]);
  }
  for(const s of [-1,1]){
    const x=s*1.79;
    f.box(steel,x,10.16,0,.12,1.6,53);
    for(const h of [9.39,10.97])f.box(steel,x,h,0,.46,.14,53.2,.016);
    for(let z=-25;z<=25;z+=2.5) {
      f.box(dark,x,10.18,z,.38,1.53,.085);
      f.beam(steel,[x,9.49,z],[x,10.86,z+2.35],.12,.15);
    }
    for(let i=0;i<7;i++)f.box(dark,x- .32,11.11,-22+i*7.1,.2,.19,6.85);
  }
  for(let z=-24;z<=24;z+=4){
    f.beam(steel,[-1.79,9.45,z],[1.79,9.45,z],.26,.29);
    f.beam(dark,[-1.77,9.45,z],[1.77,9.45,z+3.8],.11);
  }
  // Machine house, enclosed drive and the warm opal task lights along its service walk.
  f.box(dark,0,11.26,-5,4.55,.39,4.8,.08);
  f.box(cream,-.48,12.29,-5.4,2.85,1.85,3.0,.12);
  f.box(steel,-.48,13.24,-5.4,3.2,.16,3.36,.045);
  for(const side of [-1,1])for(let i=0;i<7;i++)f.box(dark,-1.55+i*.32,12.3,-5.4+side*1.51,.135,1.14,.035);
  f.box(dark,2.04,10.03,-5.6,1.67,2.55,1.98,.14);
  f.box(M.glass,2.92,10.27,-5.6,.035,1.47,1.72,.025);
  f.box(M.glass,2.05,10.27,-4.59,1.36,1.47,.04);
  for(let j=0;j<5;j++)f.wire(M.rubber,[-2.07,9.49,-5-j*2.65],[-2.07,9.49,-7.65-j*2.65],.97,.048);
  const reg = registryOf(b);
  for(const z of [-18,-6,6,18]){
    f.box(dark,-1.8,9.16,z,.74,.27,1.0,.08);
    const drawHot = () => f.box(hot,-1.8,9.00,z,.62,.07,.84,.03);
    if (reg) reg.decor('lampFit', reg.capture(drawHot)); else drawHot();
  }
}
