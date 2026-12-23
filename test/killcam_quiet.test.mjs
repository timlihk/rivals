// The live fight kept out of the kill replay (src/killcam_quiet.js): the effect primitives drop live calls while
// a replay plays and pass the replay's own, the transient live effects are cleared when it starts, the world's
// sound bus is muted and given back as it was, and the replay's sounds run on the UI bus.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KillcamQuiet } from '../src/killcam_quiet.js';

function fakeFx() {
  const calls = [];
  const sub = (name) => ({ n: 0, cleared: 0, [name](...a) { calls.push(name + ':' + a.length); this.n++; return 'h'; }, clear() { this.cleared++; } });
  return {
    calls, particles: sub('spawn'), streaks: sub('put'), shots: sub('fire'), casings: sub('eject'),
    flash(pos, color, peak, dist, life, localMuzzle = false) { calls.push('flash:' + localMuzzle); return 'f'; },
    addDebris() { calls.push('debris'); },
  };
}
function fakeAudio() {
  return { _mute: { sfx: false }, _bus: null, uiBus: 'ui', muted: [], muteCategory(n, on) { this._mute[n] = on; this.muted.push([n, on]); },
    _toUi(fn) { this._bus = this.uiBus; try { fn(); } finally { this._bus = null; } } };
}

test('effects: live calls pass when idle, are dropped during a replay, the replay\'s own pass', () => {
  const fx = fakeFx(), trails = { n: 0, add() { this.n++; } }, q = new KillcamQuiet({ audio: fakeAudio() });
  q.install(fx, trails);
  q.install(fx, trails); // once per instance: not wrapped twice
  assert.equal(fx.particles.spawn({}), 'h');
  assert.equal(fx.flash({}), 'f');
  assert.ok(fx.calls.includes('flash:false'), 'a default argument still applies through the wrapper');
  q.begin();
  assert.equal(fx.particles.cleared, 1); assert.equal(fx.streaks.cleared, 1); assert.equal(fx.shots.cleared, 1);
  const before = fx.calls.length;
  assert.equal(fx.particles.spawn({}), null); assert.equal(fx.streaks.put(), null); assert.equal(fx.shots.fire({}), null);
  assert.equal(fx.casings.eject(), null); assert.equal(fx.flash({}), null); fx.addDebris(); trails.add();
  assert.equal(fx.calls.length, before, 'nothing of the live fight reached the pools');
  assert.equal(trails.n, 0);
  assert.equal(q.own(() => fx.particles.spawn({})), 'h', 'the replay\'s own effect');
  q.end();
  assert.equal(fx.streaks.put(), 'h', 'live again after the replay');
});

test('sounds: the world bus is muted for the replay and given back as the player had it', () => {
  const a = fakeAudio(), q = new KillcamQuiet({ audio: a });
  q.begin(); assert.equal(a._mute.sfx, true);
  let bus = null; q.sound(() => { bus = a._bus; });
  assert.equal(bus, 'ui', 'the replay\'s sounds are on the UI bus');
  q.end(); assert.equal(a._mute.sfx, false);
  a._mute.sfx = true; q.begin(); q.end();
  assert.equal(a._mute.sfx, true, 'a bus that was already muted stays muted');
  q.end(); assert.equal(a.muted.length, 4, 'end without begin does nothing');
});

test('livery: the far team-colour fill has one shared gain uniform the replay can turn off', async () => {
  const noop = () => {};
  const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k.startsWith('create') ? () => ({ addColorStop: noop }) : noop)), set: () => true });
  globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d }) };
  const THREE = await import('three');
  const { teamShader, teamFadeGain } = await import('../src/soldier_team_shader.js');
  const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  teamShader(sh);
  assert.equal(sh.uniforms.uTeamFadeGain, teamFadeGain, 'the shared object: one assignment reaches every program');
  assert.match(sh.vertexShader, /vTeamFade=uTeamFadeGain \*/);
  assert.equal(teamFadeGain.value, 1, 'on in play');
  // src/killcam_cast.js sets it to 0 in hideLive() and back to 1 in restore() (it imports the soldier model, so
  // it is checked in the browser: tools/killcam-shots.mjs frames at 40 and 80 m)
});
