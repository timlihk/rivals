// Traffic that moves: a few taxis, cars and a bus running along Chater Road beyond the play area's north railing,
// so the streets round the square are in use. They drive in the far lane (the near one holds the standing queue,
// src/hk_config.js HK_FURNITURE.cars) and nobody reaches them: no colliders, no shadow pass, a soft shade under each.
// The bodies are Central's own far versions (src/hk_car.js, src/hk_coach.js) in the map's car materials. One
// position write per vehicle per frame, no allocation. Switch: `life` in src/hk_tiers.js.
import * as THREE from 'three';
import { carTemplate, stand } from './hk_car.js';
import { coachTemplate } from './hk_coach.js';
import { HK_TRAFFIC as C } from './hk_config.js';

const TAXI_RED = [0.5, 0.035, 0.035], TAXI_ROOF = [0.74, 0.75, 0.76];

function vehicle(kind, rgb, ry, coat, pane, shade) {
  const taxi = kind === 'taxi', bus = kind === 'bus', group = new THREE.Group();
  const t = bus ? coachTemplate('bus', true) : carTemplate(taxi, true);
  const body = taxi ? TAXI_RED : rgb, roof = taxi ? TAXI_ROOF : bus ? rgb.map((v) => v * 0.5) : rgb;
  t.meshes.forEach((m, i) => {
    if (!m.i.length) return;
    const mesh = new THREE.Mesh(stand(m, 0, 0, ry, body, roof), i ? pane : coat);
    mesh.castShadow = false; mesh.receiveShadow = true;
    group.add(mesh);
  });
  const blot = new THREE.Mesh(shade.geo, shade.mat);
  blot.rotation.x = -Math.PI / 2; blot.position.y = 0.03; blot.scale.set(bus ? 7.2 : 3.0, bus ? 1.9 : 1.3, 1); blot.renderOrder = 1;
  group.add(blot);
  return group;
}

// coat / pane: the map's car body and glazing materials (found in the built world by src/hk_frame.js).
export function centralTraffic(scene, coat, pane) {
  const group = new THREE.Group();
  group.name = 'Central traffic';
  const shade = { geo: new THREE.CircleGeometry(1, 20), mat: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: C.shade, depthWrite: false, fog: false }) };
  const cars = [];
  for (const lane of C.lanes) {
    const ry = lane.dir < 0 ? Math.PI : 0;
    lane.cars.forEach(([kind, at, rgb], i) => {
      const g = vehicle(kind, rgb || [0.5, 0.5, 0.5], ry, coat, pane, shade);
      g.position.z = lane.z;
      group.add(g);
      cars.push({ g, at, lane, k: 0.92 + 0.16 * ((i * 0.618) % 1) }); // each keeps a slightly different pace
    });
  }
  scene.add(group);
  const span = C.x1 - C.x0;
  return {
    group,
    update(time) {
      for (const c of cars) {
        const s = ((c.at + time * c.lane.speed * c.k) % span + span) % span;
        c.g.position.x = c.lane.dir < 0 ? C.x1 - s : C.x0 + s;
      }
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => { if (o.isMesh && o.geometry !== shade.geo) o.geometry.dispose(); });
      shade.geo.dispose(); shade.mat.dispose();
    },
  };
}
