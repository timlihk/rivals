// The neighbouring loading berths are scenery. Crane fabrication follows a rail bogie, splayed portal,
// slew ring, machinery deck, A-frame and reeved luffing jib. Repeated steel stays in material batches.
import * as THREE from 'three';
import { mark } from './pier_marks.js';
import { fixture } from './pier_fabrication.js';
import { SHIP } from './pier_cargo.js';

function crane(b,M,x,z,yaw,k,green=false) {
  const f=fixture(b,x,.5,z,yaw,k), steel=M.steel, body=green?M.paint(.28,.37,.36):M.paint(.54,.34,.21);
  const enamel=M.paint(.46,.46,.40),glass=M.glass;
  for(const sx of [-1,1]) for(const sz of [-1,1]) {
    const px=sx*4.0,pz=sz*3.4;
    f.box(steel,px,.66,pz,1.15,1.2,2.6,.08);
    f.beam(body,[px,.85,pz],[sx*2.6,8.4,sz*2.2],.85,1.15);
    f.beam(body,[px,1.4,pz],[-sx*2.6,8.1,pz*.69],.24,.30);
    f.beam(body,[px,1.7,pz],[px*.66,8.1,-pz*.7],.26,.3);
  }
  f.box(body,0,8.37,0,7.4,1.1,6.4,.14); f.cylinder(steel,0,9.1,0,2.8,2.65,1);
  f.box(body,-1.2,10.0,0,11.0,.8,6.1,.08);
  f.box(enamel,-2.45,11.92,0,6.6,3.3,4.9,.16);
  f.box(steel,-3.1,13.63,0,5,.20,5.3);
  for(let i=0;i<11;i++) for(const s of [-1,1]) f.box(steel,-5.25+i*.23,11.93,s*2.47,.12,1.66,.07);
  f.rail(body,[-6.3,10.4,2.93],[4,10.4,2.93]);
  f.box(body,2.1,11.6,2.6,2.7,2.55,2.3,.12);
  f.box(glass,2.1,11.94,3.77,2.35,1.16,.05);
  f.box(glass,3.47,11.94,2.65,.04,1.16,1.77);
  for(const q of [-.7,0,.72]) f.box(body,2.1+q,11.96,3.81,.075,1.25,.07);
  // Four-chord boom, box lattice tapering into the sheave head.
  const sections=11;
  const chord=(j,sy,sz)=>{
    const t=j/sections, r=1.08*(1-.57*t);
    return [2.8+t*23.6,11.2+t*16.2+sy*r,sz*r];
  };
  for(const sz of [-1,1]) {
    f.beam(body,[-5.4,12.4,sz*1.85],[-2.6,21.6,sz*1.04],.34);
    f.beam(body,[2.1,11.7,sz*1.78],[-2.6,21.6,sz*1.04],.39);
    f.pipe(steel,[-2.6,21.55,sz*1.04],chord(sections-1,1,sz),.074);
    f.pipe(steel,[-2.6,21.25,sz*1.04],chord(sections-1,-1,sz),.052);
    for(let j=0;j<sections;j++){
      for(const sy of [-1,1]) f.beam(body,chord(j,sy,sz),chord(j+1,sy,sz),.18,.2);
      f.beam(body,chord(j,j%2?1:-1,sz),chord(j+1,j%2?-1:1,sz),.145);
      f.beam(body,chord(j,1,sz),chord(j,-1,sz),.112);
      f.beam(body,chord(j,1,sz),chord(j+1,1,-sz),.09);
    }
    f.pipe(steel,chord(sections,-1,sz),[26.4,9.3,sz*.39],.052);
  }
  f.box(steel,26.4,9.2,0,.7,.9,1.1,.08);
  f.beam(steel,[26.4,9.0,0],[26.2,8.36,0],.14);
  f.beam(steel,[26.2,8.36,0],[25.9,8.58,0],.12);
  // Diagonal service stair under the pivot and its landings.
  for(let i=0;i<19;i++) f.box(steel,-3.95+i*.12,1.5+i*.34,3.5-i*.17,.89,.10,.4);
  f.beam(body,[-4.4,2.5,3.5],[-2.1,8.6,.36],.085);
}

