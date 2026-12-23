// Debug only, with ?flashdbg in the URL (not ?debug, which turns on the debug overlay, src/main.js, and its
// periodic stalls): where does a second soldier_atlas material come from?
// Every clone of a soldier_atlas material is stamped with its source's id and the stack that made it, and every
// hit-flash copy (src/soldier_team_shader.js) logs its base's id, defines and stamp to window.__flashDbg.
// Without the flag nothing is installed and flashDebug is null.
import * as THREE from 'three';

const stack = () => String(new Error().stack || '').split('\n').slice(2, 14).join('\n');

function install() {
  const log = [];
  const proto = THREE.Material.prototype, clone = proto.clone;
  proto.clone = function cloneStamped() {
    const c = clone.call(this);
    if (this.name === 'soldier_atlas') Object.defineProperty(c, '__madeAt', { value: { from: this.id, stack: stack() } });
    return c;
  };
  globalThis.__flashDbg = log;
  return {
    note(f, base) {
      log.push({ flashId: f.id, baseId: base.id, baseDefines: Object.keys(base.defines || {}).join('+'),
        baseMadeAt: base.__madeAt || null, calledFrom: stack() });
    },
  };
}

const flagged = () => {
  try { return typeof location !== 'undefined' && new URLSearchParams(location.search).has('flashdbg'); } catch { return false; }
};
export const flashDebug = flagged() ? install() : null;
