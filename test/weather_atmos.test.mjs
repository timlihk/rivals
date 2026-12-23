import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import './helpers/map_harness.mjs';
import { WIND_PROPS as P, ATMOS, RAIN_DETAIL } from '../src/config_world.js';
import { airU } from '../src/pier_air.js';

const { Atmosphere } = await import('../src/weather_atmos.js');
const { RoofDrips } = await import('../src/weather_drips.js');
const { Precipitation } = await import('../src/weather_particles.js');
const { addWindProps } = await import('../src/props_wind_fabric.js');
const { WorldBuilder } = await import('../src/geo.js');
const bounds = { minX: -32, maxX: 32, minZ: -22, maxZ: 22 };
const cam = new THREE.Vector3(), sun = new THREE.Vector3(0,1,0), white = new THREE.Color(1,1,1);
const frame = (a, wet=0, shelter=0) => a.update(1/60, 1, cam, 5, wet, shelter, sun, white, white, 0.01, 0.001);

test('all atmospheric tiers respect buffer capacity and represent every active chimney', () => {
  const a = new Atmosphere(new THREE.Scene());
  a.onMap('town', bounds, Array.from({length:9}, (_,i) => ({x:i*4,y:2,z:0})));
  assert.equal(a.smokeU.uAlpha.value, ATMOS.maps.town.smokeAlpha);
  for (const tier of ['low','medium','high','ultra']) {
    a.setQuality(tier); frame(a,0,1);
    assert.equal(a.motes.visible,tier!=='low');
    assert.equal(a.birds.visible,tier!=='low');
    const src = a.smoke.geometry.attributes.aEmit, visible = new Set();
    for (let i=0;i<a.smoke.geometry.instanceCount;i++) visible.add(Math.round(src.getX(i)/4));
    assert.equal(visible.size,9);
    for (const mesh of a.group.children) assert.ok(mesh.geometry.instanceCount<=mesh.geometry.attributes.aSeed.count);
  }
  frame(a); assert.equal(a.motes.visible,false);
  // The live ground list is empty, so the wet fade is pinned against a
  // temporary pier entry: pier is outdoor and is not a litter map (town's litter stays up in the wind).
  const savedGround = ATMOS.ground.maps;
  try {
    ATMOS.ground.maps = ['pier'];
    a.onMap('pier', bounds, []); frame(a); assert.equal(a.smoke, null); assert.ok(a.ground.visible);
    assert.equal(a.smokeU.uAlpha.value, ATMOS.smoke.alpha);
    frame(a, 1); assert.equal(a.ground.visible, false); assert.equal(a.litter.visible, false);
  } finally {
    ATMOS.ground.maps = savedGround;
  }
  a.onMap('pier', bounds, []); frame(a); assert.equal(a.ground.visible, false, 'the live list shows no dust');
  a.onMap('other',bounds,[]); frame(a,0,1); assert.ok(a.group.children.every(mesh=>!mesh.visible));
});

test('roof drips end at their landing surface, share rain time, and disappear on a map switch', () => {
  const scene=new THREE.Scene(), p=new Precipitation(scene,100,10), d=new RoofDrips(scene,p);
  assert.equal(p.drops.geometry.attributes.aSeed,p.splashes.geometry.attributes.aSeed);
  d.onMap([{x:1,y:4,z:-3,width:2}],{groundY:()=>1});
  assert.equal(d.material.uniforms.uTime,p.u.uTime);
  const origins=d.mesh.geometry.attributes.aEdge;
  for(let i=0;i<origins.count;i++) {
    assert.ok(Math.abs(origins.getX(i)-1)<=1);
    assert.equal(origins.getY(i),4); assert.equal(origins.getW(i),1);
  }
  d.configure(true,0.35); assert.equal(d.mesh.geometry.instanceCount,Math.ceil(RAIN_DETAIL.perEdge*.35));
  d.configure(false,1); assert.equal(d.mesh.visible,false);
  d.onMap([],{}); assert.equal(d.mesh,null);
});

test('fabric and utility lines are batched, anchored visual geometry outside physics', () => {
  for (const key of Object.keys(ATMOS.maps)) {
    const b=new WorldBuilder(); addWindProps(b,key);
    assert.equal(b.colliders.length,0);
    for (const [mat,geos] of b.batches) for (const g of geos) {
      const a=g.attributes.aFlex, n=g.attributes.position.count;
      assert.equal(a.count,n);
      if(mat.name==='weather-wire') {
        assert.equal(a.getX(0),0); assert.ok(Math.abs(a.getX(n-1))<1e-6);
        assert.ok(Math.max(...a.array)<=P.cable.motion+1e-6);
      }
    }
  }
});

