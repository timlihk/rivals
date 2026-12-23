// Masonry and ironwork sit outside the window glass, whose breakable plane is fixed.
// Make the thickness visible at oblique angles. All dimensions are metres.
import * as THREE from 'three';
import { wallFace } from './town_shapes.js';

// near: false for the fronts beyond the play area, which keep the jambs, head and sill only.
export function windowSurround(F, M, y, seed, near = true) {
  const depth = .14;
  for (const side of [-1,1]) {
    F.box(M.dressed, side*.604, y, depth*.43, .16, 1.58, depth);
    if (near) F.box(M.stone, side*.672, y, .045, .045, 1.64, .085);
  }
  F.box(M.dressed, 0, y+.79, .08, 1.48, .18, .21);
  if (near) F.box(M.dressed, 0, y+.90, .12, 1.56, .052, .29);
  F.box(M.dressed, 0, y-.77, .13, 1.50, .13, .36);
  if (near && seed%3 === 0) {
    for (const u of [-.43,.43]) {
      F.box(M.stone,u,y-.88,.087,.13,.17,.19);
      F.box(M.dressed,u,y-.967,.06,.104,.052,.12);
    }
  }
}

// A shallow wrought guard with alternating S-bends on a corbelled stone ledge.
export function flowerRail(F, M, y) {
  F.box(M.dressed,0,y-.08,.23,1.75,.12,.51);
  F.rod(M.iron,[-.82,y+.54,.43],[.82,y+.54,.43],.022);
  F.rod(M.iron,[-.82,y+.04,.42],[.82,y+.04,.42],.014);
  for (const side of [-1,1]) {
    F.rod(M.iron,[side*.82,y+.54,.02],[side*.82,y+.54,.43],.018);
    F.box(M.stone,side*.58,y-.19,.14,.15,.21,.30);
  }
  for(let i=-4;i<=4;i++) {
    const u=i*.197;
    const curve=new THREE.CatmullRomCurve3([[u,.03,.415],[u,.14,.48],[u,.28,.50],[u,.42,.434],[u,.54,.43]]
      .map(([x,h,z])=>new THREE.Vector3(x,y+h,z)));
    F.add(M.iron,new THREE.TubeGeometry(curve,4,.012,3,false));
  }
}

export function eaveDrain(b,M,x,z,w,d,h) {
  for(const s of [-1,1]) {
    const edge=z+s*(d/2+.29);
    const F=wallFace(b,s>0?'+z':'-z',edge,x);
    // Longitudinal half-round zinc gutter with rolled outer lip and iron hangers.
    const trough=new THREE.CylinderGeometry(.087,.087,w+.36,6,1,true,Math.PI,Math.PI)
      .rotateZ(Math.PI/2);
    F.add(M.iron,trough,0,h-.09,0);
    F.rod(M.bronze,[-w/2-.18,h-.085,.085],[w/2+.18,h-.085,.085],.012);
    for(let u=-w/2+.4;u<w/2;u+=1.08) F.box(M.iron,u,h-.15,-.025,.032,.083,.22);
    const end=w/2-.24;
    F.rod(M.iron,[end,h-.13,0],[end,h-.41,-.2],.056);
    F.rod(M.iron,[end,h-.41,-.2],[end,.31,-.2],.055);
    for(let y=.64;y<h-.5;y+=2.0) F.box(M.bronze,end,y,-.22,.12,.037,.13);
  }
}
