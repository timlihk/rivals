// Visual effects: particles, tracers, bullet decals, debris, explosions, flash lights, and the gun effects
// (impacts by material, spent cases, muzzle flash / smoke of every shooter: src/impact_fx.js, src/fx_*.js).
// Events for sound: fx.on('impact', fn) { x, y, z, nx, ny, nz, material, big } and fx.on('casing', fn)
// { x, y, z, material, speed, type, first }. The payload is one reused object; listeners must read it
// before they return, and must not throw.
import { Water } from './water.js';
import * as THREE from 'three';
import { compileAsyncCapped } from './load_warm.js';
import { fragBurst } from './fx_blast.js';
import { motionScreenFlashMul, motionExplosionFlashMul } from './access_motion.js';
import { visualSeed } from './ricochet_rule.js';
import { FlightStreaks } from './fx_tracers.js';
import { PARTICLES, SMOKE, RICOCHET, SHOT_PRESENT } from './config_gunfeel.js';
import { particleAtlas, photoSmoke, sootTexture, TILE } from './fx_atlas.js';
import { Fireballs } from './fx_fireball.js';
import { FlameJets } from './fx_jet.js';
import { SunProbe } from './fx_sun.js';
import { DroneFx } from './fx_drone.js';
import { quad } from './specials_world_models.js';
import { BurnPatches } from './fx_burn.js';
import { Particles } from './fx_particles.js';
import { BulletHoles } from './fx_decals.js';
import { Casings } from './fx_casings.js';
import { WORLD_FLASH, pickLightSlot, rocketLightIntensity } from './muzzle_light.js';
import { ROCKET_LIGHT } from './config_lighting.js';
import { ShotFx } from './fx_shot.js';
import { impactEffect } from './impact_fx.js';
import { fitContact, vehicleContact } from './fx_contact.js';
import { impactFinish, decalAllowed, solidUnder } from './impact_material.js';
import { tierCap, FX_TABLET } from './config_fx_tablet.js';

import { ContactWorld, contactTick, resetContact, ticks } from './loose_contact.js';
import { initSettle, resetSettle, beginBoxSettle, stepSettle } from './loose_settle.js';
import { CONTACT } from './config_contacts.js';
import { BLAST } from './config_combat.js';
import { WADE } from './config_move.js';
import { DESTRUCT, DEBRIS_MATERIALS } from './config_world.js';

import { shelter } from './weather_cover.js';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _e = new THREE.Euler();
const contactPoint = new THREE.Vector3(), contactNormal = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color(), _c2 = new THREE.Color();
const ZAX = new THREE.Vector3(0, 0, 1);
const SMOKE_COL = new THREE.Color(0.7, 0.7, 0.7);
const TINY = new THREE.Color(0.8, 0.85, 0.9);
const SPARK_DEF = new THREE.Color(4, 2.2, 0.8);
const C_ASH = new THREE.Color(0.5, 0.55, 0.55);
const _splash = { pos: null, vel: null, life: 0.3, size0: 0.012, size1: 0.006, color: TINY, alpha: 0.7, additive: false, gravity: 9.8, drag: 0, tile: 0, stretch: 0.03, rot: undefined, rotVel: 0, fadeIn: 0, floor: undefined };
const _ev = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, material: '', big: false, ricochet: null };
const _case = { x: 0, y: 0, z: 0, material: '', speed: 0, type: '', first: false };
const MAX_Q = 'ultra';
const _o = { pos: null, vel: null, color: null, life: 0, size0: 0, size1: 0, alpha: 1, additive: false, gravity: 0, drag: 0, rot: undefined, rotVel: 0, fadeIn: 0, floor: undefined, tile: 0, open: undefined, warm: 0, warmDur: 0.15 };

