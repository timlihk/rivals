import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { boxGeo, WorldBuilder } from '../src/geo.js';
import { pierMaterials } from '../src/pier_materials.js';
import { beginWorld, twinMaterial } from '../src/destruct_registry.js';
import { crate } from '../src/world.js';
import { waterPlane } from '../src/prefabs.js';
import { Water } from '../src/water.js';

test('fabricated Pier bevels reach the requested dimensions and have nondegenerate edge faces',()=>{
  const g=boxGeo(1,2,3,.05,0,0,0,true);
  g.computeBoundingBox();
  assert.deepEqual(g.boundingBox.min.toArray(),[-.5,-1,-1.5]);
  assert.deepEqual(g.boundingBox.max.toArray(),[.5,1,1.5]);
  const p=g.attributes.position,a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
  for(let i=0;i<g.index.count;i+=3) {
    a.fromBufferAttribute(p,g.index.getX(i));b.fromBufferAttribute(p,g.index.getX(i+1));c.fromBufferAttribute(p,g.index.getX(i+2));
    assert.ok(b.sub(a).cross(c.sub(a)).lengthSq()>0);
  }
});

test('Pier crate detailing keeps the original solid and the destructible index span',()=>{
  const base={wood:new THREE.MeshStandardMaterial()},pier=pierMaterials(base);
  const build=M=>{
    const b=new WorldBuilder();beginWorld(b,M);crate(b,M,2,3,.8,{ry:.3});
    return {solids:b.colliders,world:b.build()};
  };
  const old=build(base),fresh=build(pier);
  assert.deepEqual(old.solids,fresh.solids);
  assert.equal(base.crateBoard,undefined);
  assert.equal(pierMaterials(base),pier);
  const mat=twinMaterial(pier.crateBoard);
  assert.ok(fresh.world.children.find(o=>o.material===mat));
  assert.equal(mat.onBeforeCompile,pier.crateBoard.onBeforeCompile);
  const reg=fresh.world.userData.destruct;
  assert.equal(reg.props.length,1);
  assert.deepEqual(reg.props[0].range,[0,reg.meshes.get(mat).geometry.index.count,true]);
  // since round 6 every map's crate carries the braces and mid rails, so the Pier's has no fewer triangles
  assert.ok(reg.props[0].range[1]>=old.world.userData.destruct.props[0].range[1]);
});

test('the Pier sea keeps the original contact plane for shots and spent casings',()=>{
  const base={water:new THREE.MeshStandardMaterial()};
  const find=materials=>{
    const b=new WorldBuilder();waterPlane(b,materials,800,-1.6);
    return -new Water(b.build(), base.water).cast(0,0,0,0,-1,0,5).start;
  };
  const y=find(pierMaterials(base));
  assert.ok(Math.abs(y+1.6)<1e-6);
  assert.equal(y,find(base));
});

test('tablet retains the desktop Pier lighting and medium reduces each expensive pass', async () => {
  const { pierEffects } = await import('../src/config_pier.js');
  const full = pierEffects('high');
  const tablet = pierEffects('tablet');
  for (const key of ['lamps','bounce','detail','mirrorWidth','mistSteps','aoScale','aoSamples','bloomScale']) assert.equal(tablet[key],full[key],key);
  // the tablet takes the cheaper forms of the wet apron and the lens: one mirror tap, no rain rings, glare veil only
  assert.deepEqual([tablet.wetTaps,tablet.ripples,tablet.lens],[1,0,1]);
  assert.deepEqual([full.wetTaps,full.ripples,full.lens],[3,1,2]);
  for (const key of ['mirrorWidth','mistSteps','aoScale','aoSamples','bloomScale']) {
    assert.ok(pierEffects('medium')[key] > 0 && pierEffects('medium')[key] < full[key], key);
  }
  assert.equal(pierEffects('low').mirrorWidth,0);
  assert.equal(pierEffects('low').mistSteps,0);
  assert.equal(pierEffects('ultra').mistSteps,0);
});
