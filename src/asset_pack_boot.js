// Pack entry installed before game construction. Menu boot only attaches the session.
import { PACK_MANIFEST } from './asset_pack_manifest.js';
import { createPackSession } from './asset_pack_session.js';
import { ASSET_PACK_CONFIG } from './asset_pack_format.js';
import { createPackCache } from './asset_pack_cache.js';
import { trialPackLoader } from './asset_pack_ktx2.js';
import { loadNamedPack } from './asset_pack.js';
import { bindServicePack } from './weapon_service_pack.js';
import { bindVehiclesPack, onVehicleMapChanged } from './vehicle_real_pack.js';
import { attachRealPacks } from './peak_real_loader.js';
import { realEnabled } from './real_maps.js';

const MARK = 'rivals-pack-boot';
let session = null;

globalThis.__RIVALS_VEHICLE_SOURCE__ = async (type) => {
  if (!session || typeof type !== 'string' || !/^[a-z0-9]+$/.test(type)) return null;
  try {
    await session.whenSettled('vehicles', ASSET_PACK_CONFIG.matchWaitMs);
    const held = session.reader('vehicles');
    if (!held) return null;
    const buf = held.getArrayBuffer('vehicles/' + type + '.glb');
    if (!buf || !buf.byteLength) return null;
    return new Uint8Array(buf);
  } catch (e) {
    return null;
  }
};

// The build injects this module before main. Attach synchronously so an immediate
// Deploy or a room deep link sees the same source as a later menu selection.
globalThis.__RIVALS_ATTACH_PACKS__ = game => {
  const cache = createPackCache(), baseUrl = new URL('.', document.baseURI).href;
  // ?real=0 (or the pilot's ?peakreal=0) keeps every map on its procedural look (before / after comparisons):
  // no scan packs are fetched at all.
  const scans = realEnabled(location.search);
  session = createPackSession({
    manifest: PACK_MANIFEST, loadNamedPack: typeof __KTX2_TRIAL__ !== 'undefined' && __KTX2_TRIAL__
      ? trialPackLoader(game, loadNamedPack) : loadNamedPack, cache, baseUrl,
    onVehicles: reader => bindVehiclesPack(reader, game),
    onWeapons: bindServicePack,
    // the recorded sound pack: decoded lazily by src/audio_pack.js; null when released (synthesis again)
    onAudio: reader => game.audio?.attachPack(reader),
    wanted: name => scans || !name.startsWith('real-'),
    early: name => name.startsWith('real-'), // a map's scans download during the loading screen
  });
  game.__packSession = session;
  game.__packBoot = MARK;
  game.onAssetMapChanged = () => onVehicleMapChanged(game);
  // The scanned surfaces: the codec pack is loaded through the same verified loader and cache as the session's.
  if (scans) {
    attachRealPacks(game, name => loadNamedPack(PACK_MANIFEST, name, { cache, baseUrl }));
  }
};
