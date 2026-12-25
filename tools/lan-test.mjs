// End-to-end LAN 1v1 test: starts server.js, opens a host and a guest in two headless Chromes,
// plays a whole match by scripting each side to shoot the other in turn, and checks both ends agree.
//   node tools/lan-test.mjs [--html=rivals.html] [--rounds=all|N] [--weapon=ar] [--map=pier] [--weather=storm|random]
//     [--range=5,9] shooter distance band in m (long-range case: --range=25,35)
//     [--strafe=0] the victim slides side to side by this many m while being shot (moving-target case)
//     [--lag=0 --jitter=0 --stall=0 --loss=0] network conditioner (tools/lag-proxy.mjs): player-to-player round
//       trip ms, extra random ms, ms frozen every 9 s, share of chunks delayed like a TCP retransmit
//     [--pick] after rounds 1 and 2 the fallen player picks the shotgun on the between-rounds card: both pages must agree
//     [--one-browser] two independent windows in one Chrome process
//     [--fx-marks] compare a host rifle mark with the guest's tablet rendering of the same shot
//     [--port=N] relay port (the lag proxy uses N + 1)
//     [--countdown-frame-ms=N] delay host animation frames during the countdown to exercise a slow match start
//     [--rules=standard|realistic] the host's rule preset (the guest picks the other one: the host's must win)
//     [--drone=sortie|classic] the host's drone rule (the guest picks the other one: the host's must win)
//     [--length=standard|quick] the host's match length (the guest picks the other one): Quick ends at 3 round wins
//     [--wxchange=mild|stormy] the host turns on weather changes (+ start clear), the guest Fixed: both must run the
//       host's schedule from its shared start (tools/lan-weather-check.mjs)
//     [--track=1] record both screens and report avatar deviation, peak messages/s and the interpolation delay
//       in the first second of each round against its steady value (fails above 30 ms; tools/net-track.mjs)
//     [--guns=<dir>] every round both pages must draw the same model for each player's weapon (the pack model of
//       src/config_service.js realAsset, in the holder's hands and on the other page's soldier); the shooter's
//       screen as it opens fire is saved to <dir>/round<n>-<shooter>-sees-<weapon>.jpg
//     [--underdog] the host wins every round: the guest's own page must shield its player by the steps of
//       RULES.underdog once it is two rounds behind, and both pages must show whose health bar is shielded
// Large maps (map.large) must start the players at least LARGE_SEP m apart instead of SMALL_SEP.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startLagProxy } from './lag-proxy.mjs';
import { stageRelayFiles } from './relay-stage.mjs';
import { track, onCleanup } from './child-reaper.mjs';
import { TRACK_ON, TRACK_DUMP, deviation, fmtDev, roundDelays } from './net-track.mjs';
import { wxSetup, wxCheck } from './lan-weather-check.mjs';
import { duelEndChecks } from './mp-matchend.mjs';
import { realAsset } from '../src/config_service.js';

const args = process.argv.slice(2);
const opt = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const html = path.resolve(opt('html', path.join(root, 'rivals.html')));
const weapon = opt('weapon', 'ar'), mapKey = opt('map', ''), rulesKey = opt('rules', ''), droneKey = opt('drone', '');
const weatherKey = opt('weather', ''); // host's weather choice; the guest picks something else and must end up with the host's
const [RANGE_MIN, RANGE_MAX] = opt('range', '5,9').split(',').map(Number), STRAFE = +opt('strafe', '0');
const PICK = args.includes('--pick'); // src/duel_pick.js: a weapon change between rounds, seen by both pages
const STRAFE_PERIOD = 1.6; // s per side-to-side cycle of the moving victim
const LAG = { lag: +opt('lag', '0'), jitter: +opt('jitter', '0'), stall: +opt('stall', '0'), loss: +opt('loss', '0') };
const TRACK = opt('track', '0') === '1', STRAFE_LEAD = TRACK ? 1500 : 0; // tracked runs let the victim move before fire
let proxy = null;
const SMALL_SEP = 20, LARGE_SEP = 80, ZONE_SEP = 40;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-lan-'));
fs.copyFileSync(path.join(root, 'server.js'), path.join(tmp, 'server.js'));
// The relay opens the page with O_NOFOLLOW, so a symlink to --html= is a 404.
fs.copyFileSync(html, path.join(tmp, 'rivals.html'));
stageRelayFiles(tmp, html, root);
// --port=N: the relay's port (the lag proxy takes N + 1); default a random one in 8200-8699
const port = +opt('port', '0') || 8200 + Math.floor(Math.random() * 500);
let pagePort = port; // the lag proxy's port when the network conditioner is on
const server = track(spawn('node', [path.join(tmp, 'server.js'), String(port)], { stdio: 'ignore' }));
onCleanup(() => { if (proxy) proxy.close(); fs.rmSync(tmp, { recursive: true, force: true }); }); // on any exit, signal or crash (tools/child-reaper.mjs)
const procs = [server];
const fail = [];
const cleanup = (code) => { if (proxy) proxy.close(); for (const p of procs) { try { p.kill(); } catch {} } try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} process.exit(code); };

