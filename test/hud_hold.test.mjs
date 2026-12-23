// Hold HUD: snapshot → badge/bar model, capture-bar placement against the medal banner,
// edge-indicator maths, and the local capture / defend / time board.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COACH_CONFIG } from '../src/hud_coach_steps.js';
import { bannerObstacles, medalBannerRect } from '../src/hud_medals.js';
import { rectsOverlap, touchLayout } from '../src/touch_layout.js';
import { order } from '../src/touch_profile.js';
import { DOM } from '../src/dom_config.js';
import { summaryBlocks, teamSummary } from '../src/hud_summary.js';
import { tableColumns } from '../src/hud_scoreboard.js';
import {
  barText, holdHudModel, captureBarRect, holdChrome, edgeIndicator, diffHoldEvents, copyHoldSnap,
  createHoldBoard, noteHoldBoard, holdBoardRow,
} from '../src/hud_hold.js';

const SIZES = [{ w: 1180, h: 820 }, { w: 844, h: 390 }];
const POINTS = [[0, 0, 0], [12, 0, 0], [-12, 0, 0]];

function profile(preset) {
  return { extra: 'phone', preset, layout: {}, mirror: false };
}

function snap(over = {}) {
  return {
    owner: [-1, -1, -1],
    cap: [0, 0, 0],
    score: [0, 0],
    phase: 0,
    points: POINTS,
    rules: { limit: 150 },
    ...over,
  };
}

function overlaps(rect, blocks) {
  for (let i = 0; i < blocks.length; i++) if (rectsOverlap(rect, blocks[i])) return blocks[i];
  return null;
}

function grow(r, p) {
  return { x: r.x - p, y: r.y - p, w: r.w + p * 2, h: r.h + p * 2 };
}

function stickZone(view, profile, layout) {
  const s = layout.stick;
  if (profile.mirror) return { x: view.w - s.w, y: 0, w: s.w, h: view.h };
  return { x: 0, y: 0, w: s.w, h: view.h };
}

// Named boxes the bar must stay 2px clear of. The message carries both rectangles.
function touchZones(view, opts, layout) {
  const pad = COACH_CONFIG.crosshairPad;
  const zones = [
    ['crosshair', { x: view.w / 2 - pad, y: view.h / 2 - pad, w: pad * 2, h: pad * 2 }],
    ['stick', stickZone(view, opts.profile, layout)],
    ['health', layout.hud.health],
    ['minimap', layout.hud.minimap],
    ['ammo', layout.hud.ammo],
  ];
  for (const id of Object.keys(layout.rects)) zones.push([id, layout.rects[id]]);
  const chrome = holdChrome(view);
  for (let i = 0; i < chrome.length; i++) zones.push(['chrome' + i, chrome[i]]);
  return zones;
}

test('the badge model maps owner, capture fill and the in-point line', () => {
  const counts = [[2, 1], [0, 0], [1, 1]];
  const me = { team: 0, x: 0, z: 0 };
  const model = holdHudModel(snap({ cap: [0.4, -0.5, 0] }), me, counts);
  assert.equal(model.points[0].owner, -1);
  assert.equal(model.points[0].fill, 0.4);
  assert.equal(model.points[0].side, 0);
  assert.equal(model.points[0].contested, true);
  assert.equal(model.points[1].side, 1);
  assert.equal(model.points[1].contested, false);
  assert.equal(model.bar.on, true);
  assert.equal(model.bar.text, 'CAPTURING A');
  assert.equal(model.bar.friends, 2);
  assert.equal(model.bar.enemies, 1);
  assert.equal(barText('A', 0, 0, 1, 1, 1), 'CONTESTED');
  assert.equal(barText('A', 0, 0, 1, 0, 1), 'DEFENDING A');
  assert.equal(barText('A', 0, 0, 1, 2, 1), 'LOSING A');
  const away = holdHudModel(snap(), { team: 0, x: 40, z: 40 }, [[0, 0], [0, 0], [0, 0]]);
  assert.equal(away.bar.on, false);
});

