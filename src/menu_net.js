// A duel host's menu choices for the guest's start screen: after the build hello and whenever the host changes
// the map, the weather, the rules or the length, the host sends { t: 'opts', map, wx, rp, wn?, drone? } (net_validate.js,
// host only). The guest shows them read-only; the match itself still takes the values from 'start'.
import { resolveMap } from './maps.js';
import { PRESETS } from './weather_presets.js';
import { RULE_CHOICES } from './menu_rules.js';
import { RULES } from './config.js';
import { wireDrone } from './drone_rules.js';
import { wireWins } from './match_length.js';

// the clean subset of a received 'opts' (unknown map / weather / rules ids are left out)
export function cleanOpts(d) {
  const out = {};
  const map = d && typeof d.map === 'string' ? resolveMap(d.map) : null;
  if (map) out.map = map;
  if (d && (d.wx === 'random' || Object.hasOwn(PRESETS, d.wx ?? ''))) out.wx = d.wx;
  if (d && RULE_CHOICES.includes(d.rp)) out.rp = d.rp;
  if (d && d.wn === RULES.quickWins) out.wn = d.wn; // Quick match (src/match_length.js); absent: Standard
  return { ...out, ...wireDrone(d) }; // the classic drone (src/drone_rules.js); absent: the default
}

export function receiveOpts(g, d) {
  if (g.mode !== 'duel' || !g.net.room || g.net.host || g._inMatch()) return;
  g.hostOpts = cleanOpts(d);
  if (g.hostOpts.map) (g.selectMenuMap ? g.selectMenuMap(g.hostOpts.map) : g.prefetchMap?.(g.hostOpts.map));
  g.hud.syncSettings();
}

// host side: send when something changed (or force, for a guest that just arrived)
export function sendOpts(g, rules, force) {
  const n = g.net;
  if (g.mode !== 'duel' || g.settings.mode !== 'lan' || !n.room || !n.host || !n.peer || g._inMatch()) return;
  const msg = { map: g.settings.map, wx: g.settings.weather || 'clear', rp: rules, ...wireWins(g.settings.length), ...wireDrone(g.settings) };
  const key = msg.map + '|' + msg.wx + '|' + msg.rp + '|' + (msg.wn || '') + '|' + (msg.drone || '');
  if (!force && g._optsSent === key) return;
  g._optsSent = key;
  n.send({ t: 'opts', ...msg }, n.other);
}