function ship(b,M) {
  const f=fixture(b,SHIP.x,-1.67,SHIP.z,SHIP.yaw), blue=M.paint(.19,.275,.30),oxide=M.paint(.33,.13,.08);
  const white=M.paint(.55,.56,.51),gray=M.steel;
  // Stations loft the sheer, the bulb of the bow and the transom at three draft levels.
  const stations=[[-28,3.2,3.6],[-26,5.1,3.3],[-20,5.8,3.1],[10,5.8,3.12],[18,5.1,3.48],[24,3.6,4.1],[29,.14,5.25]];
  function skin(a,c,lo,hi,s,material) {
    const point=(q,t)=>[q[0]-(1-t)*.95,q[2]*t-.24,s*q[1]*(.83+.17*t)];
    const pts=[point(a,lo),point(c,lo),point(c,hi),point(a,hi)];
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pts.flat(),3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));
    g.setIndex(s>0?[0,1,2,0,2,3]:[0,2,1,0,3,2]);g.computeVertexNormals();f.add(material,g);
  }
  for(let i=1;i<stations.length;i++) for(const s of [-1,1]){
    const a=stations[i-1],c=stations[i];
    skin(a,c,0,.26,s,oxide);skin(a,c,.26,1,s,blue);
    f.beam(white,[a[0],a[2]-.22,s*a[1]],[c[0],c[2]-.22,s*c[1]],.10,.12);
    // a half-round rubbing strake two thirds up the side
    const belt=(q)=>[q[0]-.32,q[2]*.66-.24,s*(q[1]*(.83+.17*.66)+.03)];
    f.beam(gray,belt(a),belt(c),.11,.16);
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute([a[0],a[2]-.26,0,c[0],c[2]-.26,0,c[0],c[2]-.26,s*c[1],a[0],a[2]-.26,s*a[1]],3));g.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));g.setIndex(s>0?[0,2,1,0,3,2]:[0,1,2,0,2,3]);g.computeVertexNormals();f.add(gray,g);
  }
  for(const [y,w,h,d] of [[4.18,9,2.7,9.4],[6.42,7.4,1.95,8.2],[8.35,7.7,1.85,9.55]]) {
    f.box(white,-17,y,0,w,h,d,.12);
    f.box(gray,-17,y+h/2+.07,0,w+.36,.16,d+.42,.04);
    for(let i=0;i<6;i++)for(const s of [-1,1]) f.box(M.glass,-17-w*.40+i*w*.16,y+.13,s*(d*.5+.035),w*.105,.75,.085,.035);
    for(let i=0;i<5;i++) f.box(M.glass,-17+w/2+.03,y+.13,(i-2)*1.6,.08,.75,1.24,.03);
  }
  f.cylinder(oxide,-23,6.8,0,.98,1.35,6.3); f.cylinder(gray,-23,10.0,0,1.01,1.04,.76);
  f.pipe(white,[-17,9.4,0],[-17,15.3,0],.13);
  for(const h of [11.9,13.9])f.beam(gray,[-17,h,-1.8],[-17,h,1.8],.11);
  for(const x of [-6,2.2,10.5]) {
    f.box(oxide,x,3.38,0,7.1,.72,8.5,.10);
    for(let j=-3;j<=3;j++) f.box(blue,x+j,3.81,0,.10,.14,8.4);
  }
  for(const x of [-11.2,16.1]){
    f.cylinder(white,x,7.4,0,.22,.35,8.6);
    f.beam(enamelColor(M),[x,4.1,0],[x+7.4,9.5,-2.1],.31,.34);
    f.pipe(gray,[x,11.7,0],[x+7.4,9.5,-2.1],.052);
    f.pipe(gray,[x+7.4,9.5,-2.1],[x+7.4,4.6,-2.1],.03);
    f.wire(gray,[x,11.6,0],[x-7.6,3.3,4.25],.27,.04);
  }
  for(const s of [-1,1]){
    f.rail(white,[-23,3.08,s*5.2],[14,3.08,s*5.2]);
    for(const y of [5.6,7.5]) {
      f.box(white,-17,y,s*4.44,8.7,.13,1.79);
      f.rail(white,[-21.2,y+.08,s*5.15],[-12.8,y+.08,s*5.15]);
    }
    // Bridge wing, dark continuous pilothouse glazing behind individually angled mullions.
    f.box(blue,-17,8.62,s*4.795,7.52,.97,.09,.016);
    for(let i=0;i<8;i++)f.box(white,-20.64+i*1.04,8.63,s*4.86,.09,1.07,.07);
    f.box(white,-17,9.38,s*4.82,8.11,.14,.71,.035);
    f.rail(white,[-21.2,9.38,s*4.55],[-13.1,9.38,s*4.55]);
    for(let i=0;i<12;i++){
      const x=-18+i*2.35;
      f.box(gray,x,2.69,s*5.79,.52,.245,.065,.09);
    }
    mark(f,'name',5.1,1.98,s*5.825,6.12,.77,s<0?Math.PI:0);
    for(const x of [-20,11])for(let j=0;j<5;j++){const hz=(x<0?5.8:5.71)*(.83+.17*(.67+j*.22)/3.12);f.box(white,x+(j%2)*.13,.43+j*.22,s*(hz+.02),.22,.07,.13);}
    for(const xx of [-24,-10.9,15.2]){
      const fz=xx<-22?5.2:xx>12?5.05:5.82;
      f.add(M.rubber,new THREE.TorusGeometry(.52,.19,8,18).translate(xx,1.72,s*fz));
    }
  }
  f.cylinder(white,-16,10.37,-2.4,.50,.55,2.0);
  f.add(white,new THREE.SphereGeometry(.61,12,10).translate(-16,11.34,-2.4));
  f.box(white,-17.1,14.0,0,2.0,.14,.36,.03);
  f.wire(gray,[-17,15.3,0],[-11.2,11.55,0],.38,.029);
  f.wire(gray,[-11.2,11.55,0],[16.1,11.55,0],.65,.029);
  // Hatch coamings and lashings pick out the long, shallow working deck.
  for(let i=0;i<8;i++)for(const s of [-1,1]){
    const x=-9.2+i*3.4;
    f.box(white,x,3.35,s*4.9,.28,.42,.32,.055);
    f.pipe(gray,[x,3.56,s*4.88],[x+.71,3.82,s*4.12],.035);
  }
  f.box(blue,-28,.98,0,.12,2.1,5.25,.04);
  // freeing ports under the bulwark (each weeps rust down the plating) and the lines that hold her alongside
  for(let i=0;i<9;i++)for(const s of [-1,1]) f.box(M.rubber,-19+i*3.5,2.62,s*5.745,.34,.085,.03);
  mooring(b,M);
}
const enamelColor=M=>M.paint(.59,.55,.39);

