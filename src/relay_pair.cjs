// Both relay runtimes use the same bounded, memory-only directory. The caller verifies that
// each advertiser owns an open room. A confirmation is tied to the requesting connection.
// Single source for both runtimes: the Node relay requires this file and edge/sync-asset.sh copies it to
// edge/src/relay_pair.cjs for the Worker (deployed from edge/ alone). Edit this file, never the copy;
// test/edge_relay_pair_copy.test.mjs fails when the two drift.
// LIMIT: Play Together actions per address per window (players sharing one address share it)
const WINDOW = 60000, LIMIT = 16, MAX_KEYS = 4096;
const keyOK = value => typeof value === 'string' && /^[a-f0-9]{48}$/.test(value);
const nameOK = value => typeof value === 'string' && value.length <= 12 && value.trim() === value &&
  value.length > 0 && !/[\u0000-\u001f\u007f-\u009f\p{Cf}]/u.test(value);
// IPv6 hextets that name one visitor: 4 = the /64 a home line or a phone gets. Budgets keyed by the full
// address would give one visitor 2^64 budgets (privacy addresses rotate inside the /64 anyway).
const V6_VISITOR_HEXTETS = 4;
// the budget key of a visitor address: an IPv4 address as it is (an IPv4-mapped IPv6 one unwrapped), an IPv6
// address as its /64 ('2001:db8:1:2::/64'); anything else unchanged
function addressBucket(ip) {
  if (typeof ip !== 'string' || !ip.includes(':')) return ip;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1];
  const [head, tail = ''] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [], right = tail ? tail.split(':') : [];
  const full = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  if (full.length !== 8 || !full.every(h => /^[0-9a-f]{1,4}$/.test(h))) return ip;
  return full.slice(0, V6_VISITOR_HEXTETS).map(h => h.replace(/^0+(?=.)/, '')).join(':') + '::/' + V6_VISITOR_HEXTETS * 16;
}
function addressHasher(salt, webCrypto = globalThis.crypto) {
  salt ??= webCrypto.getRandomValues(new Uint8Array(32));
  let hmac;
  return async value => {
    if (!value) return '';
    hmac ||= webCrypto.subtle.importKey('raw', salt, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const bytes = await webCrypto.subtle.sign('HMAC', await hmac, new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, '0')).join('');
  };
}

class PairDirectory {
  constructor(windowMs = WINDOW, webCrypto = globalThis.crypto) {
    this.window = windowMs;
    this.ads = new Map();
    this.rates = new Map();
    this.offers = new Map();
    this.address = addressHasher(undefined, webCrypto);
  }

  expire(now = Date.now()) {
    for (const map of [this.ads, this.rates, this.offers])
      for (const [key, value] of map) if (value.until <= now) map.delete(key);
  }

  take(key, now) {
    let rate = this.rates.get(key);
    if (!rate) {
      if (this.rates.size >= MAX_KEYS) return false;
      rate = { count: 0, until: now + this.window };
      this.rates.set(key, rate);
    }
    return ++rate.count <= LIMIT;
  }

  act(owner, address, ad, confirm, now = Date.now()) {
    this.expire(now);
    const unavailable = { t: 'error', msg: 'Pairing unavailable. Try the room code.' };
    if (!this.take(address || owner, now)) return unavailable;
    if (confirm) {
      const offer = this.offers.get(owner);
      this.offers.delete(owner);
      const target = offer && this.ads.get(offer.target);
      if (!target || offer.invite !== target.invite) return unavailable;
      return { t: 'confirmed', room: target.room, invite: target.invite };
    }
    this.ads.delete(owner);
    this.offers.delete(owner);
    if (!nameOK(ad.name) || (!address && !ad.last)) return unavailable;
    let nearby, last;
    for (const [target, candidate] of this.ads) {
      if (candidate.room === ad.room) continue;
      if (address && candidate.address === address && (!nearby || candidate.created >= this.ads.get(nearby).created)) nearby = target;
      if (ad.last && candidate.last === ad.last && (!last || candidate.created >= this.ads.get(last).created)) last = target;
    }
    const target = last || nearby;
    if (target) {
      const match = this.ads.get(target);
      this.offers.set(owner, { target, invite: match.invite, until: match.until });
      return { t: 'offer', name: match.name };
    }
    if (this.ads.size >= MAX_KEYS) return unavailable;
    this.ads.set(owner, { ...ad, created: ad.created ?? now, address, until: now + this.window });
    return { t: 'waiting', ms: this.window };
  }

  remove(owner) { this.ads.delete(owner); this.offers.delete(owner); }
}
const CONTROL = {
    resume: ['t','v','room','id','token'], seek: ['t','v','name','last'],
    confirm: ['t','v'], leave: ['t'],
};
function validControl(m) {
  const fields = CONTROL[m.t];
  if (!Array.isArray(fields) || Object.keys(m).some(k => !fields.includes(k))) return false;
  if (m.t === 'leave') return true;
  if (m.v !== 2) return false;
  if (m.t === 'seek') return nameOK(m.name) && (m.last === undefined || keyOK(m.last));
  if (m.t === 'resume') return typeof m.room === 'string' && /^[ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/.test(m.room) &&
    Number.isInteger(m.id) && m.id > 0 && m.id < 100 && keyOK(m.token);
  return true;
}
module.exports = { addressBucket, addressHasher, PairDirectory, keyOK, nameOK, validControl, WINDOW, LIMIT };