async function openBrowser(name, shared = null) {
  let dport = 0; // Chrome picks a free debugging port and writes it to DevToolsActivePort (parallel runs never collide)
  const prof = path.join(tmp, 'prof-' + name);
  const requested = +opt('debug-base', process.env.RIVALS_DEBUG_BASE || '0');
  dport = requested ? requested + (name === 'guest' ? 1 : 0) : 0;
  const p = shared ? null : spawn(CHROME, [...(process.env.RIVALS_HEADED === '1' ? ['--disable-backgrounding-occluded-windows'] : ['--headless=new']), '--remote-debugging-port=' + dport, '--user-data-dir=' + prof, '--no-first-run',
    '--window-size=1280,720', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', '--disable-speech-api',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  if (p) procs.push(track(p));
  let targetId;
  if (shared) {
    dport = shared.dport;
    const response = await shared.send('Target.createTarget', { url: 'about:blank', newWindow: true });
    if (!response.result) throw Error('cannot open guest window: ' + JSON.stringify(response.error));
    targetId = response.result.targetId;
  }
  let tgt;
  for (let i = 0; i < 60 && !tgt; i++) {
    try { dport = dport || +fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch {}
    try { if (dport) tgt = (await (await fetch(`http://127.0.0.1:${dport}/json`)).json()).find((t) => t.type === 'page' && (!targetId || t.id === targetId)); } catch {}
    if (!tgt) await sleep(250);
  }
  if (!tgt) throw new Error('Chrome did not start for ' + name);
  const ws = new WebSocket(tgt.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0; const pend = new Map(); const errors = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 500));
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 500));
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(name + ' eval failed: ' + JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result.result.value;
  };
  // Different origins isolate localStorage credentials in the shared-browser case.
  const pageUrl = `http://${shared ? 'localhost' : '127.0.0.1'}:${pagePort}/?nolock&q=low`;
  await send('Runtime.enable'); await send('Page.enable');
  if (name === 'guest' && +opt('pack-delay', '0') > 0) {
    const ms = +opt('pack-delay', '0');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: `{
      let delayed = false;
      const fetchOriginal = window.fetch;
      window.fetch = async (...args) => {
        if (!delayed && String(args[0]).includes('/packs/')) {
          delayed = true;
          await new Promise(r => { window.releaseLatePack = r; setTimeout(r, ${ms}); });
        }
        return fetchOriginal(...args);
      };
    }` });
  }
  if (name === 'guest' && args.includes('--guest-without-weapons')) {
    await send('Network.enable');
    await send('Network.setBlockedURLs', { urls: ['*/packs/pack-weapons-*.bin'] });
  }
  await send('Page.navigate', { url: pageUrl });
  for (let i = 0; i < 240; i++) { if ((await ev('!!(window.__game&&window.__game.ready)')) === true) break; await sleep(500); }
  const reload = async () => {
    await send('Page.navigate', { url: pageUrl });
    await sleep(500);
    for (let i = 0; i < 240; i++) { try { if ((await ev('!!(window.__game&&window.__game.ready)')) === true) break; } catch {} await sleep(500); }
  };
  const shot = async (file) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); fs.writeFileSync(file, Buffer.from(r.result.data, 'base64')); };
  return { name, ev, errors, shot, reload, send, dport };
}

