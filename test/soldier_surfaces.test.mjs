import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { kitAttribute } from '../src/soldier_atlas.js';
import { reflectionGeometry } from '../src/soldier_mirror.js';
import { soldierStates, soldierSurfaces } from '../src/soldier_surfaces.js';

test('mirror clustering retains normalized skin weights, live joint IDs and both sides of a joint', () => {
  const g = new THREE.BufferGeometry();
  const pos = new THREE.Float32BufferAttribute([0,0,1, .001,0,1, .08,0,1, 0,.08,1, .002,0,1],3);
  g.setAttribute('position',pos);
  g.setAttribute('normal',new THREE.Float32BufferAttribute(pos.count*3,3));
  g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute([2,0,0,0, 2,0,0,0, 2,0,0,0, 2,0,0,0, 3,0,0,0],4));
  g.setAttribute('skinWeight',new THREE.Uint8BufferAttribute(Array.from({length:5},()=>[200,55,0,0]).flat(),4,true));
  g.setAttribute('kit',kitAttribute('sm002_equipment',pos));
  g.setAttribute('team',new THREE.Float32BufferAttribute(pos.count*4,4));
  g.setIndex([0,2,3, 1,0,2, 4,2,3]);
  const proxy=reflectionGeometry(g);
  assert.equal(proxy.attributes.position.count,4);
  assert.deepEqual([...proxy.index.array],[0,1,2,3,1,2]);
  assert.equal(proxy.attributes.skinWeight.getX(0),200/255);
  assert.equal(proxy.attributes.skinIndex.getX(3),3);
  assert.equal(proxy.attributes.kit.getX(0),1);
  assert.ok(Math.abs(proxy.attributes.kit.getW(0)*2-1)<.005);
});

test('boot contact clips to support and disappears with a hidden, airborne or covered rig', () => {
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera();
  const root=new THREE.Group(), ankle=new THREE.Object3D(), toe=new THREE.Object3D();
  ankle.position.set(.035,.09,0);toe.position.set(.035,.02,-.1);
  root.add(ankle,toe);scene.add(root);camera.position.set(0,1.6,2);
  const side={foot:ankle,toe}, st={ready:true,body:{visible:true},rig:{neck:root,side:{l:side,r:side}}};
  soldierStates.set(root,st);
  let visible=true, grounded=true;
  const solid={minX:0,maxX:.2,maxY:0,minZ:-1,maxZ:1};
  const physics={losVec:()=>visible,raycast(x,y,z,dx,dy,dz,dist,out){
    Object.assign(out,{solid,t:y,ny:1});return grounded;
  }};
  const update=soldierSurfaces({scene,camera,physics}), mesh=scene.getObjectByName('Boot contacts');
  assert.deepEqual(update(true),[st]);assert.equal(mesh.geometry.drawRange.count,12);
  for(let i=0;i<8;i++) assert.ok(mesh.geometry.attributes.position.getX(i)>=0);
  assert.deepEqual(update(false),[],'no mirror on the map: contacts only');assert.equal(mesh.visible,true);
  camera.position.z=30;assert.deepEqual(update(true),[],'too far for the mirrors');assert.equal(mesh.visible,true,'boots still touch the ground');
  camera.position.z=2;grounded=false;update(true);assert.equal(mesh.visible,false);
  grounded=true;visible=false;assert.deepEqual(update(true),[]);assert.equal(mesh.visible,false);
  visible=true;root.visible=false;assert.deepEqual(update(true),[]);assert.equal(mesh.visible,false);
});