test('the capture bar clears the stick, the medal, the chrome and every touch control', () => {
  for (const view of SIZES) {
    for (const preset of order) {
      for (const mirror of [false, true]) {
        const opts = { touch: true, preset, team: true, profile: { ...profile(preset), mirror } };
        const medal = medalBannerRect(view, opts);
        const bar = captureBarRect(view, { ...opts, medal });
        const tag = view.w + 'x' + view.h + ' ' + preset + (mirror ? ' mirror' : '');
        assert.ok(bar, tag + ' has no place for the capture bar');
        assert.ok(bar.w >= 160, tag + ' bar is too narrow ' + JSON.stringify(bar));
        assert.ok(bar.x >= 2 && bar.y >= 2 && bar.x + bar.w <= view.w - 2 && bar.y + bar.h <= view.h - 2, tag + ' off screen ' + JSON.stringify(bar));
        const layout = touchLayout(view, {
          team: true, profile: opts.profile, actions: { zoomIn: true, zoomOut: true, breath: true },
        });
        const zones = touchZones(view, opts, layout);
        zones.push(['medal', medal]);
        for (let i = 0; i < zones.length; i++) {
          const hit = rectsOverlap(bar, grow(zones[i][1], 2));
          assert.equal(hit, false, tag + ' overlaps ' + zones[i][0] + ' bar ' + JSON.stringify(bar) + ' zone ' + JSON.stringify(zones[i][1]));
        }
        const coach = overlaps(bar, bannerObstacles(view, opts).map((r) => grow(r, 2)));
        assert.equal(coach, null, tag + ' overlaps a coach card ' + JSON.stringify(coach) + ' bar ' + JSON.stringify(bar));
      }
    }
  }
});

test('a keyboard capture bar still sits clear of the crosshair and the medal', () => {
  for (const view of SIZES) {
    const opts = { touch: false, team: true };
    const medal = medalBannerRect(view, opts);
    const bar = captureBarRect(view, { ...opts, medal });
    const tag = view.w + 'x' + view.h + ' keys';
    assert.ok(bar && bar.w >= 160, tag + ' ' + JSON.stringify(bar));
    assert.equal(rectsOverlap(bar, grow(medal, 2)), false, tag + ' medal');
    const pad = COACH_CONFIG.crosshairPad;
    const cross = { x: view.w / 2 - pad, y: view.h / 2 - pad, w: pad * 2, h: pad * 2 };
    assert.equal(rectsOverlap(bar, grow(cross, 2)), false, tag + ' crosshair ' + JSON.stringify(bar));
    for (const r of holdChrome(view)) {
      assert.equal(rectsOverlap(bar, grow(r, 2)), false, tag + ' chrome ' + JSON.stringify(r));
    }
  }
});

test('edge indicators sit on screen for a point ahead and on the rim when it is not', () => {
  const view = { w: 1180, h: 820 };
  const cam = { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 75 };
  const ahead = edgeIndicator(cam, { x: 0, y: 2, z: -20 }, view);
  assert.equal(ahead.onScreen, true);
  const right = edgeIndicator(cam, { x: 80, y: 2, z: -5 }, view);
  assert.equal(right.onScreen, false);
  assert.ok(right.x > view.w * 0.75, 'a point on the right goes to the right edge');
  assert.ok(right.dist > 70);
  const behind = edgeIndicator(cam, { x: 0, y: 2, z: 30 }, view);
  assert.equal(behind.onScreen, false);
  assert.ok(behind.y > view.h * 0.75, 'a point behind the camera goes to the bottom edge');
  const above = edgeIndicator(cam, { x: 0, y: 40, z: -8 }, view);
  assert.equal(above.onScreen, false);
  assert.ok(above.y < view.h * 0.25, 'a point above the camera goes to the top edge');
  const phone = { w: 844, h: 390 };
  const up = edgeIndicator(cam, { x: 0, y: 40, z: -8 }, phone);
  assert.equal(up.onScreen, false);
  assert.ok(up.y < phone.h / 2 - COACH_CONFIG.crosshairPad, 'a point above stays clear of the crosshair on a short screen');
  assert.ok(up.y > 40, 'a point above stays under the score bar');
});

test('snapshot diffs name captures, contests, a full hold, the 75% lead, match point and sudden death', () => {
  const prev = copyHoldSnap(snap(), [0, 0, 0]);
  const taken = copyHoldSnap(snap({ owner: [-1, 0, -1] }), [0, 0, 0]);
  assert.deepEqual(diffHoldEvents(prev, taken), ['BLUE CAPTURED B']);
  const fight = copyHoldSnap(snap(), [1, 0, 0]);
  assert.deepEqual(diffHoldEvents(prev, fight), ['A CONTESTED']);
  const all = copyHoldSnap(snap({ owner: [1, 1, 1] }), [0, 0, 0]);
  assert.ok(diffHoldEvents(prev, all).includes('RED HOLDS ALL POINTS'));
  const line = 150 * DOM.closeAt;
  const lead = copyHoldSnap(snap({ score: [0, Math.ceil(line)] }), [0, 0, 0]);
  assert.ok(diffHoldEvents(prev, lead).includes('75% - RED LEADS'));
  const mp = copyHoldSnap(snap({ score: [150 - DOM.matchPoint, 0] }), [0, 0, 0]);
  assert.ok(diffHoldEvents(prev, mp).includes('MATCH POINT'));
  const sudden = copyHoldSnap(snap({ phase: 1 }), [0, 0, 0]);
  assert.deepEqual(diffHoldEvents(prev, sudden), ['SUDDEN DEATH']);
  assert.deepEqual(diffHoldEvents(taken, taken), []);
});

