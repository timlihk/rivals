// Baked vertex colours keep each hull in one draw call (the grapple head unlit, the drone lit).
import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

import {SPECIALS_FX as F} from './config_specials.js';
import {airframeParts, rotorCentres, LAMP_Y} from './drone_airframe.js';
import {ROTOR, TEAM} from './config_drone_look.js';
import {bakeParts} from './drone_bake.js';
import {droneTextures, rotorTexture} from './drone_textures.js';
import {bombParts} from './dronebomb_model.js';

const solid = new T.MeshBasicMaterial({vertexColors: true});
const shell = 0xd5e2dc;
let head;
const lampMaterials = [0x29caff, 0xff3e38].map(color => new T.ShaderMaterial({
  uniforms: {tint: {value: new T.Color(color)}},
  transparent: true,
  depthWrite: false,
  vertexShader: `void main(){vec4 mv=modelViewMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*mv;gl_PointSize=clamp(30./max(.1,-mv.z),2.5,10.);}`,
  fragmentShader: `uniform vec3 tint;void main(){float r=length(gl_PointCoord-.5)*2.;
    if(r>1.)discard;gl_FragColor=vec4(mix(tint,vec3(1.),.7*(1.-smoothstep(.0,.3,r))),1.-smoothstep(.24,1.,r));}`,
}));
function bake(parts) {
  const geos = parts.map(([geometry, color, x, y, z, rx = 0, ry = 0, rz = 0]) => {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    geo.rotateX(rx);
    geo.rotateY(ry);
    geo.rotateZ(rz);
    geo.translate(x, y, z);
    const c = new T.Color(color), n = geo.attributes.position.count, rgb = new Float32Array(n * 3);
    const norm = geo.attributes.normal;
    for (let i = 0; i < n; i++) {
      const shade = .74 + .22 * norm.getY(i) + .04 * norm.getX(i);
      rgb.set([c.r * shade, c.g * shade, c.b * shade], i * 3);
    }
    geo.setAttribute('color', new T.BufferAttribute(rgb, 3));
    return geo;
  });
  return mergeGeometries(geos);
}
const box = (w, h, d) => new T.BoxGeometry(w, h, d);
const disk = (r, h) => new T.CylinderGeometry(r, r, h, 8);
// The drone: the parts of src/drone_airframe.js baked into one textured mesh (one draw; the teams differ in their
// vertex colours only), four translucent rotor discs (motion blur of the spinning props, one instanced draw) and the
// nav lights. Everything is made once, by the first drone (specials_draw.js prepare, before the match).
let kit;
function geometries(baked) {
  const share = {position: 3, normal: 3, uv: 2};
  for (const [name, size] of Object.entries(share)) share[name] = new T.BufferAttribute(baked[name], size);
  const index = new T.BufferAttribute(baked.index, 1);
  return baked.colors.map(rgb => {
    const geo = new T.BufferGeometry();
    for (const [name, attribute] of Object.entries(share)) geo.setAttribute(name, attribute);
    geo.setAttribute('color', new T.BufferAttribute(rgb, 3));
    return geo.setIndex(index);
  });
}
function droneKit() {
  const frame = new T.MeshStandardMaterial({vertexColors: true, roughness: 1, metalness: 1, ...droneTextures()});
  if (!frame.map) frame.setValues({roughness: .6, metalness: .1}); // no canvas (tests)
  // no highlight: a glossy disc mirrored as much light as the blur takes away and vanished against sunlit ground
  const disc = new T.MeshLambertMaterial({color: ROTOR.colour, alphaMap: rotorTexture(), transparent: true, depthWrite: false, side: T.DoubleSide});
  const lamps = new T.BufferGeometry();
  lamps.setAttribute('position', new T.Float32BufferAttribute(rotorCentres().flatMap(([x, , z]) => [x, LAMP_Y - .01, z]), 3));
  return {
    frame, disc, lamps,
    hulls: geometries(bakeParts(airframeParts(), TEAM)),
    bomb: geometries(bakeParts(bombParts(), [TEAM[0]]))[0],
    rotor: new T.CircleGeometry(F.droneRotor, 28).rotateX(-Math.PI / 2),
  };
}
export function quad(team) {
  const group = new T.Group();
  kit ||= droneKit();
  const body = new T.Mesh(kit.hulls[team], kit.frame);
  body.castShadow = true; // its shadow on the ground under a hover
  body.receiveShadow = true; // the hull shades the gun, and a drone in a building's shade is not sunlit
  const props = new T.InstancedMesh(kit.rotor, kit.disc, 4);
  props.frustumCulled = false;
  const lights = new T.Points(kit.lamps, lampMaterials[team]);
  const bomb = new T.Mesh(kit.bomb, kit.frame); // the grenade it carries
  bomb.receiveShadow = true;
  group.add(body, props, lights, bomb);
  group.visible = false;
  group.userData.pose = (rec, angle) => {
    body.geometry = kit.hulls[rec.team];
    lights.material = lampMaterials[rec.team];
    bomb.visible = rec.bomb !== false;
    rotorCentres().forEach(([x, y, z, spin], i) => {
      rotor.rotation.y = angle * BLUR_ALIAS * spin;
      rotor.position.set(x, y, z);
      rotor.updateMatrix();
      props.setMatrixAt(i, rotor.matrix);
    });
    props.instanceMatrix.needsUpdate = true;
  };
  return group;
}
// The discs turn at a fraction of the real rate: the slow drift of the ghost blades a camera sees.
const BLUR_ALIAS = .12;
const rotor = new T.Object3D();
export function hookHead() {
  if (!head) {
    const parts = [[disk(.026, .12), 0xffb941, 0, 0, 0]];
    for (let i = 0; i < 3; i++) {
      const a = i * 2 * Math.PI / 3, x = Math.cos(a), z = Math.sin(a);
      parts.push(
          [box(.074, .019, .021), 0xffc05a, x * .039, .046, z * .039, 0, -a],
          [box(.023, .063, .023), shell, x * .068, .024, z * .068]);
    }
    head = bake(parts);
  }
  return new T.Mesh(head, solid);
}
