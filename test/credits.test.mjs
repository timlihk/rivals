// The credits system: CREDITS.md at the repository root is the only place authors, URLs and licences are
// written down, tools/credits-build.mjs turns it into src/credits_data.js, and the game draws from that
// module. These tests keep those three in step and check that nothing shipped in assets/ is uncredited.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCredits, renderModule, creditGaps, urlsIn } from '../tools/credits-build.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const doc = read('CREDITS.md');
const parsed = parseCredits(doc);
const generated = read('src/credits_data.js');
const { CREDITS, LICENCES } = await import('../src/credits_data.js');

const items = CREDITS.flatMap((s) => s.items);
const filesText = items.map((i) => i.files).join('\n');
const tokens = [...filesText.matchAll(/assets\/[^\s,;]+/g)].map((m) => m[0]);
// a files cell covers either an individual path, a folder ending in "/", or a path inside such a folder
const covers = (p) => tokens.some((t) => t === p || (p.endsWith('/') ? t.startsWith(p) : (t.endsWith('/') && p.startsWith(t))));

function walkAssets(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkAssets(full, out);
    else out.push(path.relative(root, full).split(path.sep).join('/'));
  }
  return out;
}
const assetFiles = walkAssets(path.join(root, 'assets'));

test('src/credits_data.js is exactly what CREDITS.md generates', () => {
  assert.equal(generated, renderModule(parsed), 'run: node tools/credits-build.mjs');
  assert.equal(LICENCES.length, parsed.licences.length);
  assert.equal(CREDITS.length, parsed.sections.length);
});

test('the document has the categories a release needs and no empty field', () => {
  const titles = CREDITS.map((s) => s.title);
  for (const needed of ['Environment textures and skies', 'Character and first-person arms', '3D props',
    'Service weapon models', 'Vehicle models', 'Map data', 'Recorded sound']) {
    assert.ok(titles.includes(needed), 'missing category: ' + needed);
  }
  assert.deepEqual(creditGaps(parsed), []);
  assert.ok(items.length > 40, 'only ' + items.length + ' credited assets');
});

test('every licence asks for something we recorded: CC BY states its changes, links are real URLs', () => {
  const names = new Set(LICENCES.map((l) => l.name));
  for (const it of items) {
    assert.ok(names.has(it.licence), `${it.asset}: licence "${it.licence}" is not in Licence texts`);
    assert.ok(it.changes.length > 3, `${it.asset}: no changes recorded`);
    assert.ok(it.author.length > 0, `${it.asset}: no author`);
    for (const url of urlsIn(it.source)) assert.match(url, /^https?:\/\/[^\s]+$/, `${it.asset}: bad URL ${url}`);
    if (/^CC BY/.test(it.licence)) {
      assert.notEqual(it.changes, 'not stated in source file', `${it.asset}: CC BY 4.0 needs its changes stated`);
      assert.ok(it.url, `${it.asset}: CC BY 4.0 needs the source page`);
    }
  }
  for (const l of LICENCES) if (l.name !== 'Public domain') assert.ok(l.url, l.name);
});

test('every shipped 3D model is credited', () => {
  const models = assetFiles.filter((f) => f.endsWith('.glb') || f.endsWith('.gltf'));
  assert.ok(models.length >= 30, 'only ' + models.length + ' models found');
  const missing = models.filter((f) => !covers(f));
  assert.deepEqual(missing, [], 'uncredited models: ' + missing.join(', '));
});

test('every asset folder that carries a credits or licence file is credited', () => {
  const dirs = new Set(['assets']);
  for (const f of assetFiles) {
    const parts = f.split('/');
    if (/^(credits|licen[cs]e)/i.test(parts[parts.length - 1])) dirs.add(parts.slice(0, -1).join('/'));
  }
  const missing = [...dirs].filter((d) => !covers(d + '/'));
  assert.deepEqual(missing, [], 'folders with a licence file but no credit row: ' + missing.join(', '));
});