test('the local board counts a capture, one defend per contest, and time on a held point', () => {
  const board = createHoldBoard();
  const state = snap();
  const blue = { id: 1, team: 0, ent: { alive: true, body: { x: 0, z: 0 } } };
  const red = { id: 2, team: 1, ent: { alive: true, body: { x: 1, z: 0 } } };
  noteHoldBoard(board, [blue], state, 1, DOM.radius);
  state.owner = [0, -1, -1];
  noteHoldBoard(board, [blue], state, 1, DOM.radius);
  assert.equal(holdBoardRow(board, 1).cap, 1);
  state.cap = [1, 0, 0];
  noteHoldBoard(board, [blue], state, 2.4, DOM.radius);
  assert.ok(Math.abs(holdBoardRow(board, 1).time - 2.4) < 1e-9);
  noteHoldBoard(board, [blue, red], state, 0.2, DOM.radius);
  assert.equal(holdBoardRow(board, 1).def, 1);
  noteHoldBoard(board, [blue, red], state, 0.2, DOM.radius);
  assert.equal(holdBoardRow(board, 1).def, 1, 'a contest that stays contested is one defend');
});

test('the Hold end summary carries the points score and per-player captures', () => {
  const model = teamSummary({ mode: 'hold', myId: 1 }, {
    score: [12, 4],
    rows: [
      { id: 1, name: 'YOU', team: 0, k: 3, d: 1, cap: 2, def: 1, time: 65 },
      { id: 2, name: 'RED', team: 1, k: 1, d: 2, cap: 0, def: 0, time: 0 },
    ],
  });
  assert.equal(model.hold, true);
  assert.deepEqual(model.points, [12, 4]);
  assert.equal(model.you.captures, 2);
  assert.equal(model.you.defends, 1);
  assert.equal(model.you.timeText, '1:05');
  assert.equal(model.players[1].name, 'RED');
  assert.equal(model.players[1].timeText, '0:00');
  assert.equal(model.teams.length, 2, 'the table data stays even though the strip does not draw it');
  assert.equal(model.showMvp, false);
  assert.deepEqual(summaryBlocks(model), ['points', 'stats', 'medals']);
  const tdm = teamSummary({ mode: 'tdm', myId: 1 }, { score: [3, 1], rows: [{ id: 1, name: 'YOU', team: 0, k: 3, d: 1 }] });
  assert.equal(tdm.hold, undefined);
  assert.equal(tdm.showMvp, false);
  assert.deepEqual(summaryBlocks(tdm), ['stats', 'medals']);
  assert.ok(summaryBlocks({ you: {}, medals: [], mvp: { name: 'ACE' } }).includes('mvp'), 'a duel summary still names the MVP');
});

test('Hold scoreboard columns are K D DMG CAP DEF TIME, and a kill match keeps HS and ACC', () => {
  const hold = tableColumns([
    { k: 3, d: 1, dmg: 40, cap: 2, def: 1, time: 65, heads: 1, acc: 0.5 },
  ]);
  assert.deepEqual(hold.cols.map((c) => c[0]), ['k', 'd', 'dmg', 'cap', 'def', 'time']);
  assert.equal(hold.hold, true);
  const forced = tableColumns([{ k: 1, d: 0 }], { hold: true });
  assert.deepEqual(forced.cols.map((c) => c[1]), ['K', 'D', 'DMG', 'CAP', 'DEF', 'TIME']);
  const live = tableColumns([{ k: 2, d: 1 }]);
  assert.deepEqual(live.cols.map((c) => c[0]), ['k', 'd']);
  const duel = tableColumns([{ k: 2, d: 1, dmg: 10, heads: 1, acc: 0.2 }], { extra: true });
  assert.deepEqual(duel.cols.map((c) => c[0]), ['k', 'd', 'dmg', 'heads', 'acc']);
});