export class FX {
  constructor(scene, S, D, physics, game = null) {
    this.scene = scene; this.S = S; this.D = D; this.game = game;
    this.group = new THREE.Group();
    this.group.userData.noAO = true;
    scene.add(this.group);
    this.quality = (game && game.qualityLevel) || 'high';
    this.listeners = { impact: [], casing: [] };

    // batched particles (all sprites), bullet holes, spent cases, shot effects of every shooter
    this.atlas = particleAtlas(S);
    this.soot = sootTexture();
    this.particles = new Particles(this.atlas, PARTICLES.cap[MAX_Q], game);
    for (const m of this.particles.meshes) this.group.add(m);
    this.fireballs = new Fireballs(this.particles, game);
    this.group.add(this.fireballs.mesh);
    this.drones = new DroneFx(this, (team) => { try { return quad(team); } catch { return null; } });
    this.sunProbe = new SunProbe();
    this.particles.sunAt = this.fireballs.sunAt = (p, size) => this.sunProbe.at(p, size > PARTICLES.light.tall ? Math.min(PARTICLES.light.rise, size * 0.6) : 0);
    this.jets = new FlameJets(this);
    this.group.add(this.jets.mesh);
    this.burns = new BurnPatches(this);
    this.group.add(this.burns.flames.mesh);
    this.jets.onLand = (p, n) => this.burns.feed(p, n);
    this.fireballs.load(this.quality === 'low' || this.quality === 'tablet', (sheet, flipY) => {
      photoSmoke(this.atlas, sheet, flipY);
      this.game?.renderer?.initTexture?.(this.atlas);
    }).catch(() => {}); // no sheet: the procedural particles carry the blast alone
    this.tiles = new Map([[S.puff, TILE.puff], [S.smoke, TILE.smoke], [S.glow, TILE.glow], [S.flash, TILE.flash]]);
    this.holes = new BulletHoles(this.group);
    this.casings = new Casings(this.group, this);
    this.shots = new ShotFx(this);
    this.physics = physics;
    // Set the active light count with the preset before prewarming. A shot only changes uniforms.
    this.lights = [];
    for (let i = 0; i <= WORLD_FLASH.remote.ultra; i++) {
      const l = new THREE.PointLight(0xffc27a, 0, 14, 2);
      // AO hides the effects geometry. Keep its lights on the scene so
      // switching passes doesn't invalidate every lit material's program
      // selection. Compiling the group against the scene also counts them once.
      scene.add(l);
      this.lights.push({ light: l, life: 0, max: 1, peak: 0, bornDraw: null, hold: 0, fresh: false, prio: 0, held: false });
    }
    this._tracked = Array.from({ length: 2 }, () => ({ pos: new THREE.Vector3(), color: ROCKET_LIGHT.color, intensity: 0, dist: ROCKET_LIGHT.dist, prio: ROCKET_LIGHT.prio, d2: 0 }));
    this._trackedN = 0;
    this._lightTime = 0;
    const q0 = this.quality; this.quality = null; this.setQuality(q0);

    this.streaks = new FlightStreaks(this.group, game, this.atlas);
    this.streaks.cap = this.quality === 'tablet' ? FX_TABLET.tracers : this.streaks.slots.length;
    this.tracers = this.streaks.slots;
    // textured decals (scorch marks); bullet holes are this.holes
    this.decals = [];
    this.decalIdx = 0;
    const dg = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshStandardMaterial({ map: D.scorch, transparent: true, depthWrite: false, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
      const mesh = new THREE.Mesh(dg, mat);
      mesh.visible = false; mesh.receiveShadow = true;
      mesh.renderOrder = -1; // soot lies under craters and bullet holes
      this.group.add(mesh);
      this.decals.push(mesh);
    }
    const dk = new THREE.Mesh(dg, this.decals[0].material.clone());
    dk.material.opacity = 0; dk.scale.setScalar(1e-4); dk.frustumCulled = false; this.group.add(dk);

    // debris (pooled, capped: instanced boxes, faceted chips, and glossy translucent glass shards)
    this.maxDebris = 220;
    this.debris = []; // live entries (pooled objects from debPool)
    this.debPool = [];
    for (let i = 0; i < this.maxDebris; i++) this.debPool.push(initSettle({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), s: new THREE.Vector3(), c: new THREE.Color(), life: 0, max: 1, floor: 0, material: 'wood', glass: false }));
    const debMat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 });
    debMat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aDebMat;\nvarying vec2 vDebMat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDebMat = aDebMat;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vDebMat;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(vDebMat.x, 0.04, 1.0);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = clamp(vDebMat.y, 0.0, 1.0);');
    };
    debMat.customProgramCacheKey = () => 'fx-debris-pbr-v1';
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.debMatAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.maxDebris * 2), 2);
    this.debMatAttr.setUsage(THREE.DynamicDrawUsage);
    boxGeo.setAttribute('aDebMat', this.debMatAttr);
    this.debMesh = new THREE.InstancedMesh(boxGeo, debMat, this.maxDebris);
    // Faceted chips catch the light as they tumble. Rectangular fragments from
    // existing destructibles retain their geometry and all three draws share one cap.
    const fragment = new THREE.IcosahedronGeometry(.61,0);
    const vertices = fragment.attributes.position;
    for (let j=0;j<vertices.count;j++) {
      const x=vertices.getX(j), y=vertices.getY(j), z=vertices.getZ(j);
      vertices.setXYZ(j,x+.17*y, y<0?y*.49:y, z*(x<0?.71:1));
    }
    fragment.computeVertexNormals();
    this.chipMatAttr = new THREE.InstancedBufferAttribute(new Float32Array(this.maxDebris * 2), 2);
    this.chipMatAttr.setUsage(THREE.DynamicDrawUsage);
    fragment.setAttribute('aDebMat', this.chipMatAttr);
    this.chipMesh = new THREE.InstancedMesh(fragment,debMat,this.maxDebris);
    this.chipMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.chipMesh.frustumCulled=false;
    this.chipMesh.userData.noAO=true;
    this.chipMesh.setColorAt(0,new THREE.Color());
    this.chipMesh.count=0;
    this.group.add(this.chipMesh);
    // Glass shards: jagged faceted splinters with glossy, low-roughness, translucent material sparkling in sun.
    const GM = DEBRIS_MATERIALS.glass;
    const shardGeo = new THREE.BufferGeometry();
    const shardPos = new Float32Array([
      0.0, 0.5, -0.68,   0.44, 0.42, 0.08,  -0.12, 0.48, 0.64,
      0.0, 0.5, -0.68,  -0.12, 0.48, 0.64,  -0.36, 0.40, -0.05,
      0.0, -0.5, -0.68, -0.12, -0.48, 0.64,  0.44, -0.42, 0.08,
      0.0, -0.5, -0.68, -0.36, -0.40, -0.05, -0.12, -0.48, 0.64,
      0.0, 0.5, -0.68,   0.44, -0.42, 0.08,  0.44, 0.42, 0.08,
      0.44, 0.42, 0.08, -0.12, -0.48, 0.64, -0.12, 0.48, 0.64,
     -0.12, 0.48, 0.64, -0.36, -0.40, -0.05, -0.36, 0.40, -0.05,
     -0.36, 0.40, -0.05, 0.0, -0.5, -0.68,   0.0, 0.5, -0.68,
    ]);
    shardGeo.setAttribute('position', new THREE.BufferAttribute(shardPos, 3));
    shardGeo.computeVertexNormals();
    this._shardSun = new THREE.Vector3(0.4, 0.8, 0.4).normalize();
    this._shardSunPower = { value: 1 };
    const shardMat = new THREE.MeshStandardMaterial({
      roughness: GM.roughness, metalness: GM.metalness,
      transparent: true, opacity: GM.opacity, depthWrite: false,
      side: THREE.DoubleSide, envMapIntensity: GM.envMapIntensity,
    });
    const sunDirU = { value: this._shardSun }, sunPowU = this._shardSunPower;
    shardMat.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = sunDirU;
      shader.uniforms.uSunPower = sunPowU;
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
          `float shSpec = pow( max( dot( shN, shH ), 0.0 ), ${GM.sparklePower.toFixed(1)} ) * ${GM.sparkleGain.toFixed(2)} * uSunPower;`,
          `float shFres = pow( 1.0 - clamp( abs( dot( shN, shV ) ), 0.0, 1.0 ), 3.0 ) * ${GM.fresnelGain.toFixed(2)};`,
          'outgoingLight += vec3( 1.0, 0.99, 0.95 ) * shSpec + vec3( 0.64, 0.84, 0.98 ) * shFres * ( 0.35 + 0.65 * uSunPower );',
          'diffuseColor.a = clamp( diffuseColor.a + shFres * 0.35 + min( shSpec * 0.40, 0.55 ), 0.0, 0.96 );',
          '#include <opaque_fragment>',
        ].join('\n'));
    };
    shardMat.customProgramCacheKey = () => 'fx-glass-shard-v1';
    this.shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, this.maxDebris);
    this.shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.userData.noAO = true;
    this.shardMesh.renderOrder = 1;
    this.shardMesh.visible = false;
    this.debMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.debMesh.frustumCulled = false;
    this.debMesh.castShadow = this.quality === 'high' || this.quality === 'ultra';
    this.debMesh.userData.noAO = true;
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < this.maxDebris; i++) {
      this.debMesh.setMatrixAt(i, _m); this.debMesh.setColorAt(i, new THREE.Color(1, 1, 1));
      this.shardMesh.setMatrixAt(i, _m); this.shardMesh.setColorAt(i, new THREE.Color(1, 1, 1));
      this.debMatAttr.setXY(i, 0.7, 0.1); this.chipMatAttr.setXY(i, 0.7, 0.1);
    }
    this.debMesh.count = 0;
    this.shardMesh.count = 0;
    this.group.add(this.debMesh, this.shardMesh);
  }

  // ---------------------------------------------------------------- map / quality / events
  // setting physics (main.js loadMap, after the new world is built) also re-reads the new world's water geometry
  get physics() { return this._physics; }
  set physics(p) {
    this._physics = p;
    this.contacts = new ContactWorld(p?.solids);
    this.contacts.water = this.water = new Water(this.game?.world, this.game?.M?.water);
    if (this.casings.brass) this.casings.brass.material.roughness = this.game?.mapKey === 'pier' ? .2 : .28;
    if (this.holes) this.holes.clear();
  }
  setQuality(q) {
    if (q === this.quality) return;
    this.quality = q;
    if (this.streaks) this.streaks.cap = q === 'tablet' ? FX_TABLET.tracers : this.tracers.length;
    this.scorchCap = q === 'tablet' ? FX_TABLET.scorch : 16;
    this.decalIdx = (this.decalIdx || 0) % this.scorchCap;
    for (let i=this.scorchCap; i<(this.decals?.length || 0); i++) this.decals[i].visible=false;
    this.remoteMuzzles = WORLD_FLASH.remote[q] ?? WORLD_FLASH.remote.high;
    this.lightCount = 1 + Math.max(1, this.remoteMuzzles);
    for (const [i, slot] of this.lights.entries()) {
      slot.light.visible = i < this.lightCount;
      slot.life = slot.light.intensity = 0;
    }
    if (this.debMesh) this.debMesh.castShadow = q === 'high' || q === 'ultra';
    this.holes.setQuality(q);
    this.casings.setQuality(q);
    // the tablet has its own cap; a preset with no entry in the table must never buy the high pool
    this.particles.setLimit(tierCap(PARTICLES.cap, q, FX_TABLET.particles));
    this.debrisCap = q === 'tablet' ? DESTRUCT.flyingLimit.tablet : 220;
    while (this.debris?.length > this.debrisCap) this.debPool.push(this.debris.shift());
    this._ricoBudget = tierCap(RICOCHET.frame, q, FX_TABLET.ricoFrame);
    this._ricoLeft = this._ricoBudget;
  }
  on(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); return () => this.off(type, fn); }
  off(type, fn) { const l = this.listeners[type]; if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } }
  emit(type, e) {
    const l = this.listeners[type];
    if (!l || !l.length) return;
    for (let i = 0; i < l.length; i++) { try { l[i](e); } catch (err) { /* a broken listener must not stop the effects */ } }
  }
  // One reused payload. Listeners must read the fields before returning.
  // ricochet: true plays the whine, false is a decision not to, omitted keeps the old 10% share.
  emitImpact(pos, nx, ny, nz, material, big, ricochet) {
    _ev.x = pos.x; _ev.y = pos.y; _ev.z = pos.z; _ev.nx = nx; _ev.ny = ny; _ev.nz = nz; _ev.material = material; _ev.big = !!big;
    _ev.ricochet = ricochet === true ? true : ricochet === false ? false : null;
    this.emit('impact', _ev);
  }
  emitCasing(x, y, z, material, speed, type, first) {
    _case.x = x; _case.y = y; _case.z = z; _case.material = material; _case.speed = speed; _case.type = type; _case.first = first;
    this.emit('casing', _case);
  }
  // remove the bullet holes on a collider that moved or broke (destructibles)
  decalsOff(solid) { this.holes.off(solid); }
  // a shot seen from outside the gun (src/fx_shot.js): { id, weapon, muzzle, dir, firstPerson, vx, vz }
  shot(o) { this.emit('shot', o); this.shots.fire(o); } // 'shot': the kill replay records it (src/killcam_record.js)

  // ---------------------------------------------------------------- particles
  // o: { pos, vel?, life, size0, size1?, color, alpha?, additive?, gravity?, drag?, rot?, rotVel?, fadeIn?, floor?, map? }
  // map picks the look (this.S.puff / smoke / glow / flash); tile / stretch / frames / wind go straight through
  spawn(o) {
    if (o.tile !== undefined) return this.particles.spawn(o);
    const t = this.tiles.get(o.map || this.S.puff), q = _o;
    q.pos = o.pos; q.vel = o.vel; q.color = o.color; q.life = o.life; q.size0 = o.size0; q.size1 = o.size1; q.alpha = o.alpha;
    q.additive = o.additive; q.gravity = o.gravity; q.drag = o.drag; q.rot = o.rot; q.rotVel = o.rotVel; q.fadeIn = o.fadeIn;
    q.floor = o.floor; q.stretch = o.stretch; q.frames = o.frames; q.wind = o.wind;
    q.open = o.open; q.warm = o.warm; q.warmDur = o.warmDur; q.hold = o.hold;
    q.tile = t === TILE.flash && Math.random() < 0.5 ? TILE.flash2 : (t === undefined ? TILE.puff : t);
    const made = this.particles.spawn(q);
    q.hold = 0; // the scratch object is shared with the splash and spark recipes below
    return made;
  }

  // ---------------------------------------------------------------- debris
  addDebris(pos, vel, size, color, life, floor, spin = Math.random, chip = false, material = null) {
    // pieces go back to the pool when they expire (update); with all of them alive the oldest is recycled
    const d = this.debris.length >= this.debrisCap ? this.debris.shift() : this.debPool.pop();
    if (!d) return;
    d.p.copy(pos); d.v.copy(vel); d.r.set(spin() * 6, spin() * 6, spin() * 6);
    d.w.set((spin() - 0.5) * 20, (spin() - 0.5) * 20, (spin() - 0.5) * 20);
    d.chip = chip;
    d.material = material || (chip ? 'concrete' : 'wood');
    d.glass = d.material === 'glass';
    d.s.copy(size); d.c.copy(color); d.life = d.max = life; d.radius = size.y / 2; resetContact(d); resetSettle(d);
    this.debris.push(d);
  }

  // ---------------------------------------------------------------- tracers
  tracer(from,to,width=.012,life=.07,color=null,owner=null,previous=null) {
    return this.streaks.put(from,to,width,life,color,owner,previous);
  }

  // ---------------------------------------------------------------- decals
  decal(pos, nx, ny, nz, size, tex) {
    const m = this.decals[this.decalIdx];
    this.decalIdx = (this.decalIdx + 1) % this.scorchCap;
    m.material.map = tex || this.D.hole;
    // The maps all use the same texture slot and shader.
    m.position.set(pos.x + nx * 0.004, pos.y + ny * 0.004, pos.z + nz * 0.004);
    m.quaternion.setFromUnitVectors(ZAX, _v.set(nx, ny, nz));
    m.rotateZ((visualSeed(0,pos.x,pos.y,pos.z,nx,ny,nz) / 4294967296) * Math.PI * 2);
    m.scale.setScalar(size);
    m.visible = true;
  }
  clearDecals() { for (const m of this.decals) m.visible = false; }

  // ---------------------------------------------------------------- lights
  flash(pos, color, peak, dist, life, localMuzzle = false, prio = 1) {
    const s = this.game?.settings;
    const mul = prio >= 3 ? motionExplosionFlashMul(s) : motionScreenFlashMul(s);
    if (mul <= 0) return;
    peak *= mul;
    const p = localMuzzle ? Math.max(prio, 2) : prio;
    const idx = pickLightSlot(this.lights, this.lightCount, { localMuzzle, prio: p });
    if (idx < 0) return;
    const l = this.lights[idx];
    l.light.position.copy(pos);
    l.light.color.set(color);
    l.light.distance = dist;
    l.light.intensity = peak;
    l.peak = peak; l.life = l.max = life; l.fresh = true; l.prio = p; l.held = false;
    const d = this.game?.drawn;
    l.bornDraw = Number.isFinite(d) ? d : null;
    l.hold = 0;
  }

  // Register a flying rocket's warm exhaust light for this frame (reuses fixed pool, zero allocation).
  trackRocket(pos, vel, seed = 1) {
    const cam = this.game?.camera?.position;
    const d2 = cam ? cam.distanceToSquared(pos) : 0;
    const exp = this.game?.renderer?.toneMappingExposure;
    const intensity = rocketLightIntensity(this._lightTime, exp, seed);
    let slot = null;
    if (this._trackedN < this._tracked.length) slot = this._tracked[this._trackedN++];
    else {
      let farI = 0;
      for (let i = 1; i < this._tracked.length; i++) if (this._tracked[i].d2 > this._tracked[farI].d2) farI = i;
      if (d2 >= this._tracked[farI].d2) return;
      slot = this._tracked[farI];
    }
    const sp = vel ? vel.length() : 0;
    if (sp > 1e-4) {
      const k = ROCKET_LIGHT.tailOffset / sp;
      slot.pos.set(pos.x + vel.x * k, pos.y + vel.y * k, pos.z + vel.z * k);
    } else {
      slot.pos.copy(pos);
    }
    slot.color = ROCKET_LIGHT.color;
    slot.intensity = intensity;
    slot.dist = ROCKET_LIGHT.dist;
    slot.prio = ROCKET_LIGHT.prio;
    slot.d2 = d2;
  }

  // ---------------------------------------------------------------- composite effects
  // a bullet (or bolt) hitting a surface: surface is the collider's tag ('flesh' / 'water' for bodies and
  // water); the collider itself is found from the point so holes stay off moving / breakable things
  impact(pos, nx, ny, nz, surface, big, collider, flight) {
    if (!pos || !Number.isFinite(pos.x+pos.y+pos.z)) return;
    const ph = this._physics;
    const solid = collider || (ph && surface !== 'flesh' && surface !== 'water' ? solidUnder(ph.solids, pos.x, pos.y, pos.z, nx, ny, nz) : null);
    contactPoint.copy(pos); contactNormal.set(nx,ny,nz);
    let mat = impactFinish(surface, solid, ny);
    let fitted = fitContact(solid,contactPoint,contactNormal);
    const car = solid?.vehicle && this.game?.destruct?.cars?.byCol.get(solid);
    if (car) {
      const key = this.game.destruct.cars.partAt(solid,pos,contactNormal)?.key;
      const part = key && car.parts.find(p => p.key === key);
      const lens = part?.kind === 'vglass' || part?.kind === 'lamp';
      const fallback = part?.kind === 'tyre' ? 'rubber' : lens ? 'glass' : 'metal';
      const brokenGlass = lens && !!(car.bits & (1 << part.bit));
      mat = vehicleContact(car, contactPoint, contactNormal, fallback, brokenGlass);
      // This ray passed through an empty part of the enclosing box.
      if (!mat) return;
      // The breakable window and tyre own their moving / shattered appearance.
      fitted = mat === 'metal';
    }
    const prevOpen = this.particles.defaultOpen;
    this.particles.defaultOpen = this.sourceOpen(contactPoint);
    try {
      // (no hole decal hangs in a hole knocked through a wall: src/struct.js)
      const open = !!this.game?.destruct?.struct?.removedAt?.(pos.x, pos.y, pos.z);
      impactEffect(this, pos, nx, ny, nz, mat, big, solid, fitted && !open && decalAllowed(mat, solid), surface, flight, contactPoint, contactNormal);
    } finally {
      this.particles.defaultOpen = prevOpen;
    }
  }

  // a spent case dropping into water
  tinySplash(x, y, z) {
    _v.set(x, y, z);
    _splash.pos = _v; _splash.tile = TILE.streak; _splash.color = TINY;
    for (let i = 0; i < 3; i++) {
      _s.set((Math.random() - 0.5) * 0.6, 1 + Math.random(), (Math.random() - 0.5) * 0.6);
      _splash.vel = _s;
      this.particles.spawn(_splash);
    }
  }

  // lightweight ripple + droplet spray at the foot in ankle/knee water (desktop / high tiers only)
  footSplash(x, y, z, depthKind, action = 'walk') {
    if (!this.particles || this.quality === 'low' || this.quality === 'tablet') return;
    if (depthKind !== 'ankle' && depthKind !== 'knee') return;
    const deep = depthKind === 'knee';
    const scale = action === 'land' ? 1.45 : action === 'sprint' ? 1.15 : action === 'crouch' ? 0.7 : 0.9;
    const q = _o;
    _p.set(x, y + 0.01, z); _v.set(0, 0, 0);
    q.pos = _p; q.vel = _v; q.color = TINY; q.tile = TILE.ripple; q.additive = false;
    q.gravity = 0; q.drag = 0; q.stretch = undefined; q.frames = undefined; q.wind = undefined;
    q.map = undefined; q.rot = 0; q.rotVel = 0; q.fadeIn = 0; q.floor = undefined;
    q.open = undefined; q.warm = 0; q.warmDur = 0.15;
    q.life = deep ? 0.55 : 0.42;
    q.size0 = 0.12;
    q.size1 = (deep ? 0.78 : 0.54) * scale;
    q.alpha = deep ? 0.58 : 0.46;
    this.particles.spawn(q);
    const n = action === 'land' ? 9 : action === 'sprint' ? 6 : action === 'crouch' ? 2 : 4;
    q.tile = TILE.drop; q.gravity = 9.8; q.floor = y; q.stretch = 0.025; q.rot = undefined;
    q.size0 = 0.028; q.size1 = 0.012; q.alpha = 0.72;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.55 + Math.random() * 0.85) * scale;
      _v.set(Math.cos(a) * sp, (1.1 + Math.random() * 1.1) * scale * (deep ? 1.1 : 1.0), Math.sin(a) * sp);
      q.life = 0.24 + Math.random() * 0.14;
      this.particles.spawn(q);
    }
  }

  // Wading wake ripples behind a moving player or bot in ankle/knee water (tablet gets single cheap ring).
  wadeRipple(x, y, z, depthKind, vx = 0, vz = 0) {
    if (!this.particles || this.quality === 'low') return;
    if (depthKind !== 'ankle' && depthKind !== 'knee') return;
    const deep = depthKind === 'knee';
    const q = _o;
    _p.set(x, y + WADE.surfaceLift, z); _v.set(0, 0, 0);
    q.pos = _p; q.vel = _v; q.color = TINY; q.tile = TILE.ripple; q.additive = false;
    q.gravity = 0; q.drag = 0; q.stretch = undefined; q.frames = undefined; q.wind = undefined;
    q.map = undefined; q.rot = 0; q.rotVel = 0; q.fadeIn = 0.04; q.floor = undefined;
    q.open = undefined; q.warm = 0; q.warmDur = 0.15;
    q.life = deep ? WADE.rippleLifeKnee : WADE.rippleLifeAnkle;
    q.size0 = WADE.rippleSize0;
    q.size1 = deep ? WADE.rippleSize1Knee : WADE.rippleSize1Ankle;
    q.alpha = deep ? WADE.rippleAlphaKnee : WADE.rippleAlphaAnkle;
    this.particles.spawn(q);
    if (this.quality === 'tablet') return;
    const sp = Math.hypot(vx, vz);
    if (sp > WADE.wakeMinSpeed) {
      const ux = vx / sp, uz = vz / sp;
      _p.set(x - ux * WADE.wakeTailOffset, y + WADE.surfaceLift, z - uz * WADE.wakeTailOffset);
      q.life *= 0.85;
      q.size0 = WADE.rippleSize0 * 0.8;
      q.size1 *= 0.82;
      q.alpha *= 0.8;
      this.particles.spawn(q);
    }
    if (deep && sp >= WADE.wakeBeadSpeed && (this.quality === 'high' || this.quality === 'ultra')) {
      _p.set(x, y + WADE.surfaceLift, z);
      q.tile = TILE.drop; q.gravity = 9.8; q.floor = y; q.stretch = 0.02; q.rot = undefined;
      q.fadeIn = 0; q.size0 = 0.024; q.size1 = 0.01; q.alpha = 0.68;
      for (let i = 0; i < WADE.wakeBeadsKnee; i++) {
        const a = Math.random() * Math.PI * 2, s = 0.45 + Math.random() * 0.65;
        _v.set(Math.cos(a) * s, 0.85 + Math.random() * 0.75, Math.sin(a) * s);
        q.life = 0.2 + Math.random() * 0.12;
        this.particles.spawn(q);
      }
    }
  }

  sparks(pos, dir, n, col) {
    const q = _o, c = col || SPARK_DEF;
    q.pos = pos; q.color = c; q.size0 = 0.055; q.size1 = 0.01; q.additive = true; q.gravity = 13; q.map = this.S.glow;
    q.alpha = undefined; q.drag = 0; q.rot = undefined; q.rotVel = 0; q.fadeIn = 0; q.floor = undefined;
    q.stretch = undefined; q.frames = undefined; q.wind = undefined; q.tile = undefined;
    q.open = undefined; q.warm = 0; q.warmDur = 0.15;
    for (let i = 0; i < n; i++) {
      _v.set((Math.random() - 0.5) * 7, Math.random() * 4, (Math.random() - 0.5) * 7).addScaledVector(dir, 2 + Math.random() * 3);
      q.vel = _v; q.life = 0.2 + Math.random() * 0.3;
      this.spawn(q);
    }
  }

  // energy bolt hitting a surface
  energyHit(pos, nx, ny, nz, col) {
    _s.set(nx, ny, nz);
    _c.setRGB(col[0], col[1], col[2]);
    this.sparks(pos, _s, 8, _c);
    _p.copy(pos).addScaledVector(_s, 0.05);
    _c2.copy(_c).multiplyScalar(0.5);
    const q = _o;
    q.pos = _p; q.vel = null; q.life = 0.16; q.size0 = 0.3; q.size1 = 0.8; q.color = _c2; q.additive = true; q.map = this.S.glow;
    q.alpha = undefined; q.gravity = 0; q.drag = 0; q.tile = undefined; q.rotVel = 0; q.fadeIn = 0; q.wind = undefined;
    q.open = this.sourceOpen(pos); q.warm = 0; q.warmDur = 0.15;
    this.spawn(q);
    _v.copy(_s).multiplyScalar(0.5);
    q.vel = _v; q.life = 0.5; q.size0 = 0.1; q.size1 = 0.45; q.color = C_ASH; q.alpha = 0.28; q.additive = false; q.drag = 2.2; q.map = this.S.smoke;
    this.spawn(q);
  }

  muzzleSmoke(pos, dir) {
    this.spawn({ pos, vel: _s.copy(dir).multiplyScalar(1.6).setY(dir.y * 1.6 + 0.4), life: 0.5, size0: 0.08, size1: 0.45, color: SMOKE_COL, alpha: 0.22, drag: 3, map: this.S.smoke, wind: 0.5 * this.sourceWind(pos), open: this.sourceOpen(pos) });
  }

  blastFloor(p) {
    const hit = this._floorHit || (this._floorHit = {});
    return this.physics?.raycast?.(p.x, p.y + 0.2, p.z, 0, -1, 0, 1.8, hit) ? hit.solid : null;
  }

  scorchFloor(p, surface, size) {
    if (!surface || surface.breakable || surface.dynamic) return;
    const edge = Math.min(p.x-surface.minX, surface.maxX-p.x, p.z-surface.minZ, surface.maxZ-p.z);
    const fit = Math.min(size, Math.SQRT2 * edge);
    if (fit > 0.05) {
      contactPoint.set(p.x,surface.maxY,p.z); contactNormal.set(0,1,0);
      if (fitContact(surface,contactPoint,contactNormal))
        this.decal(contactPoint,contactNormal.x,contactNormal.y,contactNormal.z,fit,this.soot || this.D.scorch);
    }
  }

  // the local pilot's drone in flight (its own page does not draw it), as a record for the downwash
  _ownDrone() {
    const g = this.game, sp = g?.specials, d = sp?.slot && g.player ? sp.slot(g.player)?.drone : null;
    return d && d.phase && d.phase !== 'idle' && d.pos ? d.pos : null;
  }

  sourceWind(p) {
    const grid = this.game?.weather?.grid;
    return grid ? 1 - shelter(grid,p.x,p.y,p.z) * (1 - SMOKE.shelterKeep) : 1;
  }

  sourceOpen(p) {
    const g = this.game;
    if (!g || !p) return 1;
    const y = p.y + PARTICLES.openLift;
    if (g.gi && typeof g.gi.visAt === 'function' && g.gi.dataA) {
      const v = g.gi.visAt(p.x, y, p.z);
      return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
    }
    const grid = g.weather?.grid;
    return grid ? Math.max(0, Math.min(1, 1 - shelter(grid, p.x, y, p.z))) : 1;
  }

  explosion(pos) {
    fragBurst(this,pos);
  }

  blastDebris(pos, radius, scale = 1) {
    if (!pos || !(radius > 0) || !this.debris.length) return;
    const r = radius * BLAST.debrisRadiusMul, oy = pos.y + BLAST.originLift;
    const phys = this.physics;
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      const dx = d.p.x - pos.x, dy = d.p.y - pos.y, dz = d.p.z - pos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist >= r) continue;
      if (phys && !phys.los(pos.x, oy, pos.z, d.p.x, d.p.y + BLAST.probeLift, d.p.z)) continue;
      const f = (1 - dist / r) * scale;
      const hl = Math.hypot(dx, dz) || 1;
      if (d.settledPose) { d.r.setFromQuaternion(d.q); resetSettle(d); }
      resetContact(d);
      d.still = false;
      d.v.x += (dx / hl) * BLAST.debrisSpeed * f;
      d.v.y += BLAST.debrisLift * f;
      d.v.z += (dz / hl) * BLAST.debrisSpeed * f;
      d.w.x += (Math.random() - 0.5) * BLAST.debrisSpin * f;
      d.w.y += (Math.random() - 0.5) * BLAST.debrisSpin * f;
      d.w.z += (Math.random() - 0.5) * BLAST.debrisSpin * f;
    }
  }

  // ---------------------------------------------------------------- update
  // wind for smoke (the weather's, else a light breeze, less under cover) and the ambient level for
  // normal-blended particles (fog colour luminance against a bright day), so smoke does not glow at night
  _env() {
    const g = this.game;
    if (!g) return;
    const w = g.weather, pr = w && w.p && w.p.precip, base = pr && pr.wind ? pr.wind : SMOKE.breeze;
    this.particles.wind.set(base[0], base[1]);
    const L = g.lighting, sun = L?.sun;
    if (L?.sunDir) {
      this.particles.sun.copy(L.sunDir);
      this.sunProbe.set(this.particles.sun, this.game?.physics);
      this._shardSun?.copy(L.sunDir);
    }
    if (sun) {
      const baseSun = g.weather?.base ? g.weather.base.sunI : sun.intensity;
      const sp = baseSun > 1e-3 ? Math.max(0, Math.min(1, sun.intensity / baseSun)) : 0;
      this.particles.setSunPower(sp);
      if (this._shardSunPower) this._shardSunPower.value = sp;
    } else {
      this.particles.setSunPower(1);
      if (this._shardSunPower) this._shardSunPower.value = 1;
    }
    const fc = this.scene.fog && this.scene.fog.color;
    if (fc) {
      const lum = 0.2126 * fc.r + 0.7152 * fc.g + 0.0722 * fc.b;
      const a = Math.min(PARTICLES.ambientMax, Math.max(PARTICLES.ambientMin, lum / PARTICLES.ambientRef));
      if (lum > 1e-4) {
        const tint = PARTICLES.ambientTint;
        const clampCh = (v) => 1 + (Math.max(0.7, Math.min(1.35, v)) - 1) * tint;
        this.particles.ambient.setRGB(a * clampCh(fc.r / lum), a * clampCh(fc.g / lum), a * clampCh(fc.b / lum));
      } else {
        this.particles.ambient.setRGB(a, a, a);
      }
    }
    if (g.qualityLevel && g.qualityLevel !== this.quality) this.setQuality(g.qualityLevel);
    const el = g.renderer && g.renderer.domElement;
    const h = el && el.height > 1 ? el.height : 0;
    this.particles.setClamp(RICOCHET.sparkPx[0], RICOCHET.sparkPx[1], RICOCHET.streakPx, h);
  }

  update(dt) {
    // Impacts of this frame already ran (ballistics updates before fx). This refill is for the next frame.
    this._ricoLeft = this._ricoBudget || 0;
    this._env(dt);
    this.game?.destruct?.update?.(dt); // building damage (src/damage.js) and wreck smoke (src/destruct_cars.js)
    this.shots.update(dt);
    this.sunProbe.tick(dt);
    this.drones.update(dt, this.game?.specials?._drones, this.game?.physics, this._ownDrone());
    this.jets.update(dt, this.game?.camera);
    this.burns.update(dt, this.game?.camera);
    this.particles.update(dt);
    this.fireballs.update(dt);
    this.casings.update(dt);
    this.game?.looseCones?.update(dt,this);
    this.streaks.update(dt);
    // lights
    const lights = this.lights;
    const step = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;
    this._lightTime += step;
    const gd = this.game?.drawn;
    const drawn = Number.isFinite(gd) ? gd : null;
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      l.held = false;
      if (l.life <= 0) { l.light.intensity = 0; l.prio = 0; continue; }
      if (drawn !== null && l.bornDraw !== null) {
        if (l.fresh) {
          l.fresh = false;
          l.light.intensity = l.peak;
        } else if (drawn === l.bornDraw) {
          l.hold += step;
          if (l.hold >= SHOT_PRESENT.maxHold) { l.life = 0; l.light.intensity = 0; l.prio = 0; }
          else l.light.intensity = l.peak;
        } else {
          l.life = Math.max(0, l.life - step);
          const f = l.life > 0 ? l.life / l.max : 0;
          l.light.intensity = l.peak * f * f;
          if (l.life <= 0) l.prio = 0;
        }
      } else {
        // A long first frame still presents the pulse once.
        l.life -= l.fresh ? Math.min(step, l.max * .46) : step;
        l.fresh = false;
        const f = l.life > 0 ? l.life / l.max : 0;
        l.light.intensity = l.peak * f * f;
        if (l.life <= 0) l.prio = 0;
      }
    }
    // Assign active moving projectile lights (rockets in flight) into available slots of the fixed pool.
    if (this._trackedN > 0) {
      if (this._trackedN > 1 && this._tracked[1].d2 < this._tracked[0].d2) {
        const tmp = this._tracked[0]; this._tracked[0] = this._tracked[1]; this._tracked[1] = tmp;
      }
      for (let k = 0; k < this._trackedN; k++) {
        const tr = this._tracked[k];
        const idx = pickLightSlot(lights, this.lightCount, { localMuzzle: false, prio: tr.prio });
        if (idx < 0) break;
        const l = lights[idx];
        l.light.position.copy(tr.pos);
        l.light.color.set(tr.color);
        l.light.distance = tr.dist;
        l.light.intensity = tr.intensity;
        l.prio = tr.prio;
        l.held = true;
      }
      this._trackedN = 0;
    }
    // debris
    const dm = this.debMesh, cm = this.chipMesh, sm = this.shardMesh;
    const settleStep = Number.isFinite(dt) ? Math.max(0, Math.min(dt, CONTACT.catchUp * CONTACT.step)) : 0;
    let live = 0, boxes = 0, chips = 0, shards = 0;
    for (let i = 0; i < this.debris.length; i++) {
      const d = this.debris[i];
      d.life -= dt;
      if (d.life <= 0) { this.debPool.push(d); continue; }
      const rule = CONTACT.debrisMaterials?.[d.material] || CONTACT.debris;
      const wasStill = d.still;
      for (let n = ticks(d, dt); n > 0; n--) {
        contactTick(d, this.contacts, d.p, d.v, d.radius, rule);
        if (d.splash) this.tinySplash(d.splashX,d.splashY,d.splashZ);
        if (d.still) {
          if (!d.settledPose) {
            _q.setFromEuler(d.r);
            beginBoxSettle(d, _q, d.s, d.w, d.speed);
          }
          break;
        }
        if (d.settledPose) { d.r.setFromQuaternion(d.q); resetSettle(d); }
        d.w.multiplyScalar(d.spinKeep);
        d.r.x += d.w.x * CONTACT.step; d.r.y += d.w.y * CONTACT.step; d.r.z += d.w.z * CONTACT.step;
      }
      if (d.still && d.settleActive && wasStill) stepSettle(d, settleStep);
      else if (!d.still && d.settledPose) { d.r.setFromQuaternion(d.q); resetSettle(d); }
      const k = d.life < 0.4 ? Math.max(0, d.life / 0.4) : 1;
      if (d.settledPose) _q.copy(d.q); else _q.setFromEuler(d.r);
      _m.compose(d.p, _q, _s.copy(d.s).multiplyScalar(k));
      if (d.glass) {
        const index = shards++;
        sm.setMatrixAt(index, _m);
        sm.setColorAt(index, d.c);
      } else {
        const preset = DEBRIS_MATERIALS[d.material] || DEBRIS_MATERIALS.wood;
        const mesh = d.chip ? cm : dm;
        const attr = d.chip ? this.chipMatAttr : this.debMatAttr;
        const index = d.chip ? chips++ : boxes++;
        mesh.setMatrixAt(index, _m);
        mesh.setColorAt(index, d.c);
        attr.setXY(index, preset.roughness, preset.metalness);
      }
      this.debris[live++] = d;
    }
    this.debris.length = live; dm.count = boxes; cm.count = chips; sm.count = shards;
    sm.visible = shards > 0;
    if (shards) { sm.instanceMatrix.needsUpdate = true; if (sm.instanceColor) sm.instanceColor.needsUpdate = true; }
    if (chips) { cm.instanceMatrix.needsUpdate = cm.instanceColor.needsUpdate = this.chipMatAttr.needsUpdate = true; }
    if (boxes) { dm.instanceMatrix.needsUpdate = true; if (dm.instanceColor) dm.instanceColor.needsUpdate = true; this.debMatAttr.needsUpdate = true; }
  }

  reset() {
    this.game?.looseCones?.reset();
    this.contacts.invalidate();
    this.particles.clear();
    this.fireballs.clear();
    this.jets.clear(); this.sunProbe.clear(); this.drones.clear();
    this.burns.clear();
    this.casings.clear();
    this.shots.clear();
    this.holes.clear();
    for (const d of this.debris) this.debPool.push(d);
    this.debris.length = this.debMesh.count = this.chipMesh.count = this.shardMesh.count = 0;
    this.shardMesh.visible = false;
    this.streaks.clear();
    for (const l of this.lights) { l.life = 0; l.prio = 0; l.held = false; l.light.intensity = 0; }
    this._trackedN = 0;
    this.clearDecals();
  }

  async warm(renderer, camera, target, deadlineMs = 2000) {
    if (!renderer || !camera) return false;
    const texs = [this.atlas, this.fireballs.ready ? this.fireballs.map : null, this.soot, this.D?.scorch];
    for (const s of Object.values(this.holes.sets)) {
      const m = s.mesh.material;
      if (m.map) texs.push(m.map);
      if (m.normalMap) texs.push(m.normalMap);
    }
    const dx = this.game?.destruct?.fx;
    if (dx) {
      if (dx.cracks?.material?.map) texs.push(dx.cracks.material.map);
      if (dx.paneMat?.map) texs.push(dx.paneMat.map);
      if (dx.rubble?.material?.map) texs.push(dx.rubble.material.map);
      if (dx.rubble?.material?.normalMap) texs.push(dx.rubble.material.normalMap);
      dx.setWarmVisible?.(true);
    }
    for (const t of texs) if (t) renderer.initTexture(t);
    _m.makeScale(0, 0, 0);
    const keepHoles = [];
    for (const s of Object.values(this.holes.sets)) {
      keepHoles.push([s.mesh, s.mesh.visible, s.mesh.count]);
      s.mesh.visible = true; s.mesh.count = Math.max(1, s.mesh.count);
      s.mesh.setMatrixAt(0, _m); s.mesh.instanceMatrix.needsUpdate = true;
    }
    const inst = [this.casings.brass, this.casings.hull, this.streaks.mesh, this.debMesh, this.chipMesh, this.shardMesh];
    for (const m of inst) if (m) {
      m.visible = true;
      m.count = Math.max(1, m.count);
      m.setMatrixAt(0, _m); m.instanceMatrix.needsUpdate = true;
      if (m.material?.map) texs.push(m.material.map);
      if (m.material?.normalMap) texs.push(m.material.normalMap);
    }
    const trails = this.game?.trails;
    const t0 = trails?.items?.[0];
    if (t0?.mesh) { t0.mesh.visible = true; t0.mesh.scale.setScalar(1e-4); }
    const d0 = this.decals[0], d0Vis = d0?.visible, d0Scale = d0?.scale.clone();
    if (d0) { d0.scale.setScalar(1e-4); d0.visible = true; }
    const wxP = this.game?.weather?.precip;
    const wxSave = wxP ? [wxP.drops.visible, wxP.drops.geometry.instanceCount, wxP.splashes.visible, wxP.splashes.geometry.instanceCount] : null;
    if (wxP) {
      wxP.drops.visible = true; wxP.drops.geometry.instanceCount = Math.max(1, wxP.drops.geometry.instanceCount);
      wxP.splashes.visible = true; wxP.splashes.geometry.instanceCount = Math.max(1, wxP.splashes.geometry.instanceCount);
    }
    const prev = renderer.getRenderTarget();
    try {
      await compileAsyncCapped(renderer, this.group, camera, target, deadlineMs * 0.7, this.scene);
      if (dx) await compileAsyncCapped(renderer, dx.group, camera, target, deadlineMs * 0.3, this.scene);
      if (target) { renderer.setRenderTarget(target); renderer.render(this.scene, camera); }
      return true;
    } catch { return false; }
    finally {
      renderer.setRenderTarget(prev);
      for (const [m, vis] of keepHoles) m.visible = vis;
      if (d0) { d0.visible = d0Vis; d0.scale.copy(d0Scale); }
      if (wxP && wxSave) {
        wxP.drops.visible = wxSave[0]; wxP.drops.geometry.instanceCount = wxSave[1];
        wxP.splashes.visible = wxSave[2]; wxP.splashes.geometry.instanceCount = wxSave[3];
      }
      this.reset();
      if (dx?.setWarmVisible) dx.setWarmVisible(false); else dx?.reset?.(); // (everything shown for the warm frame is put away again)
      trails?.reset?.();
    }
  }
};
