// Contact patches: which collision boxes get one, at what height, clipped to what.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blobList, blobStrength, contactBlobs } from '../src/contact_blobs.js';
import { SURFACE } from '../src/config_surface.js';

const box = (minX, minY, minZ, maxX, maxY, maxZ, o = {}) => ({ minX, minY, minZ, maxX, maxY, maxZ, ...o });
const floor = box(-10, -1, -10, 10, 0, 10);

test('a barrel on a deck gets one patch at the deck top, clipped to the deck', () => {
  const list = blobList([floor, box(1, 0, 1, 1.6, 0.9, 1.6)]);
  assert.equal(list.length, 1);
  const b = list[0];
  assert.ok(Math.abs(b.x - 1.3) < 1e-9 && Math.abs(b.z - 1.3) < 1e-9 && b.y === 0);
  assert.deepEqual(b.clip, [-10, -10, 10, 10]);
  assert.ok(b.pad >= SURFACE.contact.pad[0] && b.pad <= SURFACE.contact.pad[1]);
});

test('big solids, stairs, fence panels and floating boxes get none', () => {
  const list = blobList([
    floor,
    box(0, 0, 0, 6, 2.5, 2.4),                    // a container
    box(0, 0, 4, 1, 0.3, 5, { stair: { } }),      // a stair step
    box(-5, 0, 0, -3, 1.2, 0.06),                 // a fence panel
    box(3, 1.5, 3, 3.5, 2, 3.5),                  // hangs in the air
    box(5, 0, 5, 5.5, 0.05, 5.5),                 // a flat plate
  ]);
  assert.equal(list.length, 0);
});

test('a prop on the y = 0 ground without a floor box still gets a patch; a stacked one sits on the lower box', () => {
  const lower = box(0, 0, 0, 1, 1, 1), upper = box(0.1, 1, 0.1, 0.9, 1.8, 0.9);
  const list = blobList([lower, upper]);
  assert.equal(list.length, 2);
  assert.equal(list[0].y, 0);
  assert.equal(list[1].y, 1);
  assert.deepEqual(list[1].clip, [0, 0, 1, 1]);
});

test('the list is capped and the mesh carries one instance per patch', () => {
  const many = [floor];
  for (let i = 0; i < 40; i++) many.push(box(i * 0.4 - 8, 0, 0, i * 0.4 - 7.8, 0.5, 0.2));
  assert.equal(blobList(many, { ...SURFACE.contact, max: 7 }).length, 7);
  const mesh = contactBlobs(many);
  assert.equal(mesh.geometry.instanceCount, 40);
  assert.equal(mesh.castShadow, false);
  assert.equal(mesh.material.depthWrite, false);
  assert.equal(contactBlobs([floor]), null);
});

test('reduced where the preset has screen-space AO', () => {
  assert.equal(blobStrength('tablet'), 1);
  assert.equal(blobStrength('low'), 1);
  assert.equal(blobStrength('high'), SURFACE.contact.withAO);
});
