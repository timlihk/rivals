// Stable material slots start with small coloured mips. Only the selected map
// can replace them. Stale asynchronous decodes close without touching the GPU.
import * as THREE from 'three';
import SKY_DATA from '../assets/sky/sky.json';
import { environmentGroups, PHOTO_CHANNELS, PHOTO_GROUPS, PROCEDURAL_SKY_MAPS, SKY_KEYS } from './asset_pack_groups.js';
import { photoAnisotropy } from './config_render.js';
import { decodePhoto } from './asset_image.js';
import { embeddedBlob } from './asset_embed.js';

const trial = typeof __KTX2_TRIAL__ !== 'undefined' && __KTX2_TRIAL__;
const COLOURS = {
  floor: '#88837b', wall: '#aaa7a1', corr: '#aaa39b', wood: '#917150', planks: '#877057',
  sand: '#bea788', stone: '#aa967b', asphalt: '#666568', tread: '#797a7a', paint: '#a49a90',
  gravel: '#948777', plaster: '#aa978b', roof: '#976b54', brick: '#996d57', cobble: '#93918c',
};
function chip(colour) {
  const c = document.createElement('canvas');
  c.width = c.height = 2;
  const ctx = c.getContext('2d');
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, 2, 2);
  return c;
}

export function createEnvironment(renderer, quality) {
  const base = chip('#b7c5d3');
  const skies = Object.fromEntries(SKY_KEYS.map(k => [k, { image: base, data: SKY_DATA[k] }]));
  const tex = {}, slots = new Map(), resident = new Map(), staged = new Map();
  let plan = null;
  const stats = { worker: 0, dom: 0, closed: 0, failed: [] };
  const lastTiming = { decodeMs: 0, uploadMs: 0 };
  for (const key of Object.values(PHOTO_GROUPS).flat()) {
    tex[key] = {};
    for (const [channel, slot] of Object.entries(PHOTO_CHANNELS)) {
      const fallback = chip(channel === 'col' ? COLOURS[key] : channel === 'nor' ? '#8080ff' : '#ffca00');
      const t = new THREE.Texture(fallback);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = channel === 'col' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = photoAnisotropy(quality, renderer.capabilities.getMaxAnisotropy());
      t.needsUpdate = true;
      slots.set('tex/' + key + '_' + channel + '.webp', { t, fallback });
      tex[key][slot] = t;
    }
  }

  function reset(path) {
    const slot = slots.get(path);
    if (slot) {
      slot.t.dispose();
      if (trial && slot.t.isCompressedTexture) Object.assign(slot.t, {
        isCompressedTexture: false, mipmaps: [], format: THREE.RGBAFormat, generateMipmaps: true, flipY: true,
      });
      delete slot.t.userData.uploadedSize;
      slot.t.image = slot.fallback;
      slot.t.needsUpdate = true;
    } else {
      const sky = skies[path.slice(4, -5)];
      if (trial) { sky.compressed?.dispose(); delete sky.compressed; }
      sky.image = base;
    }
    resident.delete(path);
  }

  function dropStaged(path) {
    const entry = staged.get(path);
    if (!entry) return;
    if (entry.image?.close) { entry.image.close(); stats.closed++; }
    staged.delete(path);
  }

  // ormK: size of the occlusion/roughness/metal maps relative to the tier's (config_render.js TEX_SCALE
  // photoOrm). A slot is resident under its tier and, for those maps, that size.
  const variant = (path, tier, ormK) => (path.endsWith('_arm.webp') ? tier + '@' + ormK : tier);

  function planGroups(map, tier, ormK = 1) {
    // Harbour Pier generates its sky and surface fields in the renderer. Maps with procedural skies
    // skip sky-* so they never decode an unused 4K/8K sky canvas or fetch a sky pack.
    const groups = (map === 'pier' ? [] : environmentGroups(map, tier))
      .filter(g => !(PROCEDURAL_SKY_MAPS.includes(map) && g.name.startsWith('sky-')));
    const paths = new Set(groups.flatMap(g => g.paths));
    for (const [path, entry] of staged) {
      if (entry.variant !== variant(path, tier, ormK) || !paths.has(path)) dropStaged(path);
    }
    plan = { map, tier, groups, ormK };
    stats.failed = [];
    return plan;
  }

  function evictStale(selection) {
    const tier = selection.tier, ormK = selection.ormK || 1;
    const paths = new Set((selection.groups || []).flatMap(g => g.paths));
    for (const [path, old] of resident) if (old !== variant(path, tier, ormK) || !paths.has(path)) reset(path);
  }

  function select(map, tier, ormK = 1) {
    const next = planGroups(map, tier, ormK);
    evictStale(next);
    return next;
  }

  function uploadDecoded(path, image, w, h, sky, vKey, onSky) {
    const t0 = performance.now();
    try {
      if (sky) {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(image, 0, 0);
        const key = path.slice(4, -5);
        skies[key].image = c;
        onSky?.(key);
      } else {
        const { t } = slots.get(path);
        t.dispose(); // WebGL2 immutable storage changes size from the placeholder.
        t.image = image;
        t.needsUpdate = true;
        renderer.initTexture(t);
        // WebGL owns the pixels. Restore starts these slots again from their Blob.
        if (image.close) {
          t.userData.uploadedSize = [w, h];
          t.image = slots.get(path).fallback;
        }
      }
      resident.set(path, vKey);
    } finally {
      if (image?.close) { image.close(); stats.closed++; }
      lastTiming.uploadMs += performance.now() - t0;
    }
  }

  function uploadStaged(selection, onSky) {
    const paths = new Set((selection?.groups || []).flatMap(g => g.paths));
    for (const [path, entry] of [...staged]) {
      if (!paths.has(path) || entry.variant !== variant(path, selection.tier, selection.ormK || 1)) continue;
      staged.delete(path);
      uploadDecoded(path, entry.image, entry.w, entry.h, entry.sky, entry.variant, onSky);
    }
  }

  async function load(group, selection, reader, packed, onSky, progress, opts = {}) {
    const upload = opts.upload !== false;
    if (!upload && !packed) return; // single-file pages already have embedded blobs; nothing to fetch/decode in menu
    const half = selection.tier === 'tablet';
    for (const [index, path] of group.paths.entries()) {
      if (plan !== selection) return;
      const vKey = variant(path, selection.tier, selection.ormK || 1);
      if (resident.has(path) || (!upload && staged.get(path)?.variant === vKey)) {
        progress?.((index + 1) / group.paths.length);
        continue;
      }
      const sky = path.startsWith('sky/');
      const small = half && (sky || path.endsWith('_nor.webp'));
      let blob;
      if (upload && trial && reader?.upload) {
        try {
          const t0 = performance.now();
          const t = await reader.upload(path, slots.get(path)?.t, () => plan === selection);
          lastTiming.uploadMs += performance.now() - t0;
          if (plan !== selection) return;
          if (sky) {
            const key = path.slice(4, -5);
            skies[key].compressed = t;
            onSky?.(key);
          }
          resident.set(path, vKey);
          progress?.((index + 1) / group.paths.length);
          continue;
        } catch (error) {
          if (plan !== selection) return;
          reset(path);
          blob = await reader.fallbackBlob(path, error);
          if (plan !== selection) return;
        }
      } else {
        if (upload && staged.get(path)?.variant === vKey) {
          const entry = staged.get(path);
          staged.delete(path);
          uploadDecoded(path, entry.image, entry.w, entry.h, entry.sky, entry.variant, onSky);
          progress?.((index + 1) / group.paths.length);
          continue;
        }
        blob = packed ? reader?.getBlob(path) : embeddedBlob((small ? 'tablet/' : '') + path);
      }
      if (!blob) { stats.failed.push(path); continue; }
      const origWidth = sky ? 8192 : 1024;
      const orm = path.endsWith('_arm.webp') ? selection.ormK || 1 : 1;
      const w = Math.min(renderer.capabilities.maxTextureSize, (half ? origWidth / 2 : origWidth) * orm);
      const h = sky ? Math.round(2139 * w / origWidth) : w;
      let image = null;
      const d0 = performance.now();
      try {
        const result = await decodePhoto(blob, w, h, !sky, !upload);
        lastTiming.decodeMs += performance.now() - d0;
        image = result.image;
        if (!image) {
          if (upload) stats.failed.push(path);
          progress?.((index + 1) / group.paths.length);
          continue;
        }
        if (plan !== selection) {
          if (image.close) { image.close(); stats.closed++; }
          return;
        }
        stats[result.worker ? 'worker' : 'dom']++;
        if (!upload) {
          dropStaged(path);
          staged.set(path, { image, w, h, sky, variant: vKey });
          image = null; // owned by staged
        } else {
          uploadDecoded(path, image, w, h, sky, vKey, onSky);
          image = null; // closed by uploadDecoded
        }
      } catch {
        lastTiming.decodeMs += performance.now() - d0;
        if (image?.close) { image.close(); stats.closed++; }
        if (upload) stats.failed.push(path);
      }
      progress?.((index + 1) / group.paths.length);
    }
  }

  return {
    tex, skies, stats, lastTiming, planGroups, evictStale, select, load, uploadStaged,
    reset() {
      plan = null;
      for (const path of [...staged.keys()]) dropStaged(path);
      for (const path of [...resident.keys()]) reset(path);
    },
  };
}
