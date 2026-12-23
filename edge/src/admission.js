// One SQLite-backed object accounts for upgrades across all room objects. No game frames visit it.
import { DurableObject } from 'cloudflare:workers';
import pairing from './relay_pair.cjs';
import { QUOTA } from './quota.js';
export { QUOTA } from './quota.js';
export const gate = env => env.ADMISSION.get(env.ADMISSION.idFromName('global'));

export class Admission extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.directory = new pairing.PairDirectory(Number(env.PAIR_MS) || pairing.WINDOW);
    this.sql.exec('CREATE TABLE IF NOT EXISTS leases (id TEXT PRIMARY KEY, ip TEXT, room TEXT, until INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS attempts (ip TEXT PRIMARY KEY, n INTEGER, misses INTEGER, until INTEGER)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS held (id TEXT PRIMARY KEY)');
    this.sql.exec('CREATE TRIGGER IF NOT EXISTS releaseHeld AFTER DELETE ON leases BEGIN DELETE FROM held WHERE id=OLD.id; END');
    // Admission leases outlive a pairing window. Keep their accounting keys pseudonymous even
    // across hibernation. Existing live leases retain their counters through the one-time upgrade.
    ctx.blockConcurrencyWhile(async () => {
      let salt = ctx.storage.kv.get('quota-salt');
      if (!salt) {
        salt = crypto.getRandomValues(new Uint8Array(32));
        this.quotaKeys = pairing.addressHasher(salt);
        const rows = this.sql.exec('SELECT ip FROM leases UNION SELECT ip FROM attempts').toArray();
        const updates = await Promise.all(rows.map(async ({ip}) => [ip, await this.addressKey(ip)]));
        this.ctx.storage.transactionSync(() => {
          for (const [ip, key] of updates) {
            this.sql.exec('UPDATE leases SET ip=? WHERE ip=?', key, ip);
            this.sql.exec('UPDATE attempts SET ip=? WHERE ip=?', key, ip);
          }
          this.ctx.storage.kv.put('quota-salt', salt);
        });
      } else this.quotaKeys = pairing.addressHasher(salt);
    });
  }

  addressKey(ip) { return ip === 'local' ? 'local' : this.quotaKeys(ip); }

  async reserve(ip, room, joining = false) {
    ip = await this.addressKey(ip);
    const now = Date.now(), sql = this.sql;
    sql.exec('DELETE FROM leases WHERE until <= ?', now);
    sql.exec('DELETE FROM attempts WHERE until <= ?', now);
    const count = (query, ...params) => sql.exec(query, ...params).one().n;
    if (count('SELECT count(*) AS n FROM leases WHERE id NOT IN (SELECT id FROM held)') >= QUOTA.sockets ||
        count('SELECT count(*) AS n FROM leases WHERE ip=? AND id NOT IN (SELECT id FROM held)', ip) >= QUOTA.address) return null;
    const known = room !== 'invalid' && count('SELECT count(*) AS n FROM leases WHERE room=?', room) > 0;
    const missing = joining && !known;
    if (missing) room = 'invalid';
    if (!known && room !== 'invalid' &&
        count("SELECT count(DISTINCT room) AS n FROM leases WHERE room <> 'invalid'") >= QUOTA.rooms) return null;
    if (joining && count('SELECT coalesce(max(misses),0) AS n FROM attempts WHERE ip=?', ip) >= QUOTA.misses) return null;
    if (count('SELECT coalesce(max(n),0) AS n FROM attempts WHERE ip=?', ip) >= QUOTA.attempts) return null;
    if (count('SELECT count(*) AS n FROM attempts') >= QUOTA.sockets &&
        !count('SELECT count(*) AS n FROM attempts WHERE ip=?', ip)) return null;
    sql.exec('INSERT INTO attempts VALUES (?,1,?,?) ON CONFLICT(ip) DO UPDATE SET n=n+1, misses=misses+excluded.misses',
      ip, missing ? 1 : 0, now + QUOTA.windowMs);
    const id = crypto.randomUUID(), until = now + (room === 'invalid' ? QUOTA.pendingMs : QUOTA.sessionMs);
    sql.exec('INSERT INTO leases (id,ip,room,until) VALUES (?,?,?,?)', id, ip, room, until);
    if (await this.ctx.storage.getAlarm() == null) await this.ctx.storage.setAlarm(now + QUOTA.windowMs);
    return { id, until, missing };
  }

  async alarm() {
    const now = Date.now();
    this.sql.exec('DELETE FROM leases WHERE until <= ?', now);
    this.sql.exec('DELETE FROM attempts WHERE until <= ?', now);
    const { next } = this.sql.exec('SELECT min(until) AS next FROM (SELECT until FROM leases UNION ALL SELECT until FROM attempts)').one();
    if (next !== null) await this.ctx.storage.setAlarm(Math.min(next, now + QUOTA.windowMs));
  }

  async pair(id, ad, confirm) {
    const lease = this.sql.exec('SELECT ip,room FROM leases WHERE id=? AND until>?', id, Date.now()).toArray()[0];
    if (!lease || lease.room !== ad.room) return { t: 'error', msg: 'Pairing unavailable.' };
    const last = ad.last && await this.directory.address('partner:' + ad.last);
    const address = await this.directory.address(lease.ip === 'local' ? '' : lease.ip);
    const result = this.directory.act(id, address, { ...ad, last }, confirm);
    // One short memory timer keeps the directory awake throughout active invitations.
    if (!this.pairTimer) this.pairTimer = setInterval(() => {
      this.directory.expire();
      if (!this.directory.rates.size && !this.directory.ads.size && !this.directory.offers.size) { clearInterval(this.pairTimer); this.pairTimer = null; }
    }, Math.min(1000, this.directory.window));
    return result;
  }

  failedResume(id) {
    this.sql.exec('UPDATE attempts SET misses=misses+1 WHERE ip=(SELECT ip FROM leases WHERE id=?)', id);
  }
  park(id, expires) {
    this.directory.remove(id);
    this.sql.exec('INSERT OR IGNORE INTO held SELECT id FROM leases WHERE id=?', id);
    this.sql.exec('UPDATE leases SET until=min(until,?) WHERE id=?', expires, id);
  }
  unpublish(id) { this.directory.remove(id); }
  release(id) { this.directory.remove(id); this.sql.exec('DELETE FROM leases WHERE id=?', id); }
}
