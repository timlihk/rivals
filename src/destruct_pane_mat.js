// Materials of broken glass (looks only).
//   crackMaterial()        crack cards on a pane that holds: one instanced quad a crack, a tile of the atlas of
//                          src/destruct_tex.js (aTile: tile, mirror x, mirror y, alpha), cut to its pane in the
//                          vertex shader (aClip: the part of the unit quad that lies on the pane)
//   remnantMaterial(open)  what a broken pane leaves in its frame, drawn in metres from the pane's own size
//                          (aPane: width, height, seed, 1 when tempered; aHit: hit u, hit v, share of the
//                          fringe that stays): jagged blades of plate glass, or a row of crumbs for tempered
//                          glass, with a lit edge. open: the pane was see-through, so there is nothing
//                          between the blades; else a dark room.
//   shardMaterial(game, opacity)  flying and fallen pieces: thin, glossy, with the sun's glint
import * as THREE from 'three';
import { GLASS as G } from './config_glass.js';
import { DEBRIS_MATERIALS } from './config_world.js';

const f = (v) => Number(v).toFixed(4);

export function crackMaterial(map) {
  const mat = new THREE.MeshStandardMaterial({ map, color: 0xeef4f6, transparent: true, depthWrite: false, roughness: 0.25, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aClip;\nattribute vec4 aTile;\nvarying float vCrackA;')
      .replace('#include <uv_vertex>', [
        '#include <uv_vertex>',
        'vec2 crackXY = clamp( position.xy, aClip.xy, aClip.zw );',
        'vec2 crackUv = crackXY * aTile.yz + 0.5;',
        'float crackT = floor( aTile.x + 0.5 );',
        'vec2 crackAt = vec2( mod( crackT, 2.0 ), 1.0 - floor( crackT * 0.5 ) );',
        '#ifdef USE_MAP',
        '  vMapUv = ( crackAt + clamp( crackUv, 0.004, 0.996 ) ) * 0.5;',
        '#endif',
        'vCrackA = aTile.w;',
      ].join('\n'))
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3( crackXY, position.z );');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vCrackA;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.a *= vCrackA;');
  };
  mat.customProgramCacheKey = () => 'dx-crack-v2';
  return mat;
}

const REMNANT_FRAG = `
varying vec2 vPaneUv; varying vec4 vPane; varying vec3 vHit;
float gHash( float n ) { return fract( sin( n * 127.1 + vPane.z * 3.71 ) * 43758.5453 ); }
// glass standing s metres along an edge: teeth of uneven width and height, some cells bare
float gTeeth( float s, float cell, float H, float salt ) {
  float x = s / cell + salt * 13.7, c = floor( x ), fr = x - c;
  float tip = 0.18 + 0.64 * gHash( c + salt * 17.0 );
  float ht = gHash( c * 1.7 + salt * 5.0 );
  ht = ht * ht * H * step( 0.22, gHash( c * 2.3 + salt ) );
  return ht * ( fr < tip ? fr / tip : ( 1.0 - fr ) / ( 1.0 - tip ) );
}
float gFringe( float s, float salt, float H, float K ) {
  return max( max( gTeeth( s, 0.05 * K, H * 0.28, salt ), gTeeth( s, 0.12 * K, H * 0.6, salt + 3.1 ) ), gTeeth( s, 0.29 * K, H, salt + 7.7 ) );
}
`;

