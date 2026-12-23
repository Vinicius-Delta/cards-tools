/** Round-trip test for project folders (no Electron needed). Run: npm run test:io */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readProject, writeProject } from '../electron/project-io';
import { getCardType } from '../src/cards';
import { DEMO_PROJECT } from '../src/demo/demo-deck';
import { AssetStore } from '../src/project/assets';
import { blankProject, parseProject, toDeckSpec, usedAssets } from '../src/project/schema';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-io-'));
try {
  const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  const json = JSON.stringify(DEMO_PROJECT, null, 2);
  writeProject(dir, json, { 'assets/shot-1.png': bytes });
  const back = readProject(dir);
  assert.equal(back.json, json);
  assert.deepEqual([...back.assets['assets/shot-1.png']], [...bytes]);
  assert.deepEqual(parseProject(JSON.parse(back.json)).cards.map((c) => c.type), DEMO_PROJECT.cards.map((c) => c.type));

  // bad asset names must be rejected before anything is written
  for (const bad of ['../evil.png', 'assets/../evil.png', 'assets/a b.png', 'other/x.png', 'assets/sub/x.png']) {
    assert.throws(() => writeProject(dir, json, { [bad]: bytes }), /Bad asset name/, bad);
  }
  assert.ok(!fs.existsSync(path.join(dir, '..', 'evil.png')));
  assert.throws(() => writeProject(dir, '{not json', {}));
  assert.equal(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'), json, 'failed writes keep the old file');

  // schema: blank project is valid and builds a deck; asset references are found and mapped
  const blank = blankProject();
  assert.doesNotThrow(() => toDeckSpec(blank));
  const withImg = structuredClone(DEMO_PROJECT);
  withImg.cards[2].data.images = ['assets/shot-1.png', ''];
  assert.deepEqual([...usedAssets(withImg)], ['assets/shot-1.png']);
  const spec = toDeckSpec(withImg, (a) => `blob:${a}`);
  assert.deepEqual((spec.cards[2].data.images as string[]).filter(Boolean), ['blob:assets/shot-1.png']);
  // hand-edited / damaged data is repaired, not passed on to the card drawing code
  const messy = parseProject({
    version: 1,
    cards: [
      { type: 'chips', data: { title: 5, chips: 'nope', slots: [3, 'ok'] }, back: { label: 7, pattern: 'diamonds' }, hold: -4 },
      { type: 'device-mock', data: { stat: { value: 'x', suffix: 1 }, images: [null, 'assets/a.png'], device: 'tablet' } },
      { type: 'board', data: { rows: [{ left: 1 }, 'x'] } },
    ],
  });
  const [chips, mock, board] = messy.cards;
  assert.equal(chips.data.title, 'The stack'); // wrong type -> the type's default
  assert.deepEqual(chips.data.chips, getCardType('chips').defaults.chips);
  assert.deepEqual(chips.data.slots, ['', 'ok']);
  assert.deepEqual(chips.back, { label: 'Chips', pattern: 'grid' });
  assert.equal(chips.hold, undefined);
  assert.equal(mock.data.device, 'phone');
  assert.deepEqual(mock.data.stat, { value: 58, suffix: 's', label: 'to first value' });
  assert.deepEqual(mock.data.images, ['', 'assets/a.png']);
  assert.deepEqual(board.data.rows, [{ left: '', right: '' }, { left: '', right: '' }]);
  for (const c of messy.cards) assert.doesNotThrow(() => toDeckSpec({ ...messy, cards: [c] }));
  assert.throws(() => parseProject({ version: 2 }), /Unsupported project version/);
  assert.throws(() => parseProject({ version: 1, cards: [{ type: 'nope' }] }), /unknown card type/);

  // an image left out of one save (not referenced then) is still written by a later one
  const store = new AssetStore();
  const shot = store.add('shot.png', bytes);
  const none = store.unsaved(new Set()); // saved right after an undo
  store.markSaved(Object.keys(none));
  const redone = store.unsaved(new Set([shot])); // redo, then save again
  assert.deepEqual(Object.keys(redone), [shot]);
  store.markSaved(Object.keys(redone));
  assert.deepEqual(store.unsaved(new Set([shot])), {}, 'written images are not written twice');
  store.clear();
  console.log('project io + schema: ok');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
