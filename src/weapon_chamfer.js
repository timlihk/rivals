// Three axial faces meet at each corner. Cutting the twelve edges leaves a tiny
// triangular corner face. Long flats need no subdivisions for a straight bevel.
import * as THREE from 'three';

export function bevelBlock(width, height, depth, radius) {
  const half = [width / 2, height / 2, depth / 2];
  const r = Math.min(radius, ...half.map(h => h * 0.94));
  const vertices = [];
  const corner = (sign, axis) => sign.map((s, i) => s * (half[i] - (i === axis ? 0 : r)));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  function face(points) {
    a.fromArray(points[1]).sub(n.fromArray(points[0]));
    b.fromArray(points[2]).sub(n);
    if (a.cross(b).dot(n) < 0) points.reverse();
    for (let i = 1; i < points.length - 1; i++) vertices.push(...points[0], ...points[i], ...points[i + 1]);
  }
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const side of [-1, 1]) {
      const sign = [1,1,1];
      sign[axis] = side;
      face([[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y]) => {
        sign[u] = x; sign[v] = y;
        return corner(sign, axis);
      }));
      for (const edge of [-1,1]) {
        sign[u] = edge; sign[v] = -1;
        const end = [...sign]; end[v] = 1;
        face([corner(sign, axis), corner(sign, u), corner(end, u), corner(end, axis)]);
      }
    }
  }
  for (const x of [-1,1]) for (const y of [-1,1]) for (const z of [-1,1]) {
    face([0,1,2].map(axis => corner([x,y,z], axis)));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.computeVertexNormals();
  return geo;
}
