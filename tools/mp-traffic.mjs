// Optional CDP instrumentation for mp-test. Keep only one second of counts and aggregate peaks.
// Browser timestamps are monotonic. None of the room codes, player names or payloads are saved.
import { SHOOT } from './mp-destruct.mjs';

const SPECIAL_FIELDS = ['sg', 'sd', 'ss', 'sb', 'se'];
const EFFECTS = new Set(['fire', 'proj', 'nade', 'stk']);
const increment = (counts, key) => { counts[key] = (counts[key] || 0) + 1; };
const peak = (r, k, n) => { r[k] = Math.max(r[k] || 0, n); };

function shape(value, depth, result) {
  result.values++;
  result.depth = Math.max(result.depth, depth);
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) shape(child, depth + 1, result);
  }
}

function direction() {
  const result = { frames: 0, types: {}, specials: {}, peaks: {} }, window = [];
  return { result, message(raw, now) {
    const m = JSON.parse(raw), list = m.d?.t === 'b' ? m.d.m : [m.d || m];
    const bytes = Buffer.byteLength(raw), weight = Math.max(list.length, Math.ceil(bytes / 2048));
    const shooters = [];
    for (const action of list) {
      increment(result.types, action.t);
      if (EFFECTS.has(action.t)) shooters.push(action.s);
      for (const state of action.t === 'S' ? action.a : [action]) {
        for (const field of SPECIAL_FIELDS) if (state[field]) increment(result.specials, field);
      }
    }
    const structure = { depth: 0, values: 0 };
    shape(m, 0, structure);
    result.frames++;
    window.push({ now, bytes, items: list.length, weight, shooters });
    while (window[0].now <= now - 1) window.shift();
    let bytesSec = 0, itemsSec = 0, costSec = 0;
    const byShooter = {};
    for (const w of window) {
      bytesSec += w.bytes; itemsSec += w.items; costSec += w.weight;
      for (const id of w.shooters) increment(byShooter, id);
    }
    for (const [k, n] of Object.entries({ ...structure, bytes, batch: list.length, framesSec: window.length,
      bytesSec, itemsSec, costSec, effectsPerShooterSec: Math.max(0, ...Object.values(byShooter)) })) peak(result.peaks, k, n);
  } };
}

export function trafficMeter() {
  const up = direction(), down = direction(), http = {}, violations = [];
  return {
    result: { up: up.result, down: down.result, http, violations },
    observe({ method, params }) {
      if (method === 'Network.webSocketFrameSent' || method === 'Network.webSocketFrameReceived') {
        if (params.response.opcode === 1) (method.endsWith('Sent') ? up : down).message(params.response.payloadData, params.timestamp);
      } else if (method === 'Network.responseReceived') {
        const url = new URL(params.response.url);
        if (url.protocol === 'http:' || url.protocol === 'https:') {
          increment(http, (url.pathname.startsWith('/packs/') ? 'pack' : url.pathname) + ' ' + params.response.status);
        }
      } else if (method === 'Runtime.consoleAPICalled' && params.args[0]?.value === 'RIVALS-CSP') {
        violations.push(params.args.slice(1).map(a => a.value));
      }
    },
    async enable(send) {
      await send('Network.enable');
      await send('Page.addScriptToEvaluateOnNewDocument', { source:
        "addEventListener('securitypolicyviolation', e => console.info('RIVALS-CSP', e.effectiveDirective, e.blockedURI))" });
    },
  };
}

// Exercise real producers once in the measured full match before the normal autopilot takes over.
export async function trafficScene(host, check, sleep, waitFor) {
  for (const kind of ['glass', 'crate']) check(await host.ev(SHOOT(kind)) >= 0, 'traffic: destroyed ' + kind);
  await host.ev("__game.arsenal.setLoadout('drone'); __game.arsenal.select('drone'); true");
  await sleep(900);
  await host.ev('__game.input.btnPressed[0] = true; true');
  check(await waitFor(host, "__game.specials.slot(__game.player).drone.phase === 'flying'", 3000), 'traffic: drone airborne');
  await host.ev('__game.input.btn[0] = true; true'); // a burst from the drone gun
  await sleep(600);
  await host.ev("__game.input.btn[0] = false; __game.input.pressed.add('KeyE'); true"); // then the dive
  await sleep(700);
  await host.ev("__game.arsenal.setLoadout('ar'); __game.arsenal.select('ar'); true");
}
