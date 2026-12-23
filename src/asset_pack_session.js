// One selection owns the active requests. Hash-verified disk entries survive
// navigation. Readers outside the selected set release their in-memory bytes.
import { ASSET_PACK_CONFIG } from './asset_pack_format.js';
import { selectPacks } from './asset_pack_plan.js';

// wanted(name): false drops a pack from every selection (the scan packs under ?real=0).
// early(name): optional packs whose download starts with the blocking ones (they are still consumed after them),
// so their bytes are in hand by the time the match goes live.
export function createPackSession({ manifest, cache, baseUrl, loadNamedPack, onVehicles, onWeapons, onAudio, early = () => false, wanted = () => true }) {
  const readers = new Map(), failures = new Map();
  const bind = { vehicles: onVehicles, weapons: onWeapons, audio: onAudio };
  let current = Promise.resolve(), blockingReady = Promise.resolve(), controller;
  let generation = 0, pendingOptional = new Set();
  let metrics = { bytesDownloaded: 0, downloadMs: 0, fetchedPacks: 0, cachedPacks: 0 };
  const snapshot = () => ({
    resident: [...readers.keys()], failed: [...failures].map(([name, reason]) => ({ name, reason })),
  });

  // Only the packs the map's selection actually uses: `only` names the environment and prop groups the job
  // asked for, so a map whose arena plans none (pier) does not fetch legacy shared groups. `priority` names
  // the packs a match waits for; those are requested in parallel up front and decoded one at a time in
  // order. Packs outside it (audio, extra weapon packs) load after them; whenBlocking() resolves before them
  // so a match or the menu never waits on them. Without `priority` every pack is blocking, as before.
  function load(spec, signal, consume, progress, priority, gen, only, markReady) {
    const names = selectPacks(spec).filter(name => manifest.packs[name] && wanted(name) &&
      (!only || !/^(sky|tex|props)-/.test(name) || only.has(name)));
    for (const [name, reader] of readers) if (!names.includes(name)) {
      readers.delete(name);
      reader.release();
      bind[name]?.(null);
    }
    failures.clear();
    const blocking = name => !priority || priority.has(name);
    const blockingNames = names.filter(blocking);
    const optionalNames = names.filter(name => !blocking(name));
    pendingOptional = new Set(optionalNames);
    const total = blockingNames.reduce((sum, name) => sum + manifest.packs[name].bytes, 0);
    const ahead = new Map(); // name -> { result (promise), seen (last progress snapshot), report }
    const request = (name) => {
      const slot = { seen: null, report: null, t0: performance.now() };
      slot.result = loadNamedPack(manifest, name, { cache, baseUrl, signal,
        onProgress: s => { slot.seen = s; slot.report?.(s); },
      }).then((res) => {
        if (res?.ok) {
          if (res.cached) metrics.cachedPacks++;
          else {
            metrics.fetchedPacks++;
            metrics.bytesDownloaded += manifest.packs[name].bytes || 0;
            metrics.downloadMs += Math.max(0, performance.now() - slot.t0);
          }
        }
        return res;
      }).catch(() => ({ ok: false, reason: 'network' }));
      ahead.set(name, slot);
    };
    // without an explicit blocking set, requests run up to prefetchAhead packs ahead of the one being
    // decoded (the original pipelining); with one, every blocking pack is requested in parallel up front
    const prefetch = (from) => {
      if (priority) return;
      for (let k = from; k < names.length && k <= from + ASSET_PACK_CONFIG.prefetchAhead; k++) {
        const n = names[k];
        if (!readers.has(n) && !ahead.has(n)) request(n);
      }
    };
    if (priority) for (const name of blockingNames) if (!readers.has(name)) request(name);
    if (priority) for (const name of optionalNames) if (early(name) && !readers.has(name)) request(name);
    const dropAhead = () => { for (const slot of ahead.values()) slot.result.then(r => r.reader?.release()); ahead.clear(); };
    const stale = () => signal.aborted || gen !== generation;
    return (async () => {
      let completed = 0;
      for (let i = 0; i < blockingNames.length; i++) {
        const name = blockingNames[i], bytes = manifest.packs[name].bytes;
        const report = (fraction, label) => {
          if (!stale()) progress?.((completed + fraction * bytes) / total, label + name);
        };
        prefetch(i);
        if (!readers.has(name)) {
          const slot = ahead.get(name);
          ahead.delete(name);
          slot.report = s => report(Math.min(s.loaded / bytes, 1) / 2, 'Loading ');
          if (slot.seen) slot.report(slot.seen);
          const result = await slot.result;
          if (stale()) { result.reader?.release(); dropAhead(); markReady(); return; }
          if (result.ok) {
            readers.set(name, result.reader);
            bind[name]?.(result.reader);
          } else failures.set(name, result.reason);
        }
        report(0.5, 'Preparing ');
        await consume?.(name, readers.get(name), fraction => report((1 + fraction) / 2, 'Preparing '));
        if (stale()) { dropAhead(); markReady(); return; }
        report(1, 'Prepared ');
        completed += bytes;
      }
      markReady();
      // optional packs stream in after the blocking set; an abandoned selection drops them
      for (const name of optionalNames) {
        if (stale()) return;
        if (!ahead.has(name)) request(name);
        const slot = ahead.get(name);
        ahead.delete(name);
        const result = await slot.result;
        if (stale()) { result?.reader?.release(); dropAhead(); return; }
        if (result.ok) {
          readers.set(name, result.reader);
          bind[name]?.(result.reader);
          try { await consume?.(name, result.reader, () => {}); } catch { /* optional pack */ }
        } else failures.set(name, result.reason);
      }
    })().finally(markReady);
  }

  function begin(spec, consume, progress, priority, only) {
    controller?.abort();
    controller = new AbortController();
    const gen = ++generation;
    let markReady;
    const ready = new Promise(resolve => { markReady = resolve; });
    blockingReady = ready;
    current = load(spec, controller.signal, consume, progress, priority, gen, only, markReady);
    return current;
  }
  const whenBlocking = () => blockingReady;

  async function whenSettled(name, ms = ASSET_PACK_CONFIG.matchWaitMs) {
    if (!manifest.packs[name] || failures.has(name) || readers.has(name)) return readers.has(name);
    let timer;
    const wait = pendingOptional.has(name) ? current : blockingReady;
    try { await Promise.race([wait, new Promise(resolve => { timer = setTimeout(resolve, ms); })]); }
    finally { clearTimeout(timer); }
    return readers.has(name);
  }
  return {
    reader: name => readers.get(name) || null,
    snapshot,
    begin,
    whenBlocking,
    whenSettled,
    stats: () => ({ ...metrics }),
    resetStats: () => { metrics = { bytesDownloaded: 0, downloadMs: 0, fetchedPacks: 0, cachedPacks: 0 }; },
  };
}
