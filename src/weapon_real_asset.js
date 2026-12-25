// Bytes for the real weapon models (the seven service weapons and the three that replace built-in guns). The pack reader is optional: a missing
// pack, a bad id, or a released reader returns null and never throws. The
// procedural builders provide a fallback until the packed model is ready.

const WEAPON_IDS = Object.freeze(['ak12', 'benelli', 'm4a1', 'm82', 'mp7', 'python', 'qbu203', 'qbz191', 'r700', 'scarl', 'w1300']);
const LOD_SUFFIX = Object.freeze({ full: '.glb', lod: '_lod.glb', manifest: '.json' });

let reader = null;

/**
 * Install the weapons-pack reader. Pass null when that pack is released.
 * @param {{ getArrayBuffer?: (name: string) => ArrayBuffer|null }|null} next
 */
export function bindRealWeaponReader(next) {
  reader = next && typeof next.getArrayBuffer === 'function' ? next : null;
}

/**
 * @param {string} id one of ak12, benelli, m4a1, m82, mp7, qbu203, qbz191, r700, scarl, w1300
 * @param {'full'|'lod'|'manifest'} [lod] full glb, lod glb, or the json manifest
 * @returns {Promise<{ id: string, lod: string, name: string, bytes: Uint8Array, json: object|null }|null>}
 */
export async function getRealWeaponAsset(id, lod = 'full') {
  try {
    return readWeapon(id, lod);
  } catch (e) {
    return null;
  }
}

function readWeapon(id, lod) {
  const suffix = LOD_SUFFIX[lod];
  if (!reader || typeof id !== 'string' || WEAPON_IDS.indexOf(id) === -1 || !suffix) return null;
  const name = 'weapons_real/' + id + suffix;
  const buf = reader.getArrayBuffer(name);
  if (!buf || !buf.byteLength) return null;
  const bytes = new Uint8Array(buf.byteLength);
  bytes.set(new Uint8Array(buf));
  let json = null;
  if (lod === 'manifest') {
    json = JSON.parse(new TextDecoder().decode(bytes));
    if (!json || typeof json !== 'object') return null;
  }
  return { id, lod, name, bytes, json };
}
