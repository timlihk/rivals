// Planar mirrors for the Pier deck and tide, the Old Town fountain and rain puddles.
// Each map uses one proxy scene. Static meshes share world buffers, including breakable cargo indices.
import * as THREE from 'three';
import { fountainFootprint } from './fountain_reflection.js';
import { soldierMirrors } from './soldier_mirror.js';
import { pierEffects, puddleWidth } from './config_pier.js';
import { bakeLumber, lumber } from './pier_lumber.js';
import { mirrorUniforms as U } from './surface_reflection.js';
import { airU } from './pier_air.js';

const VS=`varying vec3 n,p;
#ifdef TONES
attribute vec3 color; varying vec3 tone;
#endif
void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;n=mat3(modelMatrix)*normal;
#ifdef TONES
tone=color;
#endif
gl_Position=projectionMatrix*viewMatrix*w;}`;
const FS=`uniform vec3 tint,ambient,direct,sun,haze;uniform float density,surfaceY,shade;
uniform sampler2D pierDepth;uniform mat4 pierToShadow;
varying vec3 n,p;
#ifdef TONES
varying vec3 tone;
#endif
#include <packing>
void main(){
 if(p.y<surfaceY-.025) discard;
 float fog=1.-exp(-pow(length(cameraPosition-p)*density,2.));
 float lit=1.;
 if(shade>.5){vec3 q=(pierToShadow*vec4(p+normalize(n)*.08,1.)).xyz;
  if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.)lit=step(q.z-.0015,unpackRGBAToDepth(texture2D(pierDepth,q.xy)));}
 vec3 c=tint*(ambient+direct*lit*max(dot(normalize(n),sun),0.));
#ifdef TONES
 c*=tone;
#ifdef HAZED
 c=mix(vec3(dot(c,vec3(.3,.5,.2))),c,.55)*.62; // Pier's far boxes: weathered and in haze, not swatches
#endif
#endif
 gl_FragColor=vec4(mix(c,haze,fog),1.);
}`;

