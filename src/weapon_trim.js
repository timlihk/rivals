// External skins. The openings and their return faces are part of the mesh so
// the tube inside appears between ribs as the eye moves past them.
import * as THREE from 'three';
import { add, lathe, normalize, profile, side } from './weapon_geo.js';

export function ventJacket(group, material, rear, front, radius) {
  const wall = 0.0016, flat = radius * Math.cos(Math.PI / 8);
  const half = radius * Math.sin(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4, bevel = 0.00032;
    const face = profile([[front, -half], [rear,-half], [rear,half], [front,half]]);
    if (i !== 2) {
      const staggered = Boolean(i % 2);
      for (let j = 0; j < (staggered ? 4 : 5); j++) {
        const z = front + 0.03 + j * 0.047 + (staggered ? 0.024 : 0);
        const slot = [[-.016,-.002],[-.013,-.0036],[.012,-.0036],[.016,-.0015],
          [.016,.0015],[.013,.0036],[-.013,.0036],[-.016,.0018]];
        face.holes.push(new THREE.Path(slot.map(([u,v]) => new THREE.Vector2(z+u,v))));
      }
    }
    const mesh = side(face,wall,bevel,1).translate(flat-wall/2,0,0).rotateZ(angle);
    add(group,mesh,material);
  }
  for (const z of [front,rear-0.004]) {
    add(group,lathe([[flat-wall,z],[radius,z],[radius,z+.004],[flat-wall,z+.004]],8,Math.PI/8),material);
  }
}

// Twelve rim samples with the alternate points on a hexagon's flats. The floor
// and walls of the socket take the same light and AO as the rest of the head.
export function socketHead(r, height) {
  const points = [], sides = 12;
  const profile = [[1,0],[1,.7],[.84,1],[.48,1],[.42,.73],[0,.73]];
  function vertex(row,i) {
    const [radius,z] = profile[row], angle = i * Math.PI * 2 / sides;
    const a = r * radius * (row >= 3 && i % 2 ? Math.cos(Math.PI / 6) : 1);
    return [a*Math.cos(angle),a*Math.sin(angle),height*z];
  }
  for (let row=0; row<profile.length-1; row++) for (let i=0; i<sides; i++) {
    const a=vertex(row,i), b=vertex(row,i+1), c=vertex(row+1,i), d=vertex(row+1,i+1);
    points.push(...a,...b,...c);
    if (row < profile.length-2) points.push(...b,...d,...c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  return normalize(geo,'z');
}

export function facingSocket(r, height, axis, sign = 1) {
  const head = socketHead(r,height);
  if (axis === 'x') head.rotateY(sign*Math.PI/2);
  else if (axis === 'y') head.rotateX(-sign*Math.PI/2);
  else if (sign < 0) head.rotateY(Math.PI);
  return head;
}