// page-side autopilot: while on, aim at the opponent's chest (compensating recoil) and hold fire
const AIM = (on) => `(() => {
  const g = __game, p = g.player, b = g.bot;
  if (!g.__ap) {
    g.__ap = { on: false };
    setInterval(() => {
      if (!g.__ap.on || g.state !== 'live' || !p.alive || !b.alive) { g.input.btn[0] = false; return; }
      const bx = b.body.x, by = b.body.y + 1.2, bz = b.body.z;
      const ex = p.body.x, ey = p.body.y + p.eyeY(), ez = p.body.z;
      const dx = bx - ex, dy = by - ey, dz = bz - ez;
      p.yaw = Math.atan2(-dx, -dz) - p.kickYaw; p.pitch = Math.atan2(dy, Math.hypot(dx, dz)) - p.kickPitch;
      g.input.btn[2] = true; g.input.btn[0] = true; g.input.btnPressed[0] = true;
      // remote charges: set off whatever is armed (alt fire), since fire alone only throws them
      if (g.arsenal.current === 'sticky' && g.gadgets.stickies.armed(g.roster ? g.myId : 'player').length) g.input.btnPressed[2] = true;
    }, 16);
  }
  g.__ap.on = ${on}; if (!${on}) { g.input.btn[0] = false; g.input.btn[2] = false; }
  return 1;
})()`;
// moving target: slide the victim along the line perpendicular to the shooter, so the shooter's aim and the
// replicated position both have to keep up
const STRAFE_ON = `(() => { const g = __game, p = g.player.body, f = g.bot.body, x0 = p.x, z0 = p.z, t0 = performance.now();
  const dx = x0 - f.x, dz = z0 - f.z, n = Math.hypot(dx, dz) || 1, sx = -dz / n, sz = dx / n;
  clearInterval(g.__strafe);
  g.__strafe = setInterval(() => { const k = Math.sin((performance.now() - t0) / 1000 * 2 * Math.PI / ${STRAFE_PERIOD}) * ${STRAFE};
    if (g.state === 'live' && g.player.alive) { p.x = x0 + sx * k; p.z = z0 + sz * k; } }, 16);
  return 1; })()`;
const STATE = `(() => { const g = __game; return { state: g.state, round: g.round, score: g.score.slice(), hp: Math.round(g.player.hp), alive: g.player.alive,
  foeHp: Math.round(g.bot.hp), foeAlive: g.bot.alive, me: [g.player.body.x, g.player.body.y, g.player.body.z].map((v) => +v.toFixed(2)),
  foe: [g.bot.body.x, g.bot.body.y, g.bot.body.z].map((v) => +v.toFixed(2)), peer: g.net.peer, role: g.net.role, mp: !!g.mp }; })()`;
const waitFor = async (b, expr, ms, what) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await b.ev(expr)) return true; await sleep(100); }
  fail.push(`${b.name}: timed out waiting for ${what}`); return false;
};