const deck = {height:0, name:'Deck reflection', map:U.pierReflection, matrix:U.pierMatrix};
const tide = {height:-1.6, name:'Water reflection', map:U.seaReflection, matrix:U.seaMatrix};
const puddles = {...deck, name:'Puddle reflection'};
const basin = {height:.584, name:'Fountain reflection', map:U.seaReflection, matrix:U.seaMatrix};
// follow (optional): a map whose ground is not level gives the mirror's height each frame (Nam Wai).
export function worldMirrors(game, follow=null) {
  const harbour = game.mapKey==='pier';
  const planes = harbour ? [deck,tide] : follow ? [{...tide, name:'Ground reflection'}] : [basin,puddles];
  const poolBounds = new THREE.Sphere(new THREE.Vector3(0,basin.height,0),2.4);
  const frustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4();
  const restrictPool=harbour ? null : fountainFootprint(poolBounds);
  const scenery=[];
  const compact=game.qualityLevel==='low';
  let wood=harbour ? bakeLumber(game.renderer,compact) : null;
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),target=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  const shared={direct:{value:new THREE.Color()},ambient:{value:new THREE.Color()},sun:{value:game.lighting.sunDir},
    haze:{value:game.scene.fog.color},density:{value:0},surfaceY:{value:0},
    shade:{value:follow?1:0},pierDepth:airU.pierDepth,pierToShadow:airU.pierToShadow}; // shade: the sun's shadow map in the mirrored image (Nam Wai)
  let soldiers=harbour ? soldierMirrors(scene,shared,game.camera.position) : null;
  const deckDepth=harbour ? new THREE.MeshBasicMaterial({side:THREE.DoubleSide,colorWrite:false}) : null;
  const deckBounds=new THREE.Box3();
  let deckProxy=null;
  const mats=new Map();
  function buildProxies() {
    for(const o of game.world.children){
      const original=o.material;
      if(!o.isMesh || o.userData.passSource || o.userData.noMirror || original.transparent || o.userData.noAO || original.userData.noMirror) continue;
      if(harbour && original.name==='Pier deck'){
        deckProxy=new THREE.Mesh(o.geometry,deckDepth);
        deckProxy.matrixAutoUpdate=false;deckProxy.matrix.copy(o.matrix);
        deckProxy.renderOrder=1;deckProxy.visible=false;scene.add(deckProxy);
        deckBounds.setFromObject(deckProxy);
        continue;
      }
      if(original.name==='Pier sea' || (!harbour && (o.isBatchedMesh || o.isInstancedMesh || original.name==='town/fountain water' || original.userData.noAOMesh))) continue;
      if(!mats.has(original)){
        const color=original.color?.clone() || new THREE.Color(.12,.12,.12);
        if(original.name==='Pier timber')color.setRGB(.105,.082,.060);
        mats.set(original,new THREE.ShaderMaterial({uniforms:{...shared,tint:{value:color}},vertexShader:VS,fragmentShader:FS,defines:original.userData.mirrorTones==='hazed'?{TONES:1,HAZED:1}:original.userData.mirrorTones?{TONES:1}:{}}));
      }
      const mesh=new THREE.Mesh(o.geometry,mats.get(original));mesh.matrixAutoUpdate=false;
      mesh.matrix.copy(o.matrix);scene.add(mesh);
      if(restrictPool){mesh.updateMatrixWorld(true);scenery.push(mesh);}
    }
  }
  const bias=new THREE.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);
  const targets=[], clear=new THREE.Color(), poses=[];
  // The Old Town proxy scene is static scenery: when the camera, target size, plane height and tone are
  // unchanged the reflected image is bit-identical, so the pass is skipped instead of redrawn. Nam Wai's
  // ground plane follows the terrain every frame and the harbour carries moving soldiers, so both redraw.
  function samePose(i,plane,rt,view,proj) {
    const p=poses[i], h=plane.height;
    const tone=[shared.direct.value.r,shared.direct.value.g,shared.direct.value.b,
      shared.ambient.value.r,shared.ambient.value.g,shared.ambient.value.b,
      shared.haze.value.r,shared.haze.value.g,shared.haze.value.b,shared.density.value];
    if (p && p.w===rt.width && p.h===rt.height && p.height===h) {
      let same=true;
      for (let k=0;k<16;k++) if (p.view[k]!==view[k] || p.proj[k]!==proj[k]) { same=false; break; }
      for (let k=0;same && k<10;k++) if (p.tone[k]!==tone[k]) same=false;
      if (same) { p.n++; return p.n>=4; }
    }
    poses[i]={w:rt.width,h:rt.height,height:h,view:view.slice(),proj:proj.slice(),tone,n:0};
    return false;
  }
  function frame(plane,rt,force) {
    const y=plane.height, matrix=plane.matrix.value;
    const g=game,c=g.camera,r=g.renderer;
    shared.surfaceY.value=y;

    camera.position.copy(c.position); camera.position.y=2*y-c.position.y;
    c.getWorldDirection(target).reflect(up).add(camera.position);
    camera.up.copy(up).applyQuaternion(c.quaternion).reflect(up);
    camera.lookAt(target);camera.updateMatrixWorld();
    camera.projectionMatrix.copy(c.projectionMatrix);
    if(plane===basin && !force && !restrictPool(camera,rt,scenery)) return;
    matrix.copy(bias).multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    if(plane===puddles){
      // Clear alpha represents the original wet street. Scenery occludes actors through depth alone.
      for(const mesh of scenery)mesh.visible=true;
      for(const mat of mats.values())mat.colorWrite=false;
    }
    try{
      r.setRenderTarget(rt);r.clear();r.render(scene,camera);
    }finally{
      if(plane===puddles) for(const mat of mats.values())mat.colorWrite=true;
    }
  }
  const api={
    enabled:true,
    get reflectsActors(){return api.enabled && pierEffects(game.qualityLevel).mirrorWidth>0;},
    update(nearby=[]){
      const g=game,r=g.renderer;
      const budget=pierEffects(g.qualityLevel).mirrorWidth;
      const on=api.enabled && budget>0;
      U.pierMirrors.value=Number(on);
      if(!on) { if(targets.length) api.release(); return; }
      const wetActors=!harbour && nearby.length>0 && g.weather.p.wet>0;
      U.puddleActors.value=Number(wetActors);
      let poolVisible=false;
      if (follow) planes[0].height=follow(g);
      else if (!harbour) {
        viewProjection.multiplyMatrices(g.camera.projectionMatrix,g.camera.matrixWorldInverse);
        poolVisible=frustum.setFromProjectionMatrix(viewProjection).intersectsSphere(poolBounds);
        if(!poolVisible && !wetActors) return;
      }
      if (!scene.children.length) buildProxies();
      if(nearby.length && !soldiers) soldiers=soldierMirrors(scene,shared,g.camera.position);
      soldiers?.update(nearby);
      const width=Math.min(budget,Math.max(192,Math.round(r.domElement.width*.4)));
      shared.haze.value=g.scene.fog.color; shared.density.value=g.scene.fog.density;
      shared.direct.value.copy(g.lighting.sun.color).multiplyScalar(g.lighting.sun.intensity*.29);
      shared.ambient.value.copy(g.scene.fog.color).multiplyScalar(.51);
      const previous=r.getRenderTarget(),alpha=r.getClearAlpha(),shadows=r.shadowMap.enabled;
      r.getClearColor(clear);r.setClearColor(0x000000,0);r.shadowMap.enabled=false;
      try{
        for(let i=0;i<planes.length;i++){
          const plane=planes[i];
          if(plane===basin && !poolVisible || plane===puddles && !wetActors) continue;
          const w=plane===puddles ? Math.min(width,puddleWidth) : width;
          const h=Math.max(1,Math.round(w/g.camera.aspect));
          const fresh=!targets[i];
          if(fresh){
            // the wet apron reads its mirror through mip levels (src/wet_ground.js)
            targets[i]=new THREE.WebGLRenderTarget(w,h,plane===deck?{format:THREE.RGBAFormat,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter}:{format:THREE.RGBAFormat});
            targets[i].texture.name=plane.name;
          }
          targets[i].setSize(w,h);plane.map.value=targets[i].texture;
          if(deckProxy) deckProxy.visible=plane===tide && soldiers.waterVisible(nearby,deckBounds);
          // soldiers live in this proxy scene: reuse only while none is near enough to be drawn
          if(!harbour && !follow && !nearby.length && samePose(i,plane,targets[i],g.camera.matrixWorld.elements,g.camera.projectionMatrix.elements)) continue;
          frame(plane,targets[i],fresh);
        }
      }finally{
        r.setRenderTarget(previous);r.setClearColor(clear,alpha);r.shadowMap.enabled=shadows;
      }
    },
    warm(nearby=[]){
      const g=game,r=g.renderer,budget=pierEffects(g.qualityLevel).mirrorWidth;
      if(!api.enabled || !(budget>0) || !r) return;
      const keepOn=U.pierMirrors.value, keepPuddle=U.puddleActors.value;
      U.pierMirrors.value=1; U.puddleActors.value=nearby.length>0?1:0;
      if(!scene.children.length) buildProxies();
      if(nearby.length && !soldiers) soldiers=soldierMirrors(scene,shared,g.camera.position);
      soldiers?.update(nearby);
      // A start camera and every staged actor may all be over the deck.
      // The colour-masked water occluder still needs its own first draw.
      const deckVisible=deckProxy?.visible, deckCulled=deckProxy?.frustumCulled;
      const width=Math.min(budget,Math.max(192,Math.round(r.domElement.width*.4)));
      shared.haze.value=g.scene.fog.color; shared.density.value=g.scene.fog.density;
      shared.direct.value.copy(g.lighting.sun.color).multiplyScalar(g.lighting.sun.intensity*.29);
      shared.ambient.value.copy(g.scene.fog.color).multiplyScalar(.51);
      const previous=r.getRenderTarget(),alpha=r.getClearAlpha(),shadows=r.shadowMap.enabled;
      r.getClearColor(clear);r.setClearColor(0x000000,0);r.shadowMap.enabled=false;
      try{
        for(let i=0;i<planes.length;i++){
          const plane=planes[i];
          if(plane===puddles && !soldiers) continue;
          const w=plane===puddles ? Math.min(width,puddleWidth) : width;
          const h=Math.max(1,Math.round(w/g.camera.aspect));
          if(!targets[i]){
            targets[i]=new THREE.WebGLRenderTarget(w,h,plane===deck?{format:THREE.RGBAFormat,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter}:{format:THREE.RGBAFormat});
            targets[i].texture.name=plane.name;
          }
          targets[i].setSize(w,h);plane.map.value=targets[i].texture;
          if(deckProxy){ deckProxy.visible=plane===tide; deckProxy.frustumCulled=false; }
          // The menu frustum misses most Town proxy buffers. Submit them
          // once in the warm depth-only pass, including the shared basin
          // geometry. These private meshes all start with culling enabled.
          if(plane===puddles) for(const mesh of scenery) mesh.frustumCulled=false;
          poses[i]=null;
          frame(plane,targets[i],true);
        }
      }finally{
        r.setRenderTarget(previous);r.setClearColor(clear,alpha);r.shadowMap.enabled=shadows;
        if(deckProxy){ deckProxy.visible=deckVisible; deckProxy.frustumCulled=deckCulled; }
        if(planes.includes(puddles)) for(const mesh of scenery) mesh.frustumCulled=true;
        U.pierMirrors.value=keepOn; U.puddleActors.value=keepPuddle;
      }
    },
    restore(){api.release();if(wood){wood.dispose();wood=bakeLumber(game.renderer,compact);}},
    release(){
      for(const rt of targets)rt?.dispose();targets.length=0;poses.length=0;
      U.pierReflection.value=U.seaReflection.value=null;U.pierMirrors.value=U.puddleActors.value=0;
    },
    dispose(){
      api.release();soldiers?.dispose();deckDepth?.dispose();wood?.dispose();lumber.value=null;
      for(const mat of mats.values())mat.dispose();
      scene.clear();
    }
  };
  return api;
}
