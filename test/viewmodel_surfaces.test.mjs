import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bevelBlock } from '../src/weapon_chamfer.js';
import { ventJacket, socketHead } from '../src/weapon_trim.js';
import { addSling, swingSling } from '../src/viewmodel_sling.js';
import { animateDevice } from '../src/specials_present.js';

test('chamfer keeps all six extrema and every facet faces out', () => {
  const geo=bevelBlock(.07,.05,.2,.002), p=geo.attributes.position, n=geo.attributes.normal;
  geo.computeBoundingBox();
  const size=geo.boundingBox.getSize(new THREE.Vector3()).toArray();
  for (const [i,w] of [.07,.05,.2].entries()) assert.ok(Math.abs(size[i]-w)<1e-7);
  assert.equal(p.count,44*3);
  for(let i=0;i<p.count;i+=3) {
    assert.ok(new THREE.Vector3().fromBufferAttribute(p,i).dot(new THREE.Vector3().fromBufferAttribute(n,i))>0);
  }
});

test('vent passes a ray to the interior, adjacent bridge stops it', () => {
  const jacket=new THREE.Group(), mat=new THREE.MeshStandardMaterial();
  ventJacket(jacket,mat,-.138,-.39,.0235);
  jacket.updateMatrixWorld(true);
  const ray=new THREE.Raycaster(new THREE.Vector3(.10,0,-.36),new THREE.Vector3(-1,0,0),0,.10);
  assert.equal(ray.intersectObject(jacket).length,0);
  ray.ray.origin.z+=.022;
  assert.ok(ray.intersectObject(jacket).length>0);
});

test('socket has a recessed floor and a higher rim', () => {
  const head=new THREE.Mesh(socketHead(.01,.004),new THREE.MeshStandardMaterial());
  const ray=new THREE.Raycaster(new THREE.Vector3(0,0,.1),new THREE.Vector3(0,0,-1));
  const floor=ray.intersectObject(head)[0].point.z;
  ray.ray.origin.x=.006;
  assert.ok(ray.intersectObject(head)[0].point.z-floor>.0008);
});

test('sling deflection moves the web between fixed ends', () => {
  const model={group:new THREE.Group(),parts:{}};
  addSling(model,'ar');
  const mesh=model.parts.sling, p=mesh.geometry.attributes.position, mid=p.count>>1;
  const rest=p.array.slice();
  swingSling(mesh,.02,.08);
  assert.equal(p.getX(0),rest[0]);
  assert.equal(p.getX(p.count-1),rest[3*(p.count-1)]);
  assert.ok(p.getX(mid)>rest[3*mid]+.005);
});

test('device hand animation follows a successful action', () => {
  const ars = {game:{time:12}}, parts = {hook:{},spool:{rotation:{x:0}}}, m = {parts};
  const slot = {grapple:{phase:'idle',t:0,events:[]}};
  animateDevice(ars,m,slot,1/60,false);
  assert.equal(m.devicePressAt,undefined);
  slot.grapple.events = [{type:'fire'}];
  animateDevice(ars,m,slot,1/60,true);
  assert.equal(m.devicePressAt,12);
  const beam = {parts:{cell:{rotation:{z:0}},lens:{scale:new THREE.Vector3()}}};
  animateDevice(ars,beam,{beamFrame:11},1/60,true);
  assert.equal(beam.beamPressAt,undefined);
  animateDevice(ars,beam,{beamFrame:12},1/60,true);
  assert.equal(beam.beamPressAt,12);
});
