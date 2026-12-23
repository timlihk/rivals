// Key rebinding as a routing table in front of src/input.js. A physical token (KeyboardEvent.code or
// 'Mouse0'..'Mouse4') is turned into the list of DEFAULT tokens the game already understands, and src/input.js
// then handles those exactly as before. With the shipped bindings every route is the identity, so the input
// layer behaves as it did before rebinding existed (test/keybind_defaults.test.mjs proves it).
//
// Per context ('foot' while on foot, 'drone' while piloting the spy drone):
//   - a token bound to an action routes to that action's default token (several actions of different
//     contexts may share a key, e.g. deploy and reload: it routes to both);
//   - the default token of an action that was moved elsewhere routes to nothing, unless another action
//     claimed it;
//   - every other token routes to itself (arrow keys, Right Shift, ] / [ and Q-recall keep working until an
//     action claims that key).
// While piloting, an on-foot action is routed only when its default token means nothing to the drone, so a
// rebound jump key cannot climb and a rebound lean key cannot recall (DRONE_READS below).
import { KEYBIND_ACTIONS, DEFAULT_BINDINGS, DRONE_READS } from './config_keybind.js';

const ROUTE_CONTEXTS = Object.freeze({ foot: ['foot', 'dead'], drone: ['drone', 'dead'] });

const bound = (b, a) => b[a.id] || a.def;
const activeIn = (a, ctx) => a.contexts.some((c) => ROUTE_CONTEXTS[ctx].includes(c));

function push(map, token, out) {
  const list = map.get(token);
  if (!list) map.set(token, [out]);
  else if (!list.includes(out)) list.push(out);
}

function contextRoutes(b, ctx) {
  const reads = ctx === 'drone' ? DRONE_READS : null;
  const active = KEYBIND_ACTIONS.filter((a) => activeIn(a, ctx));
  const passive = reads ? KEYBIND_ACTIONS.filter((a) => !activeIn(a, ctx) && !reads.includes(a.def)) : [];
  const map = new Map();
  for (const a of active) push(map, bound(b, a), a.def);
  for (const a of passive) if (!map.has(bound(b, a))) push(map, bound(b, a), a.def);
  for (const a of [...active, ...passive]) {
    if (bound(b, a) !== a.def && !map.has(a.def)) map.set(a.def, []);
  }
  return map;
}

/** Routing tables for a validated binding map (src/keybind_table.js). */
export function buildRoutes(bindings) {
  const b = bindings && typeof bindings === 'object' ? bindings : DEFAULT_BINDINGS;
  return Object.freeze({ foot: contextRoutes(b, 'foot'), drone: contextRoutes(b, 'drone') });
}

/** The default tokens a physical token stands for right now (a new array: callers may keep it). */
export function routeToken(routes, token, flying) {
  const list = (flying ? routes.drone : routes.foot).get(token);
  return list ? list.slice() : [token];
}
