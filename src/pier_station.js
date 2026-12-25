// Weatherboard ticket/line huts and paint marks specific to the four original hut footprints.
import * as THREE from 'three';
import { fixture } from './pier_fabrication.js';
import { mark } from './pier_marks.js';
import { boxGeo } from './geo.js';
import { SURFACE } from './config_surface.js';

// A weatherboard: its lower edge stands LAP proud of the wall (ox / oz: which way is out), so each board
// overlaps the one below and its lip catches the low sun and shades the board under it.
const LAP=.022;
function lapBoard(w,h,d,ox,oz){
  const g=boxGeo(w,h,d,0,0,0,0,true), pos=g.attributes.position;
  for(let k=0;k<pos.count;k++) if(pos.getY(k)<0){ pos.setX(k,pos.getX(k)+ox*LAP); pos.setZ(k,pos.getZ(k)+oz*LAP); }
  g.computeVertexNormals();
  return g;
}
const lamp=new THREE.MeshBasicMaterial({color:new THREE.Color(1.05,.50,.14)});
function hut(b,M,x,z,w,d,h,ry,id) {
  const f=fixture(b,x,0,z,ry), zinc=M.paint(.25,.29,.30),cream=M.paint(.46,.46,.40);
  const side=id%2?M.paint(.25,.32,.31):M.paint(.28,.29,.27);
  // lapped boards on the desktop tiers only (their 2 cm lips alias in a small shadow map); flat ones elsewhere
  const tone=id%2?[.25,.32,.31]:[.28,.29,.27], lapped=M.as('fine').paint(...tone), flat=M.as('lite').paint(...tone);
  // Gable cladding closes the open end of the original pitched roof.
  for(const s of [-1,1]) {
    // Gable boards run up to the rake: overlap slightly so zero daylight slits show between planks.
    const L = SURFACE.lightSeal;
    for(let i=0;i<12;i++){
      const zz=d*((i+.5)/12-.5), bw=d/12+L.pierGableOver, g=boxGeo(.055,.6,bw,0,0,0,0,true), pos=g.attributes.position;
      for(let k=0;k<pos.count;k++) pos.setY(k,pos.getY(k)>0 ? h+L.pierGableRise*(1-Math.abs(zz+pos.getZ(k))/(d*.5))+.03 : h-.03);
      f.add(side,g.translate(s*w*.5,0,zz));
    }
    // Weatherboards on the door wall and the back wall, cut round the door, with a painted frame.
    const face=s*(w*.5+.016), door=s>0, jamb=.475+.05;
    for(let j=0;j<12;j++){
      const y=(j+.5)*h/12, open=door && y<h-.4;
      for(const [z0,z1] of open ? [[-d*.5,-jamb],[jamb,d*.5]] : [[-d*.5,d*.5]]) { f.add(lapped,lapBoard(.045,h/12-.004,z1-z0,s,0).translate(face,y,(z0+z1)/2)); f.box(flat,face,y,(z0+z1)/2,.045,h/12-.010,z1-z0); }
    }
    if(door){
      for(const k of [-1,1]) f.box(cream,face+.012,(h-.4)/2,k*jamb,.07,h-.4,.085);
      f.box(cream,face+.012,h-.36,0,.07,.085,jamb*2+.085);
      f.box(zinc,face+.03,h-.27,0,.16,.03,jamb*2+.3);
    }
    const end=s*(d*.5+.016);
    for(let j=0;j<12;j++){ f.add(lapped,lapBoard(w+.048,h/12-.004,.045,0,s).translate(0,(j+.5)*h/12,end)); f.box(flat,0,(j+.5)*h/12,end,w+.048,h/12-.010,.045,.006); }
    f.box(cream,0,h+.017,end,w+.23,.115,.16);
    for(const i of [-1,1])f.box(cream,i*(w*.5-.025),h*.5,end+s*.012,.097,h,.105);
    // corner boards on the two other faces too: they cover the stepped ends of the lapped boards
    for(const i of [-1,1])f.box(cream,s*(w*.5+.034),h*.5,i*(d*.5-.012),.075,h,.097);
    f.box(zinc,-w*.29,1.51,end+s*.032,w*.32,.78,.055,.022);
    f.box(M.glass,-w*.29,1.51,end+s*.068,w*.28,.64,.024);
    f.box(zinc,-w*.29,1.51,end+s*.084,.026,.66,.016);
    f.box(zinc,-w*.29,1.50,end+s*.084,w*.28,.024,.016);
    f.box(zinc,-w*.29,1.10,end+s*.068,w*.35,.064,.18,.014);
    f.box(zinc,w*.22,1.68,end+s*.052,.95,.49,.08,.015);
    mark(f,'name',w*.22,1.68,end+s*.099,.80,.16,s<0?Math.PI:0);
    f.pipe(zinc,[w*.42,.24,end+s*.16],[w*.42,h-.04,end+s*.16],.046);
    f.box(zinc,w*.37,.79,end+s*.11,.36,.51,.17,.045);
    f.box(lamp,w*.38,.85,end+s*.201,.035,.04,.012);
  }
  f.box(zinc,.06,h+.62,0,w+.48,.085,.14,.016);
  // Shallow interior shelf & electrical cabinet flush against the back wall (visible through the open door).
  const bx=-w*.5+.23;
  f.box(zinc,bx,.82,0,.26,.04,d*.56);
  f.box(cream,bx,.40,0,.22,.80,d*.50);
  f.box(zinc,-w*.5+.14,1.48,-.28,.08,.44,.34);
}
export function stationDetails(b,M) {
  let id=0;
  for(const s of [1,-1]){
    hut(b,M,-24.5*s,-16.5*s,3.4,2.8,2.4,s>0?0:Math.PI,id++);
    hut(b,M,-22*s,17*s,3,2.6,2.3,s>0?Math.PI/2:-Math.PI/2,id++);
  }
  const f=fixture(b,1.7,0,0);
  for(const s of [-1,1]){
    f.box(M.paint(.59,.55,.39),s*1.93,10.17,2.6,.055,1.04,4.8,.018);
    mark(f,'name',s*1.966,10.23,2.6,4.31,.57,s*Math.PI/2,false,true);
    for(const z of [-19,-7,9,20])mark(f,'berth',s*1.873,10.1,z,.69,.75,s*Math.PI/2);
  }
}
