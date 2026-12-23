// The existing non-solid cones share two instanced materials. They never enter the
// character, bullet or navigation collision lists. Each map owns its starting poses.
import * as THREE from 'three';
import { WorldBuilder } from './geo.js';
import { cone } from './world.js';
import { CONTACT as C, CONE as K } from './config_contacts.js';
import { BLAST } from './config_combat.js';
import { ticks, contactTick, resetContact, supported } from './loose_contact.js';

const pose = new THREE.Object3D(), offset = new THREE.Vector3();
const lift = a => K.centre * Math.cos(a) + K.base * Math.sin(a);

export function buildCones(builder, materials) {
  if (!builder.cones.length) return null;
  const b = new WorldBuilder();
  cone(b, materials, 0, 0);
  const meshes = b.build().children.map(o => {
    const m = new THREE.InstancedMesh(o.geometry, o.material, builder.cones.length);
    m.name = 'Traffic cones'; m.castShadow = o.castShadow; m.receiveShadow = true;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    builder.group.add(m);
    return m;
  });
  return new LooseCones(builder.cones, meshes);
}

export class LooseCones {
  constructor(starts, meshes = []) {
    this.meshes = meshes;
    this.bodies = starts.map(([x,z]) => ({x,z,p:new THREE.Vector3(),v:new THREE.Vector3()}));
    this.reset();
  }
  reset() {
    for (const [i,b] of this.bodies.entries()) {
      resetContact(b);
      b.p.set(b.x,K.centre,b.z); b.v.set(0,0,0);
      b.angle = b.yaw = b.spin = b.sound = 0; b.active = false;
      this.write(i,b);
    }
  }
  write(i,b) {
    pose.rotation.set(b.angle,b.yaw,0,'YXZ');
    offset.set(0,-K.centre,0).applyQuaternion(pose.quaternion);
    pose.position.copy(b.p).add(offset); pose.updateMatrix();
    for (const m of this.meshes) { m.setMatrixAt(i,pose.matrix); m.instanceMatrix.needsUpdate = true; }
  }
  kick(b,dx,dz,strength,up) {
    const len = Math.hypot(dx,dz);
    if (!len || strength <= 0) return;
    b.active = true; b.still = false;
    b.v.x += strength*dx/len; b.v.z += strength*dz/len;
    b.v.y += up;
    b.v.clampLength(0,K.speedLimit);
    if (b.angle < K.side) {
      b.yaw = Math.atan2(dx,dz);
      b.spin = Math.min(K.speedLimit*K.swing,b.spin + strength*K.swing);
    }
  }
  blast(p, physics, radius = K.blastRadius, scale = 1) {
    const r = Math.max(K.blastRadius, radius * BLAST.coneRadiusMul);
    const oy = p.y + BLAST.originLift;
    for (const b of this.bodies) {
      const dx = b.p.x - p.x, dz = b.p.z - p.z, distance = b.p.distanceTo(p);
      const impulse = K.speedLimit * (1 - distance / r) * scale;
      if (impulse > 0 && physics.los(p.x, oy, p.z, b.p.x, b.p.y + 0.1, b.p.z))
        this.kick(b, dx || (dz ? 0 : 1), dz, impulse, impulse * K.blastLift);
    }
  }
  shot(x,y,z,dx,dy,dz,length) {
    for (const b of this.bodies) {
      const t = (b.p.x-x)*dx + (b.p.y-y)*dy + (b.p.z-z)*dz;
      if (t < 0 || t > length) continue;
      const h = y+dy*t - b.p.y;
      if (h >= -K.base && h <= (b.angle ? K.base : K.height-K.centre) &&
          Math.hypot(x+dx*t-b.p.x,z+dz*t-b.p.z) < K.base) this.kick(b,dx,dz,K.shotPush,0);
    }
  }
  walk(b,body) {
    if (!body || Math.abs(body.y-b.p.y) > K.height) return;
    const dx = b.p.x-body.x, dz = b.p.z-body.z;
    const d = Math.hypot(dx,dz);
    if (!d || d > (body.r || 0) + K.walkRadius) return;
    const approach = ((body.vx-b.v.x)*dx + (body.vz-b.v.z)*dz)/d;
    if (approach > C.cone.sleep) this.kick(b,dx,dz,K.walkGain*approach,0);
  }
  update(dt,fx) {
    const g = fx.game;
    for (let i=0;i<this.bodies.length;i++) {
      const b = this.bodies[i];
      for (let n=ticks(b,dt);n>0;n--) {
        for (const c of g.roster?.list || []) if (c.ent?.alive) this.walk(b,c.ent.body);
        if (!b.active) continue;
        const radius = lift(b.angle);
        contactTick(b,fx.contacts,b.p,b.v,radius,C.cone);
        if (b.splash) fx.tinySplash(b.splashX,b.splashY,b.splashZ);
        b.sound = Math.max(0,b.sound-C.step);
        if (!b.sound && b.speed > K.soundSpeed) {
          b.sound = K.soundGap;
          g.audio?.impact('rubber',b.p.x,b.p.y,b.p.z);
        }
        if (b.spin && b.angle < K.side) {
          b.spin += Math.sin(b.angle)*K.tipAccel*C.step;
          b.angle = Math.min(K.side,b.angle + b.spin*C.step);
          if (b.support || (b.contact && b.v.y >= 0)) b.p.y += lift(b.angle)-radius;
        }
        this.write(i,b);
        if (b.still && b.angle >= K.side && supported(b,fx.contacts,b.p,lift(b.angle))) b.active = false;
      }
    }
  }
}
