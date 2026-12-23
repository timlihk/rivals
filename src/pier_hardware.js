// Small castings on the original Pier props. All pieces join the existing
// material batches. The original prefab continues to own its collider.
import * as THREE from 'three';
import { fixture } from './pier_fabrication.js';

export function mooringBase(b, M, x, z) {
  const f = fixture(b, x, 0, z);
  const iron = M.steel, rubbed = M.paint(.38,.355,.30);
  f.box(iron,0,.024,0,.38,.045,.38,.018);
  f.cylinder(iron,0,.079,0,.155,.197,.084,24);
  for (const dx of [-.145,.145]) for (const dz of [-.145,.145]) {
    f.cylinder(rubbed,dx,.049,dz,.025,.026,.016,16);
    f.cylinder(iron,dx,.061,dz,.018,.019,.021,6);
  }
  f.cylinder(rubbed,0,.535,0,.195,.201,.013,28);
}

export function drumLid(b, M, x, y, z, yaw, paint) {
  const f = fixture(b,x,y,z,yaw), iron = M.steel;
  f.cylinder(paint,0,.873,0,.278,.278,.009,28);
  for (const [dx,dz,r] of [[.14,.072,.038],[-.14,-.09,.022]]) {
    f.cylinder(iron,dx,.88,dz,r*1.18,r*1.18,.007,18);
    f.cylinder(paint,dx,.886,dz,r,r,.010,8);
    f.box(iron,dx,.892,dz,r*.97,.002,.005);
  }
}

export function cableReel(b, M, x, z, axis) {
  const f = fixture(b,x,0,z,axis==='z'?Math.PI/2:0), iron=M.steel;
  // Windings sit between the timber flanges. Short fittings on the face catch
  // light against the end grain, including the hex nuts on the through rods.
  for(let i=0;i<6;i++) f.pipe(M.rubber,[0,.62,-.236+i*.084],[0,.62,-.164+i*.084],.43+(i%3)*.004,20);
  for(const s of [-1,1]){
    f.pipe(iron,[0,.62,.31*s],[0,.62,.32*s],.103,22);
    for(let i=0;i<6;i++){
      const angle=i*Math.PI/3, dx=.385*Math.cos(angle), y=.62+.385*Math.sin(angle);
      f.pipe(iron,[dx,y,.309*s],[dx,y,.321*s],.028,6);
    }
    // six battens spoke each flange, with a steel tyre round the rim
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3+.26, c=Math.cos(a), q=Math.sin(a);
      f.beam(M.wood,[.12*c,.62+.12*q,.329*s],[.585*c,.62+.585*q,.329*s],.024,.085);
    }
    f.add(iron,new THREE.TorusGeometry(.60,.012,4,24).translate(0,.62,.318*s));
  }
}

// Forklift pockets in the bottom rails and the rubber seal round the door leaves of a deck container.
// Each piece lies within 6 mm of the box's own faces: nothing to catch on.
export function cargoFittings(b, M, x, z, axis, len = 6.06) {
  const f = fixture(b, x, 0, z, axis === 'z' ? Math.PI / 2 : 0), dark = M.rubber, W = 2.44, H = 2.59;
  for (const s of [-1, 1]) for (const dx of [-1.03, 1.03]) f.box(dark, dx, .078, s * (W / 2 + .001), .36, .112, .006);
  const xf = len / 2 - .058;
  for (const sz of [-1, 1]) {
    f.box(dark, xf, H / 2, sz * (W / 2 - .125), .012, H - .36, .022);
    f.box(dark, xf, H / 2, sz * .012, .012, H - .36, .014);
  }
  for (const y of [.185, H - .185]) f.box(dark, xf, y, 0, .012, .022, W - .25);
  // Door gear in worn galvanising over the painted originals: four lock rods with cams, keepers, guides and
  // handles, and the hinge blades. Bare zinc reads against any livery, in shade as well as in sun.
  const zinc = M.paint(.38, .355, .30), xr = len / 2 + .006;
  for (const sz of [-1, 1]) {
    for (const zz of [.22, .78]) {
      const z = sz * zz;
      f.pipe(zinc, [xr, .17, z], [xr, H - .17, z], .021, 6);
      for (const y of [.2, H - .22]) f.box(zinc, xr - .004, y, z, .066, .096, .088);
      for (const y of [.5, H / 2 + .4, H - .55]) f.box(zinc, xr - .008, y, z, .04, .066, .068);
      f.box(zinc, xr + .022, 1.1, z + sz * .13, .028, .042, .29);
      f.box(zinc, xr + .008, 1.1, z + sz * .27, .042, .096, .056);
    }
    for (const y of [.42, .95, H - .95, H - .42]) f.box(zinc, xr - .018, y, sz * (W / 2 - .135), .052, .13, .066);
  }
}

// A clip-on refrigeration set on a box's blank end: a shallow casing, a louvred intake and a fan ring.
// 28 mm proud of the end wall; the warm air above it is in src/pier_life.js.
export function reeferSet(b, M, x, z, axis, len = 6.06) {
  const f = fixture(b, x, 0, z, axis === 'z' ? Math.PI / 2 : 0), white = M.paint(.46, .46, .40), dark = M.steel, xe = -(len / 2 - .05);
  f.box(white, xe - .014, 1.42, 0, .028, 1.9, 2.02, .01);
  for (let i = 0; i < 9; i++) f.box(dark, xe - .032, 1.92 + i * .042, -.45, .012, .02, .86);
  f.box(dark, xe - .034, 1.0, .5, .014, .62, .62, .02);
  f.pipe(white, [xe - .034, 1.0, .5], [xe - .046, 1.0, .5], .27, 14);
  f.pipe(dark, [xe - .040, 1.0, .5], [xe - .050, 1.0, .5], .235, 14);
  f.pipe(white, [xe - .044, 1.0, .5], [xe - .056, 1.0, .5], .06, 8);
  f.box(dark, xe - .034, .78, -.5, .014, .34, .5, .01);
}