export function remnantMaterial(open) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, transparent: open, depthWrite: !open, side: open ? THREE.DoubleSide : THREE.FrontSide,
    polygonOffset: !open, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const F = G.fringe, col = G.col;
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aPane;\nattribute vec3 aHit;\nvarying vec2 vPaneUv;\nvarying vec4 vPane;\nvarying vec3 vHit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaneUv = position.xy;\nvPane = aPane;\nvHit = aHit;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + REMNANT_FRAG)
      .replace('#include <map_fragment>', [
        'vec2 gP = vPaneUv * vPane.xy;',
        'vec2 gD = vPane.xy * 0.5 - abs( gP );',
        'float gTemp = step( 0.5, vPane.w );',
        'float gMin = min( vPane.x, vPane.y );',
        `float gNear = mix( ${f(F.nearHit[0])}, 1.0, smoothstep( 0.15, ${f(F.nearHit[1])}, distance( gP, vHit.xy ) ) );`,
        `float gH = mix( min( ${f(F.depth)}, ${f(F.share)} * gMin ) * gNear, min( ${f(F.tempered)}, ${f(F.share)} * gMin ), gTemp ) * vHit.z;`,
        'float gK = mix( clamp( gMin / 1.2, 0.3, 1.0 ), 0.22, gTemp );',
        'float gA = gFringe( gP.y, gP.x > 0.0 ? 1.0 : 2.0, gH, gK ) - gD.x;',
        'float gB = gFringe( gP.x, gP.y > 0.0 ? 3.0 : 4.0, gH * ( gP.y > 0.0 ? 1.0 : 1.25 ), gK ) - gD.y;',
        'float gRem = max( gA, gB );',
        'float gPx = max( fwidth( gRem ), 1e-5 );',
        'float gGlass = smoothstep( -gPx, gPx, gRem );',
        'float gEdge = gGlass * ( 1.0 - smoothstep( 0.0, gPx * 1.5 + 0.0035, gRem ) );',
        // fractures between the blades: the wide teeth's own cell borders, inside the glass only
        'float gS = gA > gB ? gP.y : gP.x;',
        'float gCell = abs( fract( gS / ( 0.29 * gK ) + ( gA > gB ? ( gP.x > 0.0 ? 1.0 : 2.0 ) : ( gP.y > 0.0 ? 3.0 : 4.0 ) ) * 13.7 + 7.7 * 13.7 ) - 0.5 );',
        'float gLine = gGlass * smoothstep( 0.5 - max( fwidth( gS ) / ( 0.29 * gK ), 0.004 ) * 1.2, 0.5, gCell ) * 0.45;',
        `vec3 gTint = mix( vec3( ${f(col[0] * 0.3)}, ${f(col[1] * 0.3)}, ${f(col[2] * 0.3)} ), vec3( 0.34, 0.42, 0.42 ), gTemp * 0.8 );`,
        `vec3 gCol = mix( gTint, vec3( ${f(col[0] * 1.25)}, ${f(col[1] * 1.25)}, ${f(col[2] * 1.25)} ), max( gEdge * 0.8, gLine ) );`,
        open
          ? 'if ( gGlass < 0.02 ) discard;\ndiffuseColor = vec4( gCol, gGlass * mix( 0.34 + 0.5 * max( gEdge, gLine ), 0.8, gTemp ) );'
          : 'vec3 gRoom = vec3( 0.0050, 0.0056, 0.0064 ) * ( 0.5 + 1.0 * ( vPaneUv.y + 0.5 ) );\ndiffuseColor = vec4( mix( gRoom, gCol, gGlass * mix( 0.62 + 0.38 * max( gEdge, gLine ), 0.9, gTemp ) ), 1.0 );',
      ].join('\n'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( 1.0, mix( 0.1, 0.55, gTemp ), gGlass );');
  };
  mat.customProgramCacheKey = () => 'dx-remnant-v1-' + (open ? 'open' : 'room');
  return mat;
}

export function shardMaterial(game, opacity = 0.42) {
  const GM = DEBRIS_MATERIALS.glass;
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.06, metalness: 0.1, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: GM.envMapIntensity });
  const sun = new THREE.Vector3(0.4, 0.8, 0.4).normalize(), power = { value: 1 };
  mat.onBeforeCompile = (shader) => {
    const fx = game && game.fx;
    shader.uniforms.uSunDir = { value: fx && fx._shardSun ? fx._shardSun : sun };
    shader.uniforms.uSunPower = fx && fx._shardSunPower ? fx._shardSunPower : power;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vShardWPos;\nvarying vec3 vShardWNorm;')
      .replace('#include <worldpos_vertex>', [
        '#include <worldpos_vertex>',
        'vec4 shWp = vec4( transformed, 1.0 );',
        'vec3 shN0 = objectNormal;',
        '#ifdef USE_INSTANCING',
        '  shWp = instanceMatrix * shWp;',
        '  shN0 = mat3( instanceMatrix ) * shN0;',
        '#endif',
        'vShardWPos = ( modelMatrix * shWp ).xyz;',
        'vShardWNorm = normalize( mat3( modelMatrix ) * shN0 );',
      ].join('\n'));
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSunDir;\nuniform float uSunPower;\nvarying vec3 vShardWPos;\nvarying vec3 vShardWNorm;')
      .replace('#include <opaque_fragment>', [
        'vec3 shN = normalize( gl_FrontFacing ? vShardWNorm : -vShardWNorm );',
        'vec3 shV = normalize( cameraPosition - vShardWPos );',
        'vec3 shL = dot( uSunDir, uSunDir ) > 1e-6 ? normalize( uSunDir ) : vec3( 0.0, 1.0, 0.0 );',
        'vec3 shH = normalize( shL + shV );',
        `float shSpec = pow( max( dot( shN, shH ), 0.0 ), ${f(GM.sparklePower)} ) * ${f(GM.sparkleGain)} * uSunPower;`,
        `float shFres = pow( 1.0 - clamp( abs( dot( shN, shV ) ), 0.0, 1.0 ), 3.0 ) * ${f(GM.fresnelGain)};`,
        'outgoingLight += vec3( 1.0, 0.99, 0.95 ) * shSpec + vec3( 0.64, 0.84, 0.98 ) * shFres * ( 0.35 + 0.65 * uSunPower );',
        'diffuseColor.a = clamp( diffuseColor.a + shFres * 0.35 + min( shSpec * 0.40, 0.55 ), 0.0, 0.96 );',
        '#include <opaque_fragment>',
      ].join('\n'));
  };
  mat.customProgramCacheKey = () => 'dx-glass-piece-v1';
  return mat;
}
