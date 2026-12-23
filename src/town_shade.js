// A corner of the market under sailcloth, laced to the bakery and to two
// extensions of the existing stall posts. Stitching follows the loaded seams.
import * as THREE from 'three';
import { rodGeo, place, cylGeo } from './geo.js';
import { withAO } from './materials.js';
import { townU } from './town_history.js';

const anchor = [
  new THREE.Vector3(-18.55, 6.14, 15.97),
  new THREE.Vector3(-8.54, 3.68, 11.64),
  new THREE.Vector3(-5.46, 3.93, 9.36),
  new THREE.Vector3(-10.19, 5.88, 15.97),
];
function fabricPoint(u, v) {
  const near = anchor[0].clone().lerp(anchor[3], u),
    far = anchor[1].clone().lerp(anchor[2], u);
  const pt = near.lerp(far, v),
    su = Math.sin(u * Math.PI),
    sv = Math.sin(v * Math.PI);
  const relief = 0.042 * Math.sin(u * 51 + v * 5) * (0.12 + sv * 0.88);
  pt.y -= 0.14 * su + 0.25 * sv + 0.43 * su * sv + relief;
  // Concave, tensioned hems; bias from the corners sets the direction of the folds.
  pt.z += su * (0.14 * (1 - v) - 0.24 * v) + 0.047 * Math.sin(v * 12) * su;
  pt.x += sv * (u - 0.5) * 0.29;
  return pt;
}
export function shadeSail(b, M) {
  const fabric = Object.hasOwn(M, 'sail')
    ? M.sail
    : (M.sail = withAO(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.98 }), 'town-sail', (shader) => {
        Object.assign(shader.uniforms, townU);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 sailUV;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nsailUV=uv;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec2 townWet; varying vec2 sailUV;')
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>
      float edge=min(min(sailUV.x,1.-sailUV.x),min(sailUV.y,1.-sailUV.y));
      float seam=1.-smoothstep(.006,.015,min(fract(sailUV.x*6.),1.-fract(sailUV.x*6.)));
      float band=1.-smoothstep(.023,.030,abs(sailUV.y-.082));
      float bleached=wxNoise(sailUV*vec2(13.,8.))*.10+wxNoise(sailUV*87.)*.046;
      diffuseColor.rgb=vec3(.74,.60,.398)*(.87+bleached-.14*seam);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.56,.38,.27),band*.78);
      diffuseColor.rgb*=mix(.66,1.,smoothstep(.007,.016,edge))*(1.-.28*wxWet);
      totalEmissiveRadiance+=diffuseColor.rgb*townWet.y*.105;`
          );
      }));
  fabric.name = 'town/market sail';
  const nu = 54,
    nv = 23,
    g = new THREE.PlaneGeometry(1, 1, nu, nv),
    pos = g.attributes.position,
    uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const pt = fabricPoint(uv.getX(i), uv.getY(i));
    pos.setXYZ(i, pt.x, pt.y, pt.z);
  }
  g.computeVertexNormals();
  b.add(fabric, g);
  for (const [j, pt] of anchor.entries()) {
    if (j === 1 || j === 2) {
      b.add(M.wood, rodGeo(pt.x, 2.36, pt.z, pt.x, pt.y + 0.11, pt.z, 0.036));
      b.add(M.bronze, place(cylGeo(0.044, 0.044, 0.093, 8), pt.x, pt.y, pt.z));
    } else {
      b.add(M.iron, new THREE.TorusGeometry(0.092, 0.018, 5, 14).rotateY(Math.PI / 2).translate(pt.x, pt.y, pt.z - 0.073));
    }
  }
  // Festoon cable secured above the opposite frontage for the evening market.
  const start = new THREE.Vector3(-14.2, 6.28, 15.91),
    end = new THREE.Vector3(17.6, 6.41, -15.91);
  const mid = start.clone().lerp(end, 0.5);
  mid.y -= 3.3;
  const c = new THREE.QuadraticBezierCurve3(start, mid, end);
  b.add(M.iron, new THREE.TubeGeometry(c, 35, 0.013, 6, false));
  for (let i = 1; i < 23; i++) {
    const p = c.getPoint(i / 23);
    b.add(M.iron, place(cylGeo(0.023, 0.027, 0.1, 7), p.x, p.y - 0.041, p.z));
    b.add(M.dressed, place(new THREE.SphereGeometry(0.044, 9, 6).scale(1, 1.22, 1), p.x, p.y - 0.13, p.z));
  }
}
