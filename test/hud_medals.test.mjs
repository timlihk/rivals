// Banner placement must clear the crosshair, fire buttons, health, minimap and the coach
// at both sizes, for every touch preset, plus desktop. The driver is checked with no document.
import test from 'node:test';
import assert from 'node:assert/strict';
import { COACH_CONFIG, COACH_STEPS, placeCoachCard } from '../src/hud_coach_steps.js';
import { bannerObstacles, bannerSize, medalBannerRect, MedalBanner } from '../src/hud_medals.js';
import { minimapRect } from '../src/hud_minimap_draw.js';
import { rectsOverlap, touchLayout } from '../src/touch_layout.js';
import { order } from '../src/touch_profile.js';

const SIZES = [{ w: 1180, h: 820 }, { w: 844, h: 390 }];
const ACTIONS = { zoomIn: true, zoomOut: true, breath: true };

function profile(preset) {
  return { extra: 'phone', preset, layout: {}, mirror: false };
}

function overlaps(rect, blocks) {
  for (let i = 0; i < blocks.length; i++) if (rectsOverlap(rect, blocks[i])) return blocks[i];
  return null;
}

function expectClear(rect, blocks, tag) {
  const hit = overlaps(rect, blocks);
  assert.equal(hit, null, tag + ' overlaps ' + JSON.stringify(hit) + ' banner ' + JSON.stringify(rect));
}

test('the banner stays under the crosshair and off every blocked rect', () => {
  for (const view of SIZES) {
    for (const preset of order) {
      for (const team of [false, true]) {
        const opts = { touch: true, preset, team, profile: profile(preset), actions: ACTIONS };
        const rect = medalBannerRect(view, opts);
        const tag = view.w + 'x' + view.h + ' ' + preset + (team ? ' team' : '');
        assert.ok(rect.y >= view.h / 2 + COACH_CONFIG.crosshairPad, tag + ' not under the crosshair');
        assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= view.w && rect.y + rect.h <= view.h, tag + ' off screen');
        assert.deepEqual({ w: rect.w, h: rect.h }, bannerSize(view), tag + ' size');
        expectClear(rect, bannerObstacles(view, opts), tag);
        const lay = touchLayout(view, { team, profile: profile(preset), actions: ACTIONS });
        const hard = [
          { x: view.w / 2 - 50, y: view.h / 2 - 50, w: 100, h: 100 },
          lay.rects.fire,
          lay.hud.health,
          lay.hud.minimap,
        ];
        if (lay.rects.extraFire) hard.push(lay.rects.extraFire);
        const card = { w: 220, h: 52 };
        for (let i = 0; i < COACH_STEPS.length; i++) {
          const placed = placeCoachCard({
            step: COACH_STEPS[i], touchMode: true, view, card, layout: lay, healthRect: lay.hud.health,
          });
          hard.push({ x: placed.x, y: placed.y, w: placed.w, h: placed.h });
          if (placed.ring) hard.push(placed.ring);
        }
        hard.push({ x: COACH_CONFIG.skipPad, y: COACH_CONFIG.skipPad, w: COACH_CONFIG.skipW, h: COACH_CONFIG.skipH });
        expectClear(rect, hard, tag + ' independent');
      }
    }
    const desk = medalBannerRect(view, { touch: false });
    assert.ok(desk.y >= view.h / 2 + 50, 'desktop under crosshair');
    const health = { x: 34, y: view.h - 135, w: 255, h: 110 };
    const card = { w: 220, h: 52 };
    const blocks = [
      { x: view.w / 2 - 50, y: view.h / 2 - 50, w: 100, h: 100 },
      health,
      minimapRect({ w: view.w, h: view.h }),
      { x: COACH_CONFIG.skipPad, y: COACH_CONFIG.skipPad, w: COACH_CONFIG.skipW, h: COACH_CONFIG.skipH },
    ];
    for (let i = 0; i < COACH_STEPS.length; i++) {
      const placed = placeCoachCard({
        step: COACH_STEPS[i], touchMode: false, view, card, healthRect: health,
      });
      blocks.push({ x: placed.x, y: placed.y, w: placed.w, h: placed.h });
    }
    expectClear(desk, blocks, 'desktop ' + view.w + 'x' + view.h);
  }
});

function world() {
  const arsenal = { shots: 0, hits: 0, heads: 0, dealt: 0 };
  const stats = { shots: 0, hits: 0, heads: 0, dealt: 0 };
  const g = {
    state: 'countdown', mode: 'tdm', time: 0, myId: 1, round: 1, score: [0, 0],
    tdm: { kills: [], stats },
    player: { hp: 100, body: { x: 0, y: 0, z: 0 } },
    arsenal,
    roster: {
      local: { id: 1, team: 0, kind: 'local' },
      list: [],
      teamOf(id) { return id === 1 || id === 2 ? 0 : 1; },
      get(id) { return this.list.find((c) => c.id === id) || null; },
    },
    audio: { ui() { g.ticks.push('ui'); } },
    ticks: [],
    heard: [],
  };
  g.onMedal = (id) => g.heard.push(id);
  return g;
}

