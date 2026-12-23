import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { fountainFootprint } from '../src/fountain_reflection.js';
import { groveSectors } from '../src/town_groves.js';
import { worldMirrors } from '../src/pier_mirrors.js';
import { mirrorUniforms, waterBend } from '../src/surface_reflection.js';

function eye(x,y,z,look) {
  const camera = new THREE.PerspectiveCamera(65,1.6,.07,1000);
  camera.position.set(x,y,z);
  camera.lookAt(...look);
  camera.updateMatrixWorld();
  return camera;
}

test('basin scissor includes distorted samples, culls outside scenery and resets across the eye plane', () => {
  const basin = new THREE.Sphere(new THREE.Vector3(0,.584,0),2.4);
  const restrict = fountainFootprint(basin), target = new THREE.WebGLRenderTarget(576,360);
  const camera = eye(0,0,14,[0,.584,0]);
  const prop = new THREE.Mesh(new THREE.BoxGeometry());
  prop.position.set(6,0,-2);prop.updateMatrixWorld();
  restrict(camera,target,[prop]);
  assert.equal(prop.visible,false);
  assert.equal(target.scissorTest,true);
  const {x,y,z:w,w:h} = target.scissor;
  for(let i=0;i<64;i++){
    const angle=i*Math.PI/32;
    const p=new THREE.Vector3(2.4*Math.cos(angle),.584,2.4*Math.sin(angle)).project(camera);
    const u=(.5+.5*p.x)*target.width,v=(.5+.5*p.y)*target.height;
    assert.ok(u-target.width*waterBend>=x && u+target.width*waterBend<x+w);
    assert.ok(v-target.height*waterBend>=y && v+target.height*waterBend<y+h);
  }
  restrict(eye(0,1,0,[0,1,-1]),target,[prop]);
  assert.equal(target.scissorTest,false);
  assert.equal(prop.visible,true);
});

test('the grove range follows the drawing camera, including a return to a previously culled stand', () => {
  const geo = new THREE.BufferGeometry(), pos=[], sectors=groveSectors();
  for(let i=0;i<8;i++){
    const a=(i+.1)*Math.PI/4, x=100*Math.sin(a),z=100*Math.cos(a);
    pos.push(x,0,z,x+.5,0,z,x,2,z);
    sectors.stand(a).push(i*3,i*3+1,i*3+2);
  }
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  const beforeDraw=sectors.finish(geo), merged=geo.clone();
  const mesh=new THREE.Mesh(merged);
  mesh.onBeforeRender=beforeDraw;
  for(const [x,z,stand] of [[0,-1,4],[1,0,2],[0,-1,4]]){
    const camera=eye(0,1,0,[x,1,z]);
    for(let i=0;i<8;i++)mesh.onBeforeRender(null,null,camera,merged);
    const {start,count}=merged.drawRange;
    assert.ok(count>0 && count<geo.index.count);
    const indices=[...merged.index.array.slice(start,start+count)];
    assert.ok(indices.includes(stand*3));
    assert.deepEqual(indices,[...indices].sort((a,b)=>a-b));
  }
  mesh.onBeforeRender(null,null,eye(0,1,0,[1,1,0]),merged);
  assert.equal(merged.drawRange.count,geo.index.count);
  assert.deepEqual(merged.index.array,geo.index.array);
  const version=merged.index.version;
  for(const [x,z] of [[0,1],[-1,0],[0,-1]]){
    mesh.onBeforeRender(null,null,eye(0,1,0,[x,1,z]),merged);
    assert.equal(merged.index.version,version);
    assert.equal(merged.drawRange.count,geo.index.count);
  }
});

test('rain adds one actor-only street pass, independent of the basin and the shadow contacts', () => {
  const camera=eye(0,1.6,8,[0,1,0]),world=new THREE.Group(),scene=new THREE.Scene();
  scene.fog=new THREE.FogExp2(0xffffff,.01);
  world.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()));
  const game={mapKey:'town',qualityLevel:'tablet',camera,world,scene,weather:{p:{wet:0}},
    lighting:{sun:new THREE.DirectionalLight(),sunDir:new THREE.Vector3(0,1,0)}};
  let target=null;const passes=[];
  game.renderer={domElement:{width:1200},shadowMap:{enabled:true},getRenderTarget:()=>target,
    setRenderTarget:r=>{target=r;},getClearAlpha:()=>1,getClearColor:()=>{},setClearColor:()=>{},clear:()=>{},
    render(reflection){
      passes.push([target.texture.name,reflection.children[0].material.colorWrite,
        reflection.children.some(o=>o.name==='Reflected soldier'&&o.visible)]);
    }};
  const geo=new THREE.BoxGeometry(),n=geo.attributes.position.count;
  geo.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(n*4,4));
  for(const name of ['skinWeight','kit','team'])geo.setAttribute(name,new THREE.Float32BufferAttribute(n*4,4));
  for(let i=0;i<n;i++)geo.attributes.skinWeight.setX(i,1);
  const body=new THREE.SkinnedMesh(geo),rootBone=new THREE.Bone();
  body.add(rootBone);body.bind(new THREE.Skeleton([rootBone]));
  const actor={body,rig:{rootBone}},mirror=worldMirrors(game);
  function update(actors){passes.length=0;mirror.update(actors);return passes;}
  try {
    const draw=game.renderer.render;
    let staged;
    game.renderer.render=reflection=>{
      if(target.texture.name!=='Puddle reflection') return;
      staged=reflection.children[0];
      assert.ok(staged.visible && !staged.frustumCulled && !staged.material.colorWrite);
      throw new Error('interrupted');
    };
    assert.throws(()=>mirror.warm([actor]),/interrupted/);
    assert.ok(staged.frustumCulled && staged.material.colorWrite);
    game.renderer.render=draw;
    assert.deepEqual(update([actor]),[['Fountain reflection',true,true]]);
    game.weather.p.wet=.85;
    assert.deepEqual(update([actor]),[['Fountain reflection',true,true],['Puddle reflection',false,true]]);
    assert.equal(mirrorUniforms.puddleActors.value,1);
    assert.deepEqual(update([]),[['Fountain reflection',true,false]]);
    assert.equal(mirrorUniforms.puddleActors.value,0);
    camera.lookAt(0,1.6,20);camera.updateMatrixWorld();
    assert.deepEqual(update([actor]),[['Puddle reflection',false,true]]);
    game.qualityLevel='low';
    assert.deepEqual(update([actor]),[]);
    assert.equal(mirrorUniforms.puddleActors.value,0);
    assert.equal(mirrorUniforms.pierReflection.value,null);
  } finally {mirror.dispose();}
});
