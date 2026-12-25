// All flight streaks share one draw, including the two layers of an energy beam.
// A bullet refreshes its own short exposure when the next swept segment arrives.
// The streak is two crossed soft ribbons along the flight direction, shaded in the fragment shader:
// a hot core of the physical width inside a wider dim halo, fading toward the tail. No texture, so
// distance minification cannot thin it out, and no hard-edged box faces.
import * as THREE from 'three';
import { TRACER, SHOT_PRESENT } from './config_gunfeel.js';

const CAP=24, zAxis=new THREE.Vector3(0,0,1), delta=new THREE.Vector3();
const tint=new THREE.Color(), normal=new THREE.Color(...TRACER.col);
const HALO = 1.8; // geometry half-width relative to the physical streak width

const VERT = /* glsl */`
uniform float uHalo;
varying float vAcross;
varying float vT;
varying vec3 vColor;
void main() {
  #ifdef USE_INSTANCING
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  #else
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
  #endif
  gl_Position = projectionMatrix * mv;
  float c = abs(position.x) > 0.01 ? position.x : position.y;
  vAcross = c / uHalo;
  vT = position.z + 0.5;
  #ifdef USE_INSTANCING_COLOR
    vColor = instanceColor;
  #else
    vColor = vec3(1.0);
  #endif
}`;

const FRAG = /* glsl */`
varying float vAcross;
varying float vT;
varying vec3 vColor;
void main() {
  float a = clamp(vAcross, -1.0, 1.0);
  float core = exp(-(a / 0.28) * (a / 0.28));
  float halo = exp(-(a / 0.62) * (a / 0.62)) * 0.34;
  float along = pow(clamp(vT, 0.0, 1.0), 1.5);
  vec3 col = vColor * (core + halo) * along;
  gl_FragColor = vec4(col, 1.0);
}`;

// Two crossed quads along +z: XY plane?  plane 0 lies in XZ (width along x), plane 1 in YZ (width along y).
function ribbonGeometry() {
  const pos = [], idx = [];
  const W = HALO;
  for (let plane = 0; plane < 2; plane++) {
    const base = pos.length / 3;
    for (const z of [-0.5, 0.5]) {
      for (const s of [-1, 1]) {
        if (plane === 0) pos.push(s * W, 0, z); else pos.push(0, s * W, z);
      }
    }
    idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export class FlightStreaks {
  constructor(group, game = null, atlas = null) {
    this.game = game;
    this.slots=Array.from({length:CAP},()=>({
      mesh:new THREE.Object3D(), color:new THREE.Color(), life:0,max:1,owner:null, beam:false,
      bornDraw:null, age:0, fresh:false,
    }));
    const geo=ribbonGeometry();
    this.mesh=new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { uHalo: { value: HALO } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }),CAP);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0,normal);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count=0; this.mesh.frustumCulled=false;
    this.mesh.renderOrder=3;
    group.add(this.mesh);
    this.cap=CAP;
  }

  put(from,to,width,life,color,owner,previous) {
    const len=delta.subVectors(to,from).length();
    if (len<.02 || !(life>0)) return null;
    // a round going away from the eye is a dot a fraction of a pixel wide: keep it at least TRACER.minPx across
    const cam=this.game?.camera, h=this.game?.renderer?.domElement?.height;
    if (cam && h>1 && cam.fov>1) {
      const dist=Math.min(cam.position.distanceTo(from),cam.position.distanceTo(to));
      const floor=TRACER.minPx*dist*Math.tan(cam.fov*Math.PI/360)/(h*.5);
      if (width<floor) width=Math.min(floor,TRACER.maxWidth);
    }
    let t=previous;
    if (!owner || !t || t.owner!==owner || t.life<=0) {
      t=this.slots[0];
      for(let i=0;i<this.cap;i++) {
        const slot=this.slots[i];
        if(slot.life<=0) { t=slot; break; }
        if(slot.life<t.life) t=slot;
      }
    }
    t.owner=owner; t.mesh.position.copy(from).lerp(to,.5);
    t.mesh.quaternion.setFromUnitVectors(zAxis,delta.divideScalar(len));
    t.mesh.scale.set(width,width,len); t.mesh.updateMatrix();
    t.color.copy(color || normal); t.beam=!!color;
    t.life=t.max=life; t.fresh=true;
    const d = this.game?.drawn;
    t.bornDraw = Number.isFinite(d) ? d : null;
    t.age = 0;
    return t;
  }

  update(dt) {
    const step = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;
    const gd = this.game?.drawn;
    const d = Number.isFinite(gd) ? gd : null;
    let n=0;
    for(let i=0;i<this.slots.length;i++) {
      const t=this.slots[i];
      if(i>=this.cap) t.life=0;
      if(t.life<=0) continue;
      if(t.fresh) {
        t.fresh=false;
      } else {
        t.age+=step;
        const rem=t.max-t.age;
        if(rem>0) {
          if(d!==null && t.bornDraw!==null && d!==t.bornDraw && t.max<=SHOT_PRESENT.maxHold && t.age>=SHOT_PRESENT.maxVisible) t.life=0;
          else t.life=rem;
        } else if(d!==null && t.bornDraw!==null && d===t.bornDraw && t.max<=SHOT_PRESENT.maxHold && t.age<SHOT_PRESENT.maxHold) {
          t.life=t.max;
        } else {
          t.life=0;
        }
      }
      if(t.life<=0) continue;
      const intensity=(t.beam?1.3:2.3)*t.life/t.max;
      this.mesh.setColorAt(n,tint.copy(t.color).multiplyScalar(intensity));
      this.mesh.setMatrixAt(n++,t.mesh.matrix);
    }
    this.mesh.count=n;
    if(n) this.mesh.instanceMatrix.needsUpdate=this.mesh.instanceColor.needsUpdate=true;
  }
  clear() {
    for(const slot of this.slots) {slot.life=0; slot.owner=null;}
    this.mesh.count=0;
  }
}