function foe(id, team, body) {
  const ent = { id, life: 1, body: body || { x: 10, y: 0, z: 0 }, remote: false, senses: null };
  return { id, team, kind: 'bot', ent, get life() { return ent.life; } };
}

test('the driver queues two medals, keeps a same-frame kill, and drops a team hit', () => {
  const g = world();
  const banner = new MedalBanner(g);
  const enemy = foe(100, 1, { x: 70, y: 0, z: 0 });
  g.roster.list.push(enemy);
  g.tdm.kills.push({ v: 100, s: 1, w: 'ar', head: true, l: 1 });
  g.state = 'live';
  g.player.hp = 15;
  banner.noteKill(enemy, { head: true });
  banner.update(0);
  assert.equal(banner.state.kills, 1, 'opening live frame must keep the kill');
  assert.equal(banner.queue.items[0].id, 'FIRST_BLOOD');
  assert.equal(banner.queue.items[1].id, 'HEADSHOT');
  assert.ok(banner.state.medals.LONG >= 1);
  assert.ok(banner.state.medals.CLOSE >= 1);
  assert.deepEqual(g.heard, ['FIRST_BLOOD']);
  assert.deepEqual(g.ticks, ['ui']);
  banner.update(1.399);
  assert.equal(banner.queue.items[0].id, 'FIRST_BLOOD');
  banner.update(0.002);
  assert.equal(banner.queue.items[0].id, 'HEADSHOT');
  const mate = foe(2, 0);
  banner.noteKill(mate, { head: true });
  assert.equal(banner.state.kills, 1);
});

test('a new team match clears the previous medals, and a duel round does not', () => {
  const g = world();
  const banner = new MedalBanner(g);
  g.state = 'live';
  banner.update(0);
  const enemy = foe(100, 1);
  g.roster.list.push(enemy);
  banner.noteKill(enemy, { head: false });
  assert.equal(banner.state.kills, 1);
  g.tdm = { kills: [], stats: { shots: 0, hits: 0, heads: 0, dealt: 0 } };
  banner.update(0);
  assert.equal(banner.state.kills, 0);
  g.mode = 'duel';
  g.tdm = null;
  g.round = 1;
  g.score = [0, 0];
  g.state = 'countdown';
  banner.update(0);
  g.state = 'live';
  banner.noteKill(enemy, {});
  g.score = [1, 0];
  banner.update(0);
  assert.equal(banner.state.kills, 1);
  g.round = 2;
  g.state = 'countdown';
  banner.update(0);
  assert.equal(banner.state.kills, 1);
  g.round = 1;
  g.score = [0, 0];
  banner.update(0);
  assert.equal(banner.state.kills, 0);
});

test('duel shots add up across a reset, and zero shots stay zero', () => {
  const g = world();
  g.mode = 'duel';
  g.tdm = null;
  g.state = 'countdown';
  g.round = 1;
  const banner = new MedalBanner(g);
  banner.update(0);
  g.state = 'live';
  g.arsenal.shots = 4;
  g.arsenal.hits = 2;
  g.arsenal.heads = 1;
  g.arsenal.dealt = 80;
  banner.update(0.016);
  g.arsenal.shots = 0;
  g.arsenal.hits = 0;
  g.arsenal.heads = 0;
  g.arsenal.dealt = 0;
  banner.update(0.016);
  g.arsenal.shots = 1;
  g.arsenal.hits = 1;
  g.arsenal.dealt = 20;
  const snap = banner.snapshot();
  assert.equal(snap.shots, 5);
  assert.equal(snap.hits, 3);
  assert.equal(snap.heads, 1);
  assert.equal(snap.dealt, 100);
  const fresh = new MedalBanner(world());
  fresh.game.mode = 'duel';
  fresh.game.tdm = null;
  fresh.update(0);
  assert.equal(fresh.snapshot().shots, 0);
});

test('saviour notices a teammate hurt by an enemy, and a foreign kill spends first blood', () => {
  const g = world();
  const banner = new MedalBanner(g);
  g.state = 'live';
  banner.update(0);
  const tracks = new Map();
  tracks.set(100, { hurtT: 8 });
  const mate = foe(2, 0);
  mate.ent.senses = { hurtT: 8, tracks };
  g.roster.list.push(mate);
  g.time = 9;
  banner.update(0.016);
  const enemy = foe(100, 1);
  g.roster.list.push(enemy);
  banner.noteKill(enemy, {});
  assert.ok(banner.state.medals.SAVIOUR >= 1);
  const other = { v: 101, s: 100, w: 'ar', head: false, l: 1 };
  g.tdm.kills.push(other);
  banner.update(0.016);
  const second = foe(102, 1);
  second.ent.life = 2;
  g.tdm.kills.push({ v: 102, s: 1, w: 'ar', head: false, l: 2 });
  banner.noteKill(second, {});
  assert.equal(banner.state.medals.FIRST_BLOOD, 1);
});