// Four mooring lines from the freighter's bitts over the water to the pier's pile heads: head and stern lines
// and two springs, each with its own sag, and a pair of bitts on the ship for each. Visual only.
function mooring(b,M) {
  const f=fixture(b,0,0,0), rope=M.paint(.30,.26,.20), iron=M.steel, c=Math.cos(SHIP.yaw), sn=Math.sin(SHIP.yaw);
  const onShip=(lx,lz,y)=>[SHIP.x+lx*c+lz*sn,y,SHIP.z-lx*sn+lz*c];
  for(const [lx,lz,px,sag] of [[-25.5,4.6,-30,.55],[-21,5.2,-6,.9],[13,5.0,0,.8],[22.5,3.9,30,.5]]) {
    const bitt=onShip(lx,lz,1.52);
    for(const d of [-.22,.22]) f.cylinder(iron,bitt[0]+d,1.62,bitt[2],.075,.09,.42,8);
    f.box(iron,bitt[0],1.44,bitt[2],.74,.06,.3,.01);
    f.wire(rope,[bitt[0],1.66,bitt[2]],[px,.74,-22.7],sag,.034);
    f.cylinder(rope,px,.66,-22.7,.245,.245,.11,10);
  }
}

function quay(b,M,x,z,yaw,length) {
  const f=fixture(b,x,0,z,yaw);
  f.box(M.wall,0,-.56,0,17,2.2,length,.13);
  for(let j=-length/2+3;j<length/2;j+=6.6) {
    f.box(M.rubber,-8.55,-.29,j,.38,1.74,.78,.09);
    f.box(M.steel,-8.1,.69,j,.56,.26,.57,.06);
  }
  for(const dx of [-4,4]) f.box(M.steel,dx,.57,0,.15,.085,length);
}

function silos(b,near) {
  const M=near.as('far'), f=fixture(b,98,0,6,-.17),zinc=M.paint(.55,.58,.55),slate=M.paint(.29,.32,.32);
  f.box(M.wall,0,-.2,0,48,2.1,147);
  for(let i=0;i<7;i++){
    const z=-53+i*16,h=8+(i%3)*2;
    f.cylinder(zinc,0,h/2,z,6.4,6.4,h,24);
    f.cylinder(zinc,0,h+.78,z,1.25,6.5,1.56,24);
    for(let j=0;j<4;j++)f.cylinder(slate,0,1.3+j*(h-1.5)/3,z,6.44,6.44,.085,24);
    f.pipe(slate,[-6.42,1,z],[-6.42,h,z],.105);
    f.pipe(zinc,[-6.55,h,z],[-6.55,h,z+7],.15);
  }
  for(const x of [-16,-13])f.pipe(slate,[x,4,-54],[x,4,55],.24);
  for(let z=-50;z<60;z+=10)f.box(slate,-14.5,2.2,z,.23,4.4,.23);
}

export function harbourBackdrop(b,M) {
  quay(b,M,54,0,0,82); quay(b,M,-66,4,Math.PI,94);
  crane(b,M,54,1,-2.54,1.03);
  crane(b,M,-65,22,.45,1.18,true);
  crane(b,M,57,-32,2.85,.80,true);
  ship(b,M); silos(b,M);
  // Seaward maintenance shed with sawtooth roof vents and pole luminaires.
  const far=M.as('far'), f=fixture(b,-56,0,-64,.22), cladding=far.corr(.27,.33,.34),trim=M.steel;
  f.box(M.wall,0,-.53,0,65,2.1,25);
  for(let j=-2;j<=2;j++) {
    const x=j*11.4;
    f.box(cladding,x,4.9,0,11.35,8.8,13.4);
    f.beam(trim,[x-5.8,9.3,0],[x+5.8,11.5,0],13.8,.23);
    f.box(M.glass,x+5.49,10.15,0,.15,1.6,12.9);
    f.box(trim,x,3.5,6.78,7.8,5.8,.14);
    for(let i=0;i<5;i++)f.box(M.glass,x-4+i*2,8.0,6.74,1.65,.9,.08);
  }
}