// Iron Bridge ground dust. A streamer used to be an unlit camera-facing disc: it stood on the road (lifted
// by half its drawn size, so the road no longer cut it) but stayed bright in the truss's shadow, read as a
// pale blob, was cut by barriers and perched on truck roofs and truss chords. It now
//   - is lit by the sun's shadow map at its own corners, so shade gets sky light alone,
//   - fades out where the cover map shows a step within its reach, so it lies on open ground only,
//   - is drawn low and long and torn into wisps by noise on the tiers that can afford it; the tablet and
//     low keep the disc's one smoothstep and a linear thinning, so their pixels cost no more than before.
test('ground dust streamers are shaded by the sun, stay on open ground and keep their wisps off the tablet', () => {
  const a = new Atmosphere(new THREE.Scene());
  const m = a.ground.material, vs = m.vertexShader, fs = m.fragmentShader, u = m.uniforms;
  assert.match(vs, /float\s+drawn\s*=\s*max\(sz,\s*dist0\s*\*\s*uPx\s*\*\s*1\.2\)/, 'the drawn size is the billboard size');
  assert.match(vs, /y\s*\+\s*0\.5\s*\*\s*drawn\s*\*\s*tall/, 'the centre is lifted by half the drawn height');
  assert.match(vs, /bill\(p,\s*position\.xy\s*\*\s*vec2\([^)]*tall\),\s*drawn,/, 'the billboard is drawn at that size');
  assert.match(vs, /unpackRGBAToDepth\(texture2D\(uSunMap,\s*sc\.xy\)\)/, 'the sun shadow map is read per corner');
  assert.equal(u.uSunMap, airU.pierDepth, 'the shadow map uniform is the shared one');
  assert.equal(u.uToShadow, airU.pierToShadow, 'and so is its matrix');
  assert.match(vs, /jump\s*=\s*max\(jump,\s*abs\(roofAt\(/, 'the cover map is searched round the streamer for a step');
  assert.match(vs, /float\s+open\s*=\s*1\.0\s*-\s*smoothstep\(/, 'a step fades it out');
  assert.match(vs, /vCol\s*=\s*uAlbedo\s*\*\s*\(uAmb\s*\+\s*uSun\s*\*\s*vis/, 'shade gets the ambient term alone');
  assert.match(fs, /#ifdef DUST_RICH[\s\S]*puffNoise/, 'the wisps are noise, compiled in on the rich tiers only');
  const cheap = fs.slice(fs.indexOf('#else'));
  assert.match(cheap, /float a = \(1\.0 - smoothstep\(0\.1, 1\.0, r\)\)/, 'the other tiers keep the disc\'s one smoothstep');
  assert.doesNotMatch(cheap, /puffNoise|exp\(/, 'and neither noise nor an exponential');
  const wisp = vs.indexOf('vWisp = ');
  assert.ok(wisp > 0 && vs.lastIndexOf('#ifdef DUST_RICH', wisp) > vs.lastIndexOf('#endif', wisp), 'the wisps\' offset is worked out on the rich tiers only');
  // the tier switch: medium and above, never the tablet or low
  a.onMap('bridge', bounds, []);
  for (const [tier, rich] of [['low', false], ['tablet', false], ['medium', true], ['high', true], ['ultra', true]]) {
    a.setQuality(tier);
    assert.equal(Object.hasOwn(m.defines, 'DUST_RICH'), rich, tier);
  }
  // the bridge has no interiors: the indoor motes stay off, and stay off under its catwalk (shelter 1)
  a.setQuality('high'); frame(a);
  assert.equal(a.motes.visible, false, 'no motes on a map without interiors');
  frame(a, 0, 1);
  assert.equal(a.motes.visible, false, 'not under cover either');
  // per frame: the haze and sun colours reach the shader, and the shade is used only when a shadow map exists
  frame(a);
  assert.ok(a.ground.visible, 'dry and windy: the streamers are drawn');
  assert.ok(u.uAmb.value.r > 0 && u.uSun.value.r > 0);
  assert.equal(u.uSunK.value, 0, 'no shadow map in this test: nothing to shade with');
  const map = new THREE.Texture();
  airU.pierDepth.value = map;
  try { frame(a); assert.equal(u.uSunK.value, 1); } finally { airU.pierDepth.value = null; }
  frame(a, 1); assert.equal(a.ground.visible, false, 'wet ground: none');
});
