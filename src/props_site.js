// Site furniture shared by the maps that still place it: a low-poly tyre stack. One collider for the stack.
import * as THREE from 'three';
import { place } from './geo.js';
import { registryOf } from './destruct_registry.js';

// Low-poly tyre stack (~170 tris a tyre; the scanned tyre model is several thousand), one collider.
export function tyreStack(b, M, x, z, n = 3) {
  const reg = registryOf(b), draw = () => {
    for (let i = 0; i < n; i++) {
      const g = new THREE.TorusGeometry(0.24, 0.095, 6, 14);
      g.rotateX(Math.PI / 2);
      b.add(M.rubber, place(g, x + ((i * 5) % 3 - 1) * 0.03, 0.095 + i * 0.19, z + ((i * 7) % 3 - 1) * 0.03));
    }
  };
  const geos = reg ? reg.capture(draw) : (draw(), []);
  const col = b.collider(x - 0.34, 0, z - 0.34, x + 0.34, n * 0.19, z + 0.34, { surface: 'rubber' });
  if (reg) reg.light('tyreStack', col, geos); // can be knocked over (src/destruct.js)
}
