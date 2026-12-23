import test from 'node:test';
import assert from 'node:assert/strict';
import { matchRules } from '../src/rules.js';
import { landingLoss, warnFall, landPlayer } from '../src/landing.js';
import { fallDamage } from '../src/combat_response.js';
import { COMBAT as C } from '../src/config_combat.js';

function fixture(rp){
  const body={x:1,y:2,z:3,vy:-14,onGround:false,landSpeed:20};
  const events=[];
  const game={state:'live',matchRules:matchRules(rp),hud:{toast:t=>events.push(t)},
    physics:{raycast(...args){ Object.assign(args.at(-1),{solid:{surface:'concrete',foot:game.foot},t:.1}); return true; }}};
  return {player:{game,body,alive:true,damage:n=>events.push(n)},body,game,events};
}

test('Standard restores the pre-Realistic fall curve (same numbers, no footing)',()=>{
  const {game,body}=fixture('standard');
  // Original numbers: safeLanding 13, hardLanding 27, quadratic in v^2, no footing share.
  assert.equal(C.safeLanding,13); assert.equal(C.hardLanding,27);
  assert.equal(landingLoss(game,body),fallDamage(body.landSpeed));
  body.landSpeed=13; assert.equal(landingLoss(game,body),0);
  body.landSpeed=12.999; assert.equal(landingLoss(game,body),0);
  body.landSpeed=20; assert.ok(Math.abs(landingLoss(game,body)-41.25)<1e-9);
  body.landSpeed=27; assert.equal(landingLoss(game,body),100);
  body.landSpeed=50; assert.equal(landingLoss(game,body),100);
  game.foot='earth'; assert.equal(landingLoss(game,body),100); // footing never changes Standard
});

test('Standard applies the injury once and keeps warning and toast Realistic-only',()=>{
  const {game,player,body,events}=fixture('standard'); body.landSpeed=20;
  warnFall(player); // Standard never warns
  assert.deepEqual(events,[]);
  landPlayer(player);
  assert.equal(game.lastHurtInfo.weapon,'fall');
  assert.equal(events.filter(Number.isFinite).length,1); // exactly one damage application, no toast
  assert.equal(events.filter(Number.isFinite)[0],fallDamage(20));
});

test('a Standard fall still respects practice, death and grapple fall safety',()=>{
  const {game,player,body,events}=fixture('standard'); body.landSpeed=20;
  game.tdm={practice:true}; landPlayer(player); assert.deepEqual(events,[]);
  game.tdm=null; player.alive=false; landPlayer(player); assert.deepEqual(events,[]);
  player.alive=true; game.specials={fallSafe:()=>true}; landPlayer(player); assert.deepEqual(events,[]);
});

test('Realistic uses actual footing, keeps safe landings free and caps extreme impacts',()=>{
  const {game,body}=fixture('realistic');
  const hard=landingLoss(game,body);
  game.foot='earth'; const earth=landingLoss(game,body);
  game.foot='sand'; const soft=landingLoss(game,body);
  assert.ok(hard>earth && earth>soft && soft>0);
  body.landSpeed=13; assert.equal(landingLoss(game,body),0);
  body.landSpeed=50; assert.equal(landingLoss(game,body),100);
});

test('one warning per descent, fall attribution and grapple protection',()=>{
  const {game,player,events}=fixture('realistic');
  warnFall(player); warnFall(player); assert.equal(events.length,1);
  landPlayer(player); assert.equal(game.lastHurtInfo.weapon,'fall'); assert.equal(events.filter(Number.isFinite).length,1);
  const n=events.length; game.specials={fallSafe:()=>true};
  warnFall(player); landPlayer(player); assert.equal(events.length,n);
});