try {
  await sleep(600);
  if (LAG.lag || LAG.jitter || LAG.stall || LAG.loss) { proxy = await startLagProxy({ target: port, ...LAG, port: opt('port', '') ? port + 1 : 0 }); pagePort = proxy.port; console.log('network conditioner', JSON.stringify(LAG)); }
  const host = await openBrowser('host');
  const guest = await openBrowser('guest', args.includes('--one-browser') ? host : null);
  if (TRACK) { await host.ev(TRACK_ON); await guest.ev(TRACK_ON); }
  // lobby, driven through the real buttons
  const CLICK = (id) => `document.getElementById('${id}').click(); 1`;
  const JOIN = (code) => `__game.setSetting('mode','lan'); __game.setSetting('primary','${weapon}'); document.getElementById('roomCode').value='${code}'; document.getElementById('joinGo').click(); 1`;
  await host.ev(`__game.setSetting('mode','lan'); __game.setSetting('primary','${weapon}'); 1`);
  await host.ev(CLICK('playBtn'));
  if ((await host.ev('__game.state')) !== 'menu') fail.push('lobby: Deploy in LAN mode without a room started a match');
  await host.ev(CLICK('hostBtn'));
  await waitFor(host, "__game.net.role === 'host' && !!__game.net.room", 5000, 'room code');
  const room = await host.ev('__game.net.room');
  console.log('room', room);
  await host.ev(CLICK('hostBtn')); await sleep(500);
  if ((await host.ev('__game.net.room')) !== room) fail.push('lobby: pressing Host twice changed the room code');
  await guest.ev(JOIN(room));
  await waitFor(host, '__game.net.peer === true', 5000, 'guest to connect');
  await guest.ev(CLICK('playBtn')); await sleep(300);
  if ((await guest.ev('__game.state')) !== 'menu') fail.push('lobby: the guest pressing Deploy started its own match');
  await guest.ev(JOIN(room)); await sleep(500);
  if (!(await guest.ev('__game.net.peer'))) fail.push('lobby: joining the same code twice dropped the guest');
  // the guest reloads the page and joins the same code again; the host must still be able to start a LAN match
  await guest.reload();
  if (TRACK) await guest.ev(TRACK_ON);
  await waitFor(host, '__game.net.peer === false', 5000, 'host to notice the guest left');
  if ((await host.ev('__game.net.room')) !== room) fail.push('lobby: the room closed when the guest left');
  await guest.ev(JOIN(room));
  await waitFor(host, '__game.net.peer === true', 5000, 'guest to rejoin');
  if (!(await host.ev("!!__game.mp && __game.mp.role === 'host'"))) fail.push('lobby: host lost its LAN state after the guest rejoined');
  await waitFor(host, '!!__game._peerVer', 3000, 'version handshake');
  console.log('lobby status host:', await host.ev("document.getElementById('lanStatus').textContent"), '| guest:', await guest.ev("document.getElementById('lanStatus').textContent"));
  if (mapKey) await host.ev(`__game.setSetting('map','${mapKey}'); 1`);
  if (droneKey) {
    await host.ev(`__game.setSetting('drone',${JSON.stringify(droneKey)}); 1`);
    await guest.ev(`__game.setSetting('drone','${droneKey === 'classic' ? 'sortie' : 'classic'}'); 1`);
  }
  if (rulesKey) {
    await host.ev(`__game.setSetting('rules',${JSON.stringify(rulesKey)}); 1`);
    await guest.ev(`__game.setSetting('rules','${rulesKey === 'standard' ? 'realistic' : 'standard'}'); 1`);
  }
  const lengthKey = opt('length', '');
  if (lengthKey) {
    await host.ev(`__game.setSetting('length',${JSON.stringify(lengthKey)}); 1`);
    await guest.ev(`__game.setSetting('length','${lengthKey === 'quick' ? 'standard' : 'quick'}'); 1`);
  }
  if (weatherKey) {
    await host.ev(`__game.setSetting('weather','${weatherKey}'); 1`);
    await guest.ev(`__game.setSetting('weather','${weatherKey === 'clear' ? 'snow' : 'clear'}'); 1`);
  }
  const wxChoice = opt('wxchange', '');
  if (wxChoice) { const W = wxSetup(wxChoice); await host.ev(W.host); await guest.ev(W.guest); }
  const large = await host.ev('!!__game.map.large'), zoned = await host.ev('!!__game.map.duelZone');
  const minSep = !large ? SMALL_SEP : zoned ? ZONE_SEP : LARGE_SEP; // a large map with a compact duel zone starts duels closer on purpose
  const frameDelay = Number(opt('countdown-frame-ms', '0'));
  if (frameDelay > 0) await host.ev(`(() => {
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = cb => __game.state === 'countdown'
      ? setTimeout(() => raf(cb), ${frameDelay}) : raf(cb);
    return true;
  })()`);
  await host.ev(CLICK('playBtn'));
  if (+opt('pack-delay', '0')) {
    await waitFor(guest, "__game._inMatch() && typeof releaseLatePack === 'function'", 15000, 'guest enters before first pack');
    const shots = opt('asset-shots', '');
    if (shots) { fs.mkdirSync(shots, { recursive: true }); await guest.shot(path.join(shots, 'guest-placeholder.jpg')); }
    const mip = await guest.ev(`(() => { const tex = __game.T.floor.map, img = tex.image;
      const rgb = [...img.getContext('2d').getImageData(0,0,1,1).data].slice(0,3);
      let prev = performance.now();
      const frames = [];
      function sample(now) {
        frames.push(now - prev); prev = now;
        if (!__game.assetJob.settled) requestAnimationFrame(sample);
      }
      window.latePackFrames = frames;
      requestAnimationFrame(sample);
      window.releaseLatePack(); return { state:__game.state, width:img.width, rgb }; })()`);
    if (mip.width !== 2 || mip.rgb.every(v => v === 0 || v === 255)) fail.push('missing coloured floor fallback');
    process.stdout.write('late guest before first byte ' + JSON.stringify(mip) + '\n');
    await waitFor(guest, "__game.T.floor.map.userData.uploadedSize?.[0] > 2 || __game.T.floor.map.image.width > 2", 15000, 'real floor replaces the live fallback');
    await waitFor(guest, "__game.assetJob.settled && __game.world.userData.pendingProps?.size === 0", 20000, 'all live prop batches upgraded');
    if (shots) await guest.shot(path.join(shots, 'guest-upgraded.jpg'));
    const frames = await guest.ev('window.latePackFrames');
    const sorted = frames.slice(1).sort((a, b) => a - b);
    process.stdout.write('late guest frame intervals during replacement (ms) ' + JSON.stringify({
      samples: sorted.length, p50: sorted[Math.floor(sorted.length * .5)], p95: sorted[Math.floor(sorted.length * .95)],
      worst: sorted[sorted.length - 1],
    }) + '\n');
  }
  // --underdog: every hit a page's own player takes as [round, damage asked, health lost] (the last hit of a life
  // loses less than its share, so it is left out), and the shield frames of the two health bars as 'you foe'
  const UNDERDOG = args.includes('--underdog'), UD_STEPS = opt('rules', 'standard') === 'realistic' ? [1] : [1, 1, 0.8, 0.65, 0.55]; // Standard only
  const UD_WATCH = `(() => { const p = __game.player, d = p.damage.bind(p); window.__ud = [];
    p.damage = function (a, ...r) { const h = p.hp, out = d(a, ...r); if (p.hp > 0 && p.hp < h) window.__ud.push([__game.round, a, h - p.hp]); return out; }; return 1; })()`;
  const UD_BARS = "['hpybar', 'hpfbar'].map((id) => (document.getElementById(id).classList.contains('shield') ? 1 : 0)).join('')";
  let rounds = 0, lastScore = [0, 0], picked = null;
  const maxRounds = opt('rounds', 'all') === 'all' ? 20 : +opt('rounds');
  while (rounds < maxRounds) {
    if (!(await waitFor(host, "__game.state === 'live'", 15000, 'host live')) || !(await waitFor(guest, "__game.state === 'live'", 15000, 'guest live'))) break;
    if (picked) { // --pick: the weapon chosen between the rounds is in the picker's hands, and the other page shows it
      const other = picked === host ? guest : host; await sleep(600);
      const mine = await picked.ev('__game.arsenal.current'), seen = await other.ev('__game.bot.current');
      console.log(`pick: ${picked.name} holds ${mine}, ${other.name} sees ${seen}`);
      if (mine !== 'shotgun' || seen !== 'shotgun') fail.push(`pick: ${picked.name} chose the shotgun between rounds, holds ${mine}, ${other.name} sees ${seen}`);
      picked = null;
    }
    if (rounds === 0) {
      const [hostMap, guestMap] = await Promise.all([host.ev('__game.mapKey'), guest.ev('__game.mapKey')]);
      console.log('live map', hostMap, large ? '(large)' : '(small)', 'guest', guestMap);
      if (hostMap !== guestMap || (mapKey && hostMap !== mapKey)) fail.push('live map selection differs between host and guest');
      const [hostRules, guestRules] = await Promise.all([host.ev('__game.matchRules?.id'), guest.ev('__game.matchRules?.id')]);
      console.log('rules', hostRules, 'guest', guestRules);
      if (droneKey) {
        const ids = [await host.ev('__game.droneId'), await guest.ev('__game.droneId')];
        console.log('drone rule host / guest: ' + ids.join(' / '));
        if (ids[0] !== droneKey || ids[1] !== droneKey) fail.push('drone rule differs from the host\'s choice: ' + ids.join(' / '));
      }
      if (hostRules !== guestRules || hostRules !== (rulesKey || 'standard')) fail.push('rule preset differs between host and guest');
      if (wxChoice) await wxCheck(host, guest, fail, (t) => console.log(t));
    }
    await sleep(400);
    if (rounds === 0 && args.includes('--fx-marks')) {
      await guest.ev("__game.setSetting('quality','tablet'); 1");
      await host.ev("__game.setSetting('quality','high'); 1");
      await waitFor(host, '__game.arsenal.readyIn <= 0', 3000, 'rifle ready');
      const fired = await host.ev(`(() => {
        const g=__game, p=g.player, prev=p.pitch;
        p.pitch=-1.35;
        const fired=g.arsenal.tryFire(p);
        p.pitch=prev;
        return fired;
      })()`);
      if (!fired) fail.push('host could not fire the floor shot');
      else {
        await waitFor(guest, '__game.fx.holes.live > 0', 3000, 'replicated floor mark');
        const read = `Object.entries(__game.fx.holes.sets).filter(([,s])=>s.used)
          .map(([material,s])=>({material, matrix:Array.from(s.mesh.instanceMatrix.array.slice(0,16))}))[0]`;
        const [a,b]=await Promise.all([host.ev(read),guest.ev(read)]);
        if (!a || !b || a.material!==b.material) fail.push('clients disagree on floor material');
        else {
          const d=a.matrix.map((v,i)=>v-b.matrix[i]);
          const centre=Math.hypot(...d.slice(12,15)), shape=Math.max(...d.slice(0,12).map(Math.abs));
          process.stdout.write(`floor mark on high/tablet ${a.material}, centre difference ${(centre*1000).toFixed(2)} mm, basis difference ${shape.toFixed(5)} m\n`);
          if (centre>.02 || shape>.002) fail.push('replicated floor mark position or shape disagrees');
        }
      }
    }
    if (args.includes('--guest-without-weapons') && rounds === 0) {
      const id = JSON.stringify(weapon);
      const remote = await guest.ev(`(() => { const s = __game.bot.model, id = ${id}, w = s.guns[id];
        return s.state.gun === id && w.group.visible && !w.serviceId && !__game.__packSession.reader('weapons')
          && ['ar', 'sniper', 'shotgun'].some(base => s.guns[base] === w); })()`);
      const hostLod = await host.ev(`__game.bot.model.guns[${id}]?.serviceId === ${id}`);
      if (!remote || !hostLod) fail.push('service model replication / missing-pack fallback');
      process.stdout.write('remote soldier, packed host ' + hostLod + ', fallback guest ' + remote + '\n');
    }
    const hs = await host.ev(STATE), gs = await guest.ev(STATE);
    const d = Math.hypot(hs.foe[0] - gs.me[0], hs.foe[2] - gs.me[2]) + Math.hypot(gs.foe[0] - hs.me[0], gs.foe[2] - hs.me[2]);
    if (d > 1.5) fail.push(`round ${hs.round}: positions disagree by ${d.toFixed(2)} m`);
    const sep = Math.hypot(hs.me[0] - gs.me[0], hs.me[2] - gs.me[2]);
    if (sep < minSep) fail.push(`round ${hs.round}: players started only ${sep.toFixed(1)} m apart`);
    if (mapKey && (await guest.ev('__game.mapKey')) !== mapKey) fail.push(`round ${hs.round}: guest is not on ${mapKey}`);
    if (hs.round !== gs.round) fail.push(`round numbers differ ${hs.round} vs ${gs.round}`);
    if (weatherKey) {
      const W = '[__game.weather.key, __game.weather.seed, +__game.scene.fog.density.toFixed(5)]';
      const hw = await host.ev(W), gw = await guest.ev(W);
      if (rounds === 0) console.log('weather host', JSON.stringify(hw), 'guest', JSON.stringify(gw));
      if (JSON.stringify(hw) !== JSON.stringify(gw)) fail.push(`round ${hs.round}: weather differs host ${hw} guest ${gw}`);
      if (weatherKey !== 'random' && hw[0] !== weatherKey) fail.push(`round ${hs.round}: host weather ${hw[0]}, expected ${weatherKey}`);
    }
    if (opt('destruct', '0') === '1') {
      for (const b of [host, guest]) {
        if (!await b.ev('__game.destruct.epoch === __game.round && !__game.destruct.snapshot().length && !__game.destruct.fx.rubble.count')) {
          fail.push(b.name + ': round ' + hs.round + ' retained destruction');
        }
      }
      const crate = await host.ev(`(() => { const d = __game.destruct, i = d.defs.findIndex(o => o.kind === 'crate');
        if (i >= 0) d.damage(i, 999, null, null); return i; })()`);
      if (crate < 0) fail.push('destruct check needs a map with a breakable crate');
      else await waitFor(guest, `__game.destruct.state.level[${crate}] === 1`, 5000, 'guest sees crate broken this round');
    }
    const shooter = UNDERDOG || rounds % 2 === 0 ? host : guest, victim = shooter === host ? guest : host;
    if (UNDERDOG) {
      if (rounds === 0) for (const b of [host, guest]) await b.ev(UD_WATCH);
      const want = UD_STEPS[Math.min(UD_STEPS.length - 1, rounds)] < 1, bars = [await host.ev(UD_BARS), await guest.ev(UD_BARS)];
      console.log(`underdog round ${rounds + 1}: host bars you/foe ${bars[0]}, guest bars you/foe ${bars[1]}`);
      if (bars[0] !== (want ? '01' : '00') || bars[1] !== (want ? '10' : '00')) fail.push(`underdog round ${rounds + 1}: shield frames host ${bars[0]} guest ${bars[1]}, want ${want ? '01 / 10' : 'none'}`);
    }
    // put the shooter 8 m from the victim with a clear line, then open fire
    const v = await victim.ev(STATE);
    await shooter.ev(`(() => { const p = __game.player.body; const n = __game.nav.randomNear(${v.me[0]}, ${v.me[1]}, ${v.me[2]}, ${RANGE_MIN}, ${RANGE_MAX}, 60);
      let best = n; for (let i = 0; i < 80; i++) { const c = __game.nav.randomNear(${v.me[0]}, ${v.me[1]}, ${v.me[2]}, ${RANGE_MIN}, ${RANGE_MAX}, 4);
        if (c && __game.physics.los(c.x, c.h + 1.6, c.z, ${v.me[0]}, ${v.me[1]} + 1.2, ${v.me[2]})) { best = c; break; } }
      p.x = best.x; p.y = best.h + 0.02; p.z = best.z; p.vx = p.vy = p.vz = 0; return [best.x, best.h, best.z]; })()`);
    await sleep(300);
    if (STRAFE > 0) { await victim.ev(STRAFE_ON); await sleep(STRAFE_LEAD); }
    const gunsDir = opt('guns', '');
    if (gunsDir) {
      const want = realAsset(weapon) || null, MINE = '(__game.arsenal.models[__game.arsenal.current].serviceId || null)';
      const SEEN = '(() => { const s = __game.bot.model; return [s.state.gun, s.guns[s.state.gun].serviceId || null, s.guns[s.state.gun].group.visible]; })()';
      if (want) for (const b of [host, guest]) await waitFor(b, `${MINE} === ${JSON.stringify(want)} && ${SEEN}[1] === ${JSON.stringify(want)}`, 25000, `${b.name}: pack models of ${weapon}`);
      const rows = [];
      for (const [holder, other] of [[host, guest], [guest, host]]) {
        const mine = [await holder.ev('__game.arsenal.current'), await holder.ev(MINE)], seen = await other.ev(SEEN);
        rows.push(`${holder.name} holds ${mine.join('/')}, ${other.name} sees ${seen.slice(0, 2).join('/')}`);
        if (mine[0] !== seen[0] || mine[1] !== seen[1] || mine[1] !== want || !seen[2]) fail.push(`guns round ${rounds + 1}: ${rows[rows.length - 1]} (want model ${want})`);
      }
      console.log(`guns round ${rounds + 1}: ${rows.join('; ')}`);
    }
    await shooter.ev(AIM(true));
    if (gunsDir) { fs.mkdirSync(gunsDir, { recursive: true }); await sleep(140); await shooter.shot(path.join(gunsDir, `round${rounds + 1}-${shooter.name}-sees-${weapon}.jpg`)); }
    const ended = await waitFor(host, "__game.state !== 'live'", 20000, `round ${hs.round} to end after ${shooter.name} opened fire`);
    await shooter.ev(AIM(false));
    if (STRAFE > 0) await victim.ev('clearInterval(__game.__strafe); 1');
    if (rounds === 0) { await host.shot(path.join(os.tmpdir(), 'rivals-lan-host.jpg')); await guest.shot(path.join(os.tmpdir(), 'rivals-lan-guest.jpg')); }
    if (!ended) { console.log('stuck:', JSON.stringify(await host.ev(STATE)), JSON.stringify(await guest.ev(STATE))); break; }
    await sleep(700);
    const h2 = await host.ev(STATE), g2 = await guest.ev(STATE);
    rounds++;
    const expectHost = shooter === host;
    const gotHost = h2.score[0] > lastScore[0];
    if (gotHost !== expectHost) fail.push(`round ${hs.round}: expected ${expectHost ? 'host' : 'guest'} to win, score ${h2.score}`);
    if (h2.score[0] !== g2.score[1] || h2.score[1] !== g2.score[0]) fail.push(`round ${hs.round}: scores disagree host ${h2.score} guest ${g2.score}`);
    console.log(`round ${hs.round}: shooter=${shooter.name} host ${h2.score.join('-')} guest ${g2.score.join('-')} states ${h2.state}/${g2.state}`);
    lastScore = h2.score;
    if (PICK && rounds <= 2) { // the fallen player changes weapon on the card between rounds (src/duel_pick.js): guest first, then host
      const r = await victim.ev(`(() => { if (document.getElementById('tmRespawn').classList.contains('hidden')) return 'no card';
        document.getElementById('tmChangeWeapon').click(); const t = document.querySelector('#tmRespawn .lp-tile[data-id="shotgun"]'); if (!t) return 'no tile'; t.click(); return 'ok'; })()`);
      if (r === 'ok') picked = victim; else fail.push(`pick: ${victim.name} after round ${hs.round}: ${r}`);
    }
    if (rounds === 1 && lengthKey) {
      const wh = await host.ev('__game.winsNeeded'), wg = await guest.ev('__game.winsNeeded'), want = lengthKey === 'quick' ? 3 : 5;
      console.log(`rounds to win: host ${wh} guest ${wg}`);
      if (wh !== want || wg !== want) fail.push(`length ${lengthKey}: rounds to win host ${wh} guest ${wg}, want ${want}`);
    }
    if (Math.max(...h2.score) >= ((await host.ev('__game.winsNeeded')) || 5)) break;
  }
  if (UNDERDOG) {
    const taken = await guest.ev('window.__ud'), hostTaken = await host.ev('window.__ud');
    for (let r = 1; r <= rounds; r++) {
      const rows = taken.filter((x) => x[0] === r), want = UD_STEPS[Math.min(UD_STEPS.length - 1, r - 1)];
      const worst = rows.reduce((m, x) => Math.max(m, Math.abs(x[2] / x[1] - want)), 0);
      console.log(`underdog round ${r}: guest took ${rows.length} hits at x${rows.length ? (rows[0][2] / rows[0][1]).toFixed(2) : '?'} (want x${want})`);
      if (!rows.length || worst > 0.011) fail.push(`underdog round ${r}: the guest's damage share is off by ${worst.toFixed(3)} (want ${want}, ${rows.length} hits)`);
    }
    if (hostTaken.length) fail.push('underdog: the host was hit');
  }
  if (opt('rounds', 'all') === 'all') {
    await waitFor(host, "__game.state === 'matchEnd'", 10000, 'host matchEnd');
    await waitFor(guest, "__game.state === 'matchEnd'", 10000, 'guest matchEnd');
    console.log('end titles:', await host.ev("document.getElementById('endTitle').textContent"), '/', await guest.ev("document.getElementById('endTitle').textContent"));
    await duelEndChecks(host, guest, fail);
  }
  if (TRACK) {
    const hd = await host.ev(TRACK_DUMP), gd = await guest.ev(TRACK_DUMP);
    if (process.env.TRACK_FILE) fs.writeFileSync(process.env.TRACK_FILE, JSON.stringify({ host: hd, guest: gd }));
    console.log('peak msgs/s host', hd.peak, '(' + hd.peakAt + ') guest', gd.peak, '(' + gd.peakAt + ') | peer rtt host', hd.rtt, 'guest', gd.rtt, 'ms | interp delay host', hd.delay, 'guest', gd.delay, 'ms');
    console.log('sent by type host', JSON.stringify(hd.types));
    console.log('guest avatar on host screen:', fmtDev(deviation(hd.s, gd.s)));
    console.log('host avatar on guest screen:', fmtDev(deviation(gd.s, hd.s)));
    for (const [who, d] of [['host', hd], ['guest', gd]]) {
      const rd = roundDelays(d.s), worst = Math.max(...rd.rounds.map((r) => r.over));
      console.log(`${who}: interpolation delay steady ${rd.steady} ms; first second of each round max ${rd.rounds.map((r) => r.max).join('/')} ms`);
      if (worst > 30) fail.push(`${who}: delay at a round start ${Math.round(worst)} ms above its steady value`);
    }
  }
  for (const b of [host, guest]) { console.log(b.name, 'console errors:', b.errors.length); for (const e of b.errors.slice(0, 8)) console.log('   ' + e); if (b.errors.length) fail.push(b.name + ' had console errors'); }
} catch (e) { fail.push(String(e && e.message || e)); }
console.log(fail.length ? 'LAN TEST FAILED:\n  ' + fail.join('\n  ') : 'LAN TEST PASSED');
cleanup(fail.length ? 1 : 0);