test('dropped assets are not credited and not mentioned', () => {
  const dropped = /qbz-95|qbu-191|qbu19|qsz-92|qsz92|qlu-11|qlu11|kadoorie|mong ?kok/i;
  assert.doesNotMatch(doc, dropped);
  assert.doesNotMatch(generated, dropped);
  for (const f of assetFiles) assert.doesNotMatch(f, dropped, 'asset still on disk: ' + f);
});

test('the credits panel lists every credited asset and has a touch-sized close button', async () => {
  const { buildCreditsPanel } = await import('../src/credits_panel.js');
  const doc2 = fakeDoc();
  const { veil } = buildCreditsPanel(doc2);
  let rows = 0, close = null, links = 0;
  walk(veil, (n) => {
    if (n.className === 'cr-item') rows++;
    if (n.className === 'cr-close') close = n;
    if (n.tagName === 'A') links++;
  });
  assert.equal(rows, items.length);
  assert.ok(close, 'no close button');
  assert.ok(links >= items.length, 'sources and licences should be links');
  assert.match(read('src/credits_css.js'), /\.cr-close[^}]*min-height: 44px/);
  assert.match(read('src/credits_css.js'), /\.cr-body[^}]*overflow-y: auto[^}]*touch-action: pan-y/);
  assert.match(read('src/credits_css.js'), /-webkit-overflow-scrolling: touch/);
});

test('the loadout picker credits come from the same module', async () => {
  const { serviceCredits } = await import('../src/weapon_service_credits.js');
  const doc2 = fakeDoc();
  const details = serviceCredits(doc2);
  const mine = CREDITS.find((s) => s.title === 'Service weapon models').items;
  const hrefs = [];
  walk(details, (n) => { if (n.tagName === 'A') hrefs.push(n.href); });
  assert.equal(mine.length, 11); // the seven service weapons and the four models of the built-in guns
  for (const it of mine) assert.ok(hrefs.includes(it.url), it.asset + ' link missing');
  assert.ok(hrefs.includes(LICENCES.find((l) => l.name === 'CC BY 4.0').url), 'licence link missing');
});

test('the menu button mounts the sheet, opens it on a tap and closes it again', async () => {
  const { mountCredits } = await import('../src/credits_panel.js');
  const doc2 = fakeDoc();
  const host = doc2.createElement('div');
  host.ownerDocument = doc2;
  let opened = 0;
  const { button, veil, close } = mountCredits(host, { onOpen: () => { opened++; } });
  assert.equal(button.id, 'creditsBtn');
  assert.equal(button.textContent, 'Credits');
  assert.equal(doc2.body.children.includes(veil), true, 'the sheet is mounted once, on the body');
  assert.equal(veil.classList.contains('on'), false);
  button.handlers.click[0]();
  assert.equal(veil.classList.contains('on'), true);
  assert.equal(opened, 1);
  close();
  assert.equal(veil.classList.contains('on'), false);
});

// ---------------------------------------------------------------- a tag, children and attributes only DOM
function fakeDoc() {
  const mk = (tag) => {
    const node = {
      tagName: tag.toUpperCase(), children: [], textContent: '', className: '', attrs: {}, dataset: {},
      style: {}, scrollTop: 0,
      classList: {
        set: new Set(),
        add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); },
        toggle(c, on) { if (on === undefined ? this.set.has(c) : !on) this.set.delete(c); else this.set.add(c); },
      },
      append(...kids) { for (const k of kids) node.children.push(typeof k === 'string' ? { text: k } : k); },
      appendChild(k) { node.children.push(k); return k; },
      setAttribute(n, v) { node.attrs[n] = String(v); },
      getAttribute(n) { return node.attrs[n]; },
      addEventListener(type, fn) { (node.handlers[type] = node.handlers[type] || []).push(fn); },
      focus() {},
    };
    node.handlers = {};
    return node;
  };
  const d = {
    createElement: mk,
    createTextNode: (text) => ({ text: String(text) }),
    getElementById: () => null,
    addEventListener() {},
  };
  d.head = mk('head'); d.body = mk('body');
  return d;
}

function walk(node, fn) {
  fn(node);
  for (const c of node.children || []) if (c && c.children) walk(c, fn);
}
