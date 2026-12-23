// One persistent batch per loaded set of eaves. Each seeded bead starts on the low roof hem,
// accelerates under gravity, and clips at the landing height measured when the map loads.
import * as THREE from 'three';
import { RAIN_DETAIL as R } from './config_world.js';
import { quadGeometry } from './weather_particles.js';

export class RoofDrips {
  constructor(scene, precip) {
    this.scene = scene;
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: precip.dropU,
      vertexShader: `attribute vec4 aSeed, aEdge; uniform float uTime,uPx; uniform vec3 uCam;
        varying float alpha; varying vec2 corner;
        void main(){
          float t=mod(uTime + aSeed.x*3.0,${R.period.toFixed(2)}+aSeed.y*0.7);
          vec3 p=aEdge.xyz;
          p.y -= ${(R.gravity/2).toFixed(2)} * t*t;
          float d=distance(p,uCam);
          alpha=step(aEdge.w,p.y)*(1.0-smoothstep(8.0,${R.range.toFixed(1)},d));
          corner=position.xy;
          vec4 v=viewMatrix*vec4(p,1.0);
          v.xy+=corner*vec2(max(0.014,d*uPx*1.4),0.024+t*0.095);
          gl_Position=alpha>0.0 ? projectionMatrix*v : vec4(2.,2.,2.,1.);
        }`,
      fragmentShader: `uniform vec3 uColor; varying float alpha; varying vec2 corner;
        void main(){gl_FragColor=vec4(uColor*1.6,0.75*alpha*(1.0-smoothstep(0.25,0.5,length(corner))));}`,
    });
  }
  onMap(edges, physics) {
    if (this.mesh) { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh = null; }
    this.count = edges.length * R.perEdge;
    if (!this.count) return;
    const g = quadGeometry(this.count, -0.5, 0.5), origins = [];
    for (let i = 0; i < R.perEdge; i++) for (const e of edges) {
      const x = e.x + (((i * 0.618034) % 1) - 0.45) * e.width;
      origins.push(x, e.y, e.z, physics.groundY(x, e.y, e.z));
    }
    g.setAttribute('aEdge', new THREE.InstancedBufferAttribute(new Float32Array(origins), 4));
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.userData.noAO = true;
    this.mesh.renderOrder = 5; this.scene.add(this.mesh);
  }
  configure(rain, quality) {
    if (!this.mesh) return;
    this.mesh.visible = rain;
    this.mesh.geometry.instanceCount = Math.min(this.count, Math.ceil(this.count * quality));
  }
}
