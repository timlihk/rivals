import assert from 'node:assert/strict';
import { connect } from './relay_client.mjs';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const code = /^[ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/;
export function quickCases(test, getURL, grace, windowMs) {
  let address = 100;
  const fixture = run => async () => {
    const sockets = [];
    const defaultIP = '192.0.2.' + ++address;
    async function open(intent, ip = defaultIP) {
      const c = await connect(getURL(), intent, { headers: { 'CF-Connecting-IP': ip } });
      sockets.push(c); return c;
    }
    async function host(name, ip, cap = 2) {
      const c = await open('host=1', ip);
      c.send({ t:'host', v:2, name, cap, recover:1 });
      return { c, ...await c.type('hosted') };
    }
    async function enter(room, msg) {
      const c = await open('join=' + room);
      c.send({ v:2, room, ...msg });
      return { c, ...await c.next(m => ['joined','resumed','error'].includes(m.t)) };
    }
    try { await run({ open, host, enter }); }
    finally { for (const c of sockets) { if (c.ws.readyState === 1) c.send({ t:'leave' }); await c.close(); } }
  };

  test('recovery preserves both seats, rotates tokens and rejects cross-seat, live and spent credentials', fixture(async ({host, enter}) => {
    const h = await host('Host'), g = await enter(h.room, { t:'join', recover:1 });
    const resume = (id, token) => enter(h.room, { t:'resume', id, token });
    assert.ok(/^[a-f0-9]{48}$/.test(g.token));
    assert.equal((await resume(g.me, g.token)).t, 'error');
    await g.c.close(); assert.equal((await h.c.type('away')).id, g.me);
    assert.equal((await enter(h.room, {t:'join'})).t, 'error');
    assert.equal((await resume(g.me, h.token)).t, 'error');
    const restored = await resume(g.me, g.token);
    assert.equal(restored.me, g.me); assert.ok(restored.token !== g.token);
    assert.equal((await h.c.type('back')).id, g.me);
    // the page spoke on the restored socket, so it has the new token: the old one is spent (until then a lost
    // 'resumed' reply would still let the old token resume, server.js onResume prevToken)
    restored.c.send({ t:'ping', ts:1 }); await restored.c.type('pong');
    await restored.c.close(); await h.c.type('away');
    assert.equal((await resume(g.me, g.token)).t, 'error');
    const again = await resume(g.me, restored.token);
    await h.c.close(); await again.c.type('away');
    const owner = await resume(h.me, h.token);
    assert.equal(owner.host, h.me); assert.equal(owner.me, h.me);
    owner.c.send({ t:'relay', d:'same match' });
    assert.equal((await again.c.type('relay')).d, 'same match');
  }));

  test('expired guest leaves the roster, expired host ends the room including its tokens', fixture(async ({host, enter}) => {
    const h = await host('Host'), g = await enter(h.room, {t:'join', recover:1});
    await g.c.close(); await h.c.type('away');
    await h.c.next(m => m.t === 'peer' && !m.on, grace + 4000);
    assert.equal((await enter(h.room,{t:'resume',id:g.me,token:g.token})).t,'error');
    const replacement = await enter(h.room, {t:'join', recover:1});
    assert.ok(replacement.me > g.me);
    await h.c.close(); await replacement.c.type('away');
    assert.match((await replacement.c.type('ended',grace + 4000)).msg,/Host/);
    assert.equal((await enter(h.room,{t:'resume',id:h.me,token:h.token})).t,'error');
  }));

  test('heartbeat expires a silent transport while a pinging peer stays in the room', fixture(async ({host,enter}) => {
    const h = await host('Host'), guest = await enter(h.room,{t:'join',recover:1});
    const beats = setInterval(() => h.c.send({t:'ping',ts:1}),250);
    try {
      assert.equal((await h.c.type('away',8500)).id,guest.me);
      assert.equal((await enter(h.room,{t:'resume',id:guest.me,token:guest.token})).t,'resumed');
      assert.equal(h.c.closed,null);
    } finally { clearInterval(beats); }
  }));

  test('a lone host resumes its last socket; another room token and a made-up token cannot claim it', fixture(async ({host, enter}) => {
    const a = await host('Host'), b = await host('Neighbor');
    await a.c.close();
    await sleep(40);
    for (const token of [b.token, '0'.repeat(48)]) {
      assert.equal((await enter(a.room,{t:'resume',id:a.me,token})).t,'error');
    }
    const resumed = await enter(a.room,{t:'resume',id:a.me,token:a.token});
    assert.equal(resumed.t,'resumed');
    assert.equal(resumed.host,resumed.me);
    assert.equal((await enter(a.room,{t:'join'})).t,'joined');
  }));

  test('a shared previous-room key offers a new room across IPs only while both opt in', fixture(async ({host, enter}) => {
    const first = await host('Ada'), child = await enter(first.room,{t:'join',recover:1});
    const key = (await child.c.type('partner')).key;
    assert.ok(key === (await first.c.type('partner')).key);
    const next = await host('Ada','192.0.2.51'), guest = await host('Ben','192.0.2.52');
    next.c.send({t:'seek',v:2,name:'Ada',last:key}); await next.c.type('waiting');
    guest.c.send({t:'seek',v:2,name:'Ben'}); await guest.c.type('waiting');
    guest.c.send({t:'seek',v:2,name:'Ben',last:key}); assert.deepEqual(await guest.c.type('offer'),{t:'offer',name:'Ada'});
    guest.c.send({t:'confirm',v:2}); assert.equal((await guest.c.type('confirmed')).room,next.room);
  }));

  test('malformed controls and an unissued invitation fail closed', fixture(async ({host,enter}) => {
    const parent = await host('Host');
    for (const m of [{t:'seek',v:2,name:''}, {t:'seek',v:2,name:'Ada',last:3},
      {t:'confirm',v:3}, {t:'confirm',v:2,room:parent.room}, {t:'seek',v:2,name:'X'.repeat(300)}]) {
      parent.c.send(m); assert.equal((await parent.c.type('error')).t,'error');
    }
    assert.equal((await enter(parent.room,{t:'join',invite:'0'.repeat(48)})).t,'error');
    assert.equal((await enter(parent.room,{t:'join',recover:'yes'})).t,'error');
  }));

  test('nearby pairing is a name-only offer, then a separate confirmation and join', fixture(async ({host,enter}) => {
    const h = await host('Ada','192.0.2.1'), g = await host('Ben','192.0.2.1');
    const seek = p => p.c.send({t:'seek', v:2, name:p.roster[0].n});
    h.c.send({t:'confirm',v:2}); await h.c.type('error');
    seek(h); await h.c.type('waiting');
    const other = await host('Other','192.0.2.2');
    seek(other); await other.c.type('waiting');
    seek(g); assert.deepEqual(await g.c.type('offer'),{t:'offer',name:'Ada'});
    assert.ok(await h.c.none(m => m.t === 'peer', 30));
    g.c.send({t:'confirm',v:2}); const offer = await g.c.type('confirmed');
    assert.ok(code.test(offer.room)); assert.equal(offer.room,h.room);
    g.c.send({t:'confirm',v:2}); await g.c.type('error');
    assert.equal((await enter(h.room,{t:'join',invite:offer.invite})).t,'joined');
  }));

  test('pairing window expires and repeated lookups reach a bounded refusal', fixture(async ({host}) => {
    const h = await host('Host','192.0.2.3'), g = await host('Guest','192.0.2.3');
    const seek = p => p.c.send({t:'seek',v:2,name:'Player'});
    seek(h); await h.c.type('waiting');
    await sleep(windowMs + 80);
    seek(g); await g.c.type('waiting');
    for (let i=0;i<7;i++) { seek(g); await g.c.type('waiting'); }
    seek(g); await g.c.type('error');
  }));

  test('confirmed invitations cannot follow a different host into the same room code', fixture(async ({host,enter}) => {
    const original = await host('Host', undefined, 4), seeker = await host('Guest');
    original.c.send({t:'seek',v:2,name:'Host'}); await original.c.type('waiting');
    seeker.c.send({t:'seek',v:2,name:'Guest'}); await seeker.c.type('offer');
    seeker.c.send({t:'confirm',v:2}); const offer = await seeker.c.type('confirmed');
    const successor = await enter(original.room,{t:'join',recover:1});
    original.c.send({t:'leave'});
    await successor.c.next(m => m.t === 'roster' && m.host === successor.me);
    assert.equal((await enter(original.room,{t:'join',invite:offer.invite})).t,'error');
    assert.equal((await enter(original.room,{t:'join'})).t,'joined');
  }));
}
