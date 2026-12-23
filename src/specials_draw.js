import * as T from 'three';

import {SPECIALS_FX as F} from './config_specials.js';
import {hookHead, quad} from './specials_world_models.js';

const MAX = 12, SIDES = 4;
const up = new T.Vector3(0, 1, 0), axis = new T.Vector3(), side = new T.Vector3(), other = new T.Vector3();
const ringX = [1, 0, -1, 0], ringY = [0, 1, 0, -1];
const ropeMat = new T.MeshBasicMaterial({color: 0xff9b32});
const beamMat = new T.MeshBasicMaterial({color: 0x73ffdc, toneMapped: false});
const moteMat = new T.PointsMaterial({color: 0xcafff3, size: .075, toneMapped: false});
function strand(beam) {
  const geo = new T.BufferGeometry(),
        positions = new T.BufferAttribute(new Float32Array((MAX + 1) * SIDES * 3), 3);
  const indices = [];
  for (let i = 0; i < MAX; i++)
    for (let j = 0; j < SIDES; j++) {
      const a = i * SIDES + j, b = i * SIDES + (j + 1) % SIDES;
      indices.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
    }
  geo.setIndex(indices);
  geo.setAttribute('position', positions.setUsage(T.DynamicDrawUsage));
  const mesh = new T.Mesh(geo, beam ? beamMat : ropeMat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  let accessory;
  if (beam) {
    const particles = new T.BufferGeometry();
    particles.setAttribute(
        'position', new T.BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(T.DynamicDrawUsage));
    accessory = new T.Points(particles, moteMat);
    accessory.frustumCulled = false;
  } else
    accessory = hookHead();
  mesh.add(accessory);
  return mesh;
}
function place(mesh, r, n, beam) {
  const a = r.a, b = r.b;
  axis.subVectors(b, a).normalize();
  side.set(Math.abs(axis.y) > .95 ? 1 : 0, Math.abs(axis.y) > .95 ? 0 : 1, 0).cross(axis).normalize();
  other.crossVectors(axis, side);
  const pos = mesh.geometry.attributes.position, tip = mesh.children[0];
  const radius = (beam ? F.beamWidth : F.ropeWidth) * .5, phase = r.phase * 9 || 0;
  for (let i = 0; i <= n; i++) {
    const u = i / n, envelope = Math.sin(u * Math.PI);
    const wiggle = beam ? Math.sin(phase + u * 13) * F.beamJitter * envelope : 0;
    const x = a.x + (b.x - a.x) * u + side.x * wiggle;
    const y = a.y + (b.y - a.y) * u +
        (beam       ? Math.cos(phase + u * 13) * F.beamJitter :
             r.taut ? 0 :
                      -F.ropeSag * r.len) *
            envelope;
    const z = a.z + (b.z - a.z) * u + side.z * wiggle;
    for (let j = 0; j < SIDES; j++) {
      const s = radius * ringX[j], t = radius * ringY[j];
      pos.setXYZ(
          i * SIDES + j, x + side.x * s + other.x * t, y + side.y * s + other.y * t, z + side.z * s + other.z * t);
    }
    if (beam && i < n) {
      const v = (u + (phase * .03) % 1) % 1, spiral = phase + i * 2.4;
      tip.geometry.attributes.position.setXYZ(
          i, a.x + (b.x - a.x) * v + side.x * .12 * Math.cos(spiral),
          a.y + (b.y - a.y) * v + .12 * Math.sin(spiral), a.z + (b.z - a.z) * v + side.z * .12 * Math.cos(spiral));
    }
  }
  mesh.geometry.setDrawRange(0, n * SIDES * 6);
  pos.needsUpdate = true;
  if (beam) {
    tip.geometry.setDrawRange(0, n);
    tip.geometry.attributes.position.needsUpdate = true;
  } else {
    tip.position.copy(b);
    tip.quaternion.setFromUnitVectors(up, axis);
  }
}
export function createSpecialsDraw(scene) {
  const ropes = [], beams = [], drones = [];
  let angle = 0;
  const cost = {ropes: 0, beams: 0, drones: 0, segments: 0};
  function show(pool, records, make, update) {
    let count = 0;
    for (let i = 0; i < records.length; i++) {
      let mesh = pool[i];
      if (!records[i].on) {
        if (mesh) mesh.visible = false;
        continue;
      }
      if (!mesh) {
        mesh = pool[i] = make();
        scene.add(mesh);
      }
      mesh.visible = true;
      update(mesh, records[i]);
      count++;
    }
    return count;
  }
  let n = MAX;
  const rope = () => strand(false), beam = () => strand(true), drone = () => quad(0);
  const ropePose = (m, r) => place(m, r, n, false), beamPose = (m, r) => place(m, r, n, true);
  const dronePose = (m, r) => {
    m.position.set(r.x, r.y, r.z);
    m.rotation.set(r.pitch, r.yaw, r.roll, 'YXZ');
    m.userData.pose(r, angle);
  };
  return {
    cost,
    prepare(view) {
      // Pool indices correspond to records, including inactive records before
      // the first active one. Keep the real meshes for later sync calls.
      for (const [pool, records, make] of [[ropes, view.ropes, rope], [beams, view.beams, beam], [drones, view.drones, drone]]) {
        while (pool.length < records.length) {
          const mesh = make === drone ? quad(pool.length % 2) : make();
          pool.push(mesh);
          scene.add(mesh);
        }
      }
      return [...ropes, ...beams, ...drones];
    },
    refreshStrand(index, record, isBeam) {
      const mesh = (isBeam ? beams : ropes)[index];
      if (mesh?.visible) place(mesh, record, n, isBeam);
    },
    sync(view, dt, cheap) {
      n = cheap ? 6 : MAX;
      angle += dt * 34;
      cost.ropes = show(ropes, view.ropes, rope, ropePose);
      cost.beams = show(beams, view.beams, beam, beamPose);
      cost.drones = show(drones, view.drones, drone, dronePose);
      cost.segments = (cost.ropes + cost.beams) * n;
      return cost;
    }
  };
}
