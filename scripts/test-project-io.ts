/** Round-trip test for project folders (no Electron needed). Run: npm run test:io */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readProject, writeProject } from '../electron/project-io';
import { readProjectFile, workDirFor, writeProjectFile } from '../electron/project-file';
import { writeZip } from '../electron/zip';
import { readThemes, writeThemes } from '../electron/themes';
import { applyTheme, freeName, lookOf, parseThemes, sameLook } from '../src/project/themes';
import { getCardType } from '../src/cards';
import { DEMO_PROJECT } from '../src/demo/demo-deck';
import { AssetStore } from '../src/project/assets';
import { DEFAULT_FONTS, typeface } from '../src/engine/fonts';
import { postCount } from '../src/app/names';
import { retype } from '../src/project/retype';
import { cardsFromText, draftCard } from '../src/project/from-text';
import { planSlide, slideCards, switchSlide, type SlideInfo } from '../src/project/from-slides';
import { contrast, mix } from '../src/project/color';
import { changeLabel, chart, funnelRows, funnelShare, monotone, pointLabel, raceSeconds, stepsOf, toldPoints } from '../src/cards/blocks/chart';
import { clockText, fitOf, parseTime, tenthsText, trimRange, trimRequest } from '../src/project/media';
import { pageUrl, secondsFor, shownAddress } from '../src/project/site';
import { readingTime } from '../src/cards/blocks/reading';
import { autoMiddle, middleColor, MIDDLE_PICKS } from '../src/project/middle';
import { deriveTheme, readableBackground, THEME_PRESETS } from '../src/project/theme';
import { rng } from '../src/cards/kit';
import { buildTimeline } from '../src/engine/timeline';
import { computeLayout } from '../src/engine/layout';
import { resolveTimelineSpec } from '../src/cards';
import { applyColors, blankProject, newCard, parseProject, toDeckSpec, usedAssets, canMerge, cardSpec, emptiedGrids, gridCard, linkedCards, bandOf } from '../src/project/schema';
import { paletteFromPixels } from '../src/project/palette';

const getFresh = (type: string) => newCard(DEMO_PROJECT, type);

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
  // one-file projects: pictures and videos go in, videos come back as files in the work folder
  const file = path.join(dir, 'deck.cards');
  const video = path.join(dir, 'clip.mp4');
  fs.writeFileSync(video, Buffer.alloc(3 << 20, 7));
  await writeProjectFile(file, json, { 'assets/shot-1.png': bytes }, [{ name: 'assets/clip.mp4', path: video }]);
  const work = workDirFor(path.join(dir, 'work'), file);
  const one = await readProjectFile(file, work);
  assert.equal(one.dir, file);
  assert.equal(one.json, json);
  assert.deepEqual([...one.assets['assets/shot-1.png']], [...bytes]);
  assert.deepEqual(one.videos, ['assets/clip.mp4']);
  assert.ok(fs.readFileSync(path.join(work, 'assets/clip.mp4')).equals(fs.readFileSync(video)));
  // saved again over itself, from the unpacked video
  await writeProjectFile(file, json, {}, [{ name: 'assets/clip.mp4', path: path.join(work, 'assets/clip.mp4') }]);
  assert.deepEqual((await readProjectFile(file, work)).assets, {});
  assert.ok(!fs.existsSync(`${file}.tmp`));
  assert.throws(() => writeProjectFile(file, json, { 'assets/../x.png': bytes }, []), /Bad asset name/);
  assert.throws(() => writeProjectFile(file, json, { 'assets/..': bytes }, []), /Bad asset name/);
  await assert.rejects(writeProjectFile(file, json, {}, [{ name: 'assets/gone.mp4', path: path.join(dir, 'gone.mp4') }]));
  assert.equal((await readProjectFile(file, work)).json, json, 'a failed save keeps the old file');
  // entries that would land outside assets/ are left alone
  await writeZip(file, [
    { name: 'project.json', data: Buffer.from(json) },
    { name: '../evil.mp4', data: Buffer.from('x') },
    { name: 'assets/../../evil.mp4', data: Buffer.from('x') },
  ]);
  assert.deepEqual((await readProjectFile(file, work)).videos, []);
  assert.ok(!fs.existsSync(path.join(work, '..', 'evil.mp4')) && !fs.existsSync(path.join(dir, 'evil.mp4')));
  // damage is noticed
  const raw = fs.readFileSync(file);
  raw[60] ^= 1;
  fs.writeFileSync(file, raw);
  await assert.rejects(readProjectFile(file, work), /damaged/);
  fs.writeFileSync(file, 'not a project');
  await assert.rejects(readProjectFile(file, work), /Not a project file|cut short/);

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
  assert.ok(!('back' in chips), 'per-card backs from older projects are dropped');
  assert.equal(chips.hold, undefined);
  assert.equal(mock.data.device, 'phone');
  assert.deepEqual(mock.data.stat, { value: 58, suffix: 's', label: 'to first value' });
  assert.deepEqual(mock.data.images, ['', 'assets/a.png']);
  assert.deepEqual(board.data.rows, [{ left: '', right: '' }, { left: '', right: '' }]);
  for (const c of messy.cards) assert.doesNotThrow(() => toDeckSpec({ ...messy, cards: [c] }));
  assert.throws(() => parseProject({ version: 3 }), /Unsupported project version/);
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

  // ---- changing a card's type ---------------------------------------------------------------
  const [statementCard, chipsCard] = DEMO_PROJECT.cards;
  // untouched round trip restores the original exactly, through any number of types
  for (const card of DEMO_PROJECT.cards) {
    for (const via of ['statement', 'chips', 'device-mock', 'checklist', 'badge', 'board', 'cover', 'poster']) {
      const back2 = retype(retype(card, via).card, card.type).card;
      for (const f of getCardType(card.type).fields) assert.deepEqual(back2.data[f.key], card.data[f.key], `${card.type} -> ${via}: ${f.key}`);
    }
  }
  // the names of an icon grid follow the card into another list, and its icons come back with it
  const grid = { ...getFresh('blank'), blocks: ['title', 'icongrid'] as const, data: { icons: [{ icon: 'atom', image: '', label: 'React' }] } };
  const gridListed = retype({ ...grid, blocks: [...grid.blocks] }, 'checklist');
  assert.deepEqual(gridListed.card.data.checks, ['React']);
  assert.ok(gridListed.hidden.includes('Icons'), gridListed.hidden.join('|'));
  assert.deepEqual(retype(gridListed.card, 'chips').card.data.chips, [{ label: 'React', count: -1 }]);
  // the paragraph and the list follow the card, and edits made on the way come back
  const asCover = retype(statementCard, 'cover');
  assert.equal(asCover.card.data.tagline, statementCard.data.body);
  asCover.card.data.tagline = 'Edited on the cover';
  assert.equal(retype(asCover.card, 'statement').card.data.body, 'Edited on the cover');
  const throughMock = retype(retype(statementCard, 'device-mock').card, 'badge');
  assert.equal(throughMock.card.data.sub, statementCard.data.body);
  const capped = retype(chipsCard, 'cover');
  assert.equal((capped.card.data.items as string[]).length, 4);
  assert.ok(capped.hidden.some((h) => h.startsWith('2 list items')) && capped.hidden.includes('Chip counts'), capped.hidden.join('|'));
  (capped.card.data.items as string[])[0] = 'Renamed';
  const edited = retype(capped.card, 'chips').card.data.chips as { label: string; count: number }[];
  assert.equal(edited.length, 6, 'items the cover could not show are kept');
  assert.deepEqual(edited[0], { label: 'Renamed', count: 42 });
  // a type that was visited earlier still gets a later edit
  const visited = retype(retype(chipsCard, 'board').card, 'cover').card;
  (visited.data.items as string[])[1] = 'Later';
  assert.equal((retype(visited, 'board').card.data.rows as { left: string }[])[1].left, 'Later');
  // what is reported as hidden
  assert.deepEqual(retype(getFresh('statement'), 'chips').hidden, [], 'example content is not worth a warning');
  assert.ok(retype(DEMO_PROJECT.cards[5], 'statement').hidden.includes('Big number'));
  // images in hidden fields are still saved, and survive a save and reload
  const hiddenImg = structuredClone(DEMO_PROJECT);
  hiddenImg.cards[2].data.images = ['assets/shot-1.png'];
  hiddenImg.cards[2] = retype(hiddenImg.cards[2], 'statement').card;
  assert.deepEqual([...usedAssets(hiddenImg)], ['assets/shot-1.png']);
  const reloaded = parseProject(JSON.parse(JSON.stringify(hiddenImg)));
  assert.deepEqual(retype(reloaded.cards[2], 'device-mock').card.data.images, ['assets/shot-1.png']);
  assert.deepEqual(reloaded.cards[2].carried, hiddenImg.cards[2].carried);

  // ---- blocks and the move to version 2 ------------------------------------------------------
  // a version 1 project: every card gets its template's blocks, and the deck the motion most used
  const v1 = {
    version: 1,
    cards: [
      { type: 'statement', transition: 'swipe' },
      { type: 'chips', transition: 'flip' },
      { type: 'board', transition: 'flip' },
      { type: 'cover', transition: 'swipe' },
    ],
  };
  const converted = parseProject(v1);
  assert.equal(converted.version, 2);
  assert.equal(converted.transition, 'flip');
  assert.deepEqual(converted.cards.map((c) => c.blocks), [['title', 'text'], ['title', 'chips'], ['title', 'board'], undefined]);
  assert.ok(toDeckSpec(converted).cards.every((c) => c.transition === 'flip'));
  // saving over it keeps the old file beside the new one, once
  const oldDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-v1-'));
  fs.writeFileSync(path.join(oldDir, 'project.json'), JSON.stringify(v1));
  writeProject(oldDir, JSON.stringify(converted), {});
  writeProject(oldDir, JSON.stringify(converted), {});
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(oldDir, 'project.v1.json'), 'utf8')), v1);
  assert.equal(JSON.parse(fs.readFileSync(path.join(oldDir, 'project.json'), 'utf8')).version, 2);
  fs.rmSync(oldDir, { recursive: true, force: true });
  // the limits: three blocks, one of them large, no repeats, nothing unknown
  const crowded = parseProject({ version: 2, cards: [{ type: 'statement', blocks: ['title', 'image', 'device', 'title', 'nope', 'stat', 'chips'] }] });
  assert.deepEqual(crowded.cards[0].blocks, ['title', 'image', 'stat']);
  // a card with every block removed stays blank; one with only unknown blocks gets its template's
  assert.deepEqual(parseProject({ version: 2, cards: [{ type: 'board', blocks: [] }] }).cards[0].blocks, []);
  assert.deepEqual(parseProject({ version: 2, cards: [{ type: 'blank', blocks: [] }] }).cards[0].blocks, []);
  assert.deepEqual(parseProject({ version: 2, cards: [{ type: 'board', blocks: ['nope'] }] }).cards[0].blocks, ['title', 'board']);
  // a card with changed blocks draws and keeps them; going back to a template restores its own
  const custom = structuredClone(DEMO_PROJECT.cards[0]);
  custom.blocks = ['title', 'text', 'image'];
  custom.data.image = 'assets/shot-1.png';
  const customProject = { ...DEMO_PROJECT, cards: [custom] };
  assert.equal(toDeckSpec(customProject, (a) => `blob:${a}`).cards[0].data.image, 'blob:assets/shot-1.png');
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(customProject))).cards[0].blocks, custom.blocks);
  const plain = retype(custom, 'statement');
  assert.deepEqual(plain.card.blocks, ['title', 'text']);
  assert.deepEqual(plain.hidden, ['Image']);
  assert.equal(plain.card.data.image, 'assets/shot-1.png', 'hidden, not deleted');
  // lists move between chips and the checklist
  const listed = retype(DEMO_PROJECT.cards[1], 'checklist').card;
  assert.deepEqual(listed.data.checks, ['React', 'TypeScript', 'Three.js', 'Electron', 'ffmpeg']);
  assert.equal((retype(listed, 'chips').card.data.chips as unknown[]).length, 6, 'the sixth item comes back');

  // ---- hidden opening / closing ---------------------------------------------------------------
  const layout = computeLayout(9 / 16);
  const timeline = (introHidden: boolean, outroHidden: boolean) => {
    const p = structuredClone(DEMO_PROJECT);
    p.intro.hidden = introHidden;
    p.outro.hidden = outroHidden;
    const round = parseProject(JSON.parse(JSON.stringify(p)));
    assert.equal(round.intro.hidden, introHidden);
    assert.equal(round.outro.hidden, outroHidden);
    return buildTimeline(resolveTimelineSpec(toDeckSpec(round)), layout);
  };
  const full = timeline(false, false);
  const noIntro = timeline(true, false);
  assert.equal(noIntro.revealAt[0], 0);
  assert.equal(noIntro.shell(0.1).intro.headlineAlpha, 0);
  assert.ok(noIntro.duration < full.duration - 3);
  const noOutro = timeline(false, true);
  assert.equal(noOutro.duration, noOutro.holdEnd[noOutro.holdEnd.length - 1]);
  assert.equal(noOutro.shell(noOutro.duration).outro.headlineAlpha, 0);
  assert.equal(noOutro.shell(noOutro.duration).captions.at(-1)?.alpha, 1);

  // ---- hidden cards -----------------------------------------------------------------------------
  const some = structuredClone(DEMO_PROJECT);
  some.cards[3].hidden = true;
  some.cards[2].hidden = true;
  some.cards[2].data.images = ['assets/shot-1.png'];
  const spec5 = toDeckSpec(some);
  assert.deepEqual(spec5.cards.map((c) => c.type), some.cards.filter((_, i) => i !== 2 && i !== 3).map((c) => c.type));
  assert.ok(buildTimeline(resolveTimelineSpec(spec5), layout).duration < full.duration);
  assert.deepEqual([...usedAssets(some)], ['assets/shot-1.png'], 'images of hidden cards are saved');
  const someBack = parseProject(JSON.parse(JSON.stringify(some)));
  assert.deepEqual(someBack.cards.map((c) => !!c.hidden), [false, false, true, true, false, false, false]);
  assert.equal(retype(someBack.cards[2], 'statement').card.hidden, true);

  // ---- five colors -> readable themes ---------------------------------------------------------
  const random = rng(7);
  const hex = () => `#${Math.floor(random() * 0x1000000).toString(16).padStart(6, '0')}`;
  const sets = [
    ...THEME_PRESETS.map((p) => p.colors),
    ['#000000', '#ffffff', '#808080', '#ff0000', '#00ff00'],
    ['#777777', '#767676', '#0000ff', '#ffff00', '#7f7f7f'],
    ...Array.from({ length: 3000 }, () => [hex(), hex(), hex(), hex(), hex()]),
  ];
  for (const colors of sets) {
    const t = deriveTheme(colors);
    const shaded = mix(t.background, '#3a312a', 0.22);
    for (const c of Object.values(t.shell)) for (const bg of [t.background, shaded]) assert.ok(contrast(c, bg) >= 4.5, `page ${colors}`);
    for (const p of Object.values(t.palettes)) {
      for (const bg of [p.top, p.bottom]) {
        assert.ok(contrast(p.ink, bg) >= 4.5 && contrast(p.muted, bg) >= 4.5, `card ${colors}`);
        assert.ok(contrast(p.ink, mix(bg, p.ink, 0.1)) >= 4.5, `chip ${colors}`);
      }
      const dark = contrast(p.ink, '#ffffff') > contrast(p.ink, '#000000');
      const accent = readableBackground(colors[0], [p.ink, p.muted], 4.5, dark);
      assert.ok(contrast(p.ink, accent) >= 4.5 && contrast(p.muted, accent) >= 4.5, `cover accent ${colors}`);
    }
  }
  // applying a theme keeps every card on a color set, and the five colors survive a reload
  const themed = structuredClone(DEMO_PROJECT);
  applyColors(themed, THEME_PRESETS[1].colors);
  assert.deepEqual(themed.cards.map((c) => c.palette), DEMO_PROJECT.cards.map((c) => c.palette), 'cards keep their place');
  const stored = JSON.parse(JSON.stringify(themed));
  stored.theme.palettes['color 1'].ink = '#777777'; // a hand edit does not override the derived shade
  assert.deepEqual(parseProject(stored).theme, themed.theme);
  assert.deepEqual(toDeckSpec(themed).shell, deriveTheme(THEME_PRESETS[1].colors).shell);

  // projects saved with hand-made color sets move to five base colors; cards keep their place
  const set = (top: string) => ({ top, bottom: top, ink: '#000000', muted: '#333333' });
  const handMade = parseProject({
    version: 1,
    theme: { background: '#101010', palettes: { a: set('#ffffff'), b: set('#112233'), c: set('#445566'), d: set('#778899'), e: set('#aabbcc'), f: set('#ddeeff') } },
    cards: [{ type: 'statement', palette: 'b' }, { type: 'statement', palette: 'f' }, { type: 'statement', palette: 'gone' }],
  });
  assert.deepEqual(handMade.theme.colors, ['#101010', '#112233', '#445566', '#778899', '#aabbcc']);
  assert.deepEqual(handMade.cards.map((c) => c.palette), ['color 2', 'color 1', 'color 1']);
  const oldDefault = parseProject({ version: 1, theme: { background: '#e7e4df', palettes: { paper: set('#f6f4f0'), sage: set('#a9b98c') } }, cards: [] });
  assert.deepEqual(oldDefault.theme.colors, THEME_PRESETS[0].colors);
  // the back pattern comes with the theme, stays when a color is edited, and is shared by the deck
  applyColors(themed, THEME_PRESETS[2].colors, THEME_PRESETS[2].back);
  applyColors(themed, ['#000000', ...THEME_PRESETS[2].colors.slice(1)]);
  assert.equal(themed.theme.back, 'waves');
  assert.equal(parseProject(JSON.parse(JSON.stringify(themed))).theme.back, 'waves');
  assert.deepEqual(toDeckSpec(themed).back, { pattern: 'waves', colors: themed.theme.colors });
  assert.equal(parseProject({ version: 1, theme: { colors: THEME_PRESETS[1].colors }, cards: [] }).theme.back, 'orbits');
  assert.equal(parseProject({ version: 1, cards: [] }).theme.back, 'arches');

  // fonts: saved, repaired, and handed to the engine
  assert.deepEqual(parseProject({ version: 1, cards: [] }).fonts, DEFAULT_FONTS);
  const set2 = parseProject({ version: 1, cards: [], fonts: { title: 'Gloock', body: 'Comic Sans', size: 'XL' } });
  assert.deepEqual(set2.fonts, { title: 'Gloock', body: 'Figtree', size: 'M' });
  assert.equal(toDeckSpec(set2).fonts, set2.fonts);
  assert.equal(typeface(DEFAULT_FONTS).title(700, 128), '700 128px "Figtree", "Segoe UI", "Helvetica Neue", Arial, sans-serif');
  assert.ok(typeface(set2.fonts).title(700, 100).startsWith('400 100px "Gloock"'), 'no faked bold');
  // text to cards: the sample of the dialog, long lists and paragraphs, and lines that must stay text
  const drafts = cardsFromText(
    'Orbit 2.0\nA faster way to ship, rebuilt from the ground up.\n\nWhat changed\n1. Offline mode\n2. 2-second sync\n3. New shortcuts\n\n58% less time to first value\n\nBuilt with\nReact, TypeScript, Three.js, Electron\n\n# Before you upgrade\n- a\n- b\n- c\n- d\n- e\n- f',
  );
  assert.deepEqual(
    drafts.map((d) => [d.type, d.blocks.join(), d.part?.join('/')]),
    [
      ['statement', 'title,text', undefined],
      ['checklist', 'title,checklist,stat', undefined],
      ['chips', 'title,chips', undefined],
      ['checklist', 'title,checklist', '1/2'],
      ['checklist', 'title,checklist', '2/2'],
    ],
  );
  assert.deepEqual(drafts[1].data, { title: 'What changed', listStyle: 'numbered', checks: ['Offline mode', '2-second sync', 'New shortcuts'], stat: { value: 58, suffix: '%', label: 'less time to first value' } });
  assert.deepEqual(drafts[4].data, { title: 'Before you upgrade', listStyle: 'plain', checks: ['d', 'e', 'f'] });
  const numbered = cardsFromText(Array.from({ length: 7 }, (_, i) => `${i + 1}. item ${i + 1}`).join('\n'));
  assert.deepEqual(numbered.map((d) => [(d.data.checks as string[]).length, d.data.checkStart]), [[4, undefined], [3, 5]]);
  assert.equal(cardsFromText('[ ] one\n[x] two')[0].data.listStyle, 'checkbox');
  const long = cardsFromText(`Story\n${'This sentence is part of a long paragraph. '.repeat(14)}`);
  assert.ok(long.length > 1 && long.every((d) => d.data.title === 'Story' && (d.data.body as string).length <= 240));
  assert.equal(long.map((d) => d.data.body).join(' '), 'This sentence is part of a long paragraph. '.repeat(14).trim());
  // a wrapped sentence, a decade and an ordinary sentence are body text
  assert.deepEqual(cardsFromText('We measured the whole flow again and we cut the time by\n40% over the last year.').map((d) => d.blocks.join()), ['text']);
  assert.deepEqual(cardsFromText('It began in the\n\n1990s as a side project.').map((d) => d.blocks.join()), ['title,text']);
  assert.deepEqual(cardsFromText('Thanks\n\nSee you soon').map((d) => [d.data.title, d.data.body]), [['Thanks', 'See you soon']]);
  assert.deepEqual(cardsFromText('One\n\n---\n\nTwo').map((d) => d.data.title), ['One', 'Two']);
  assert.deepEqual(cardsFromText('A short start of\na wrapped sentence.').map((d) => d.blocks.join()), ['text']);
  // a wide card holds less under its headline: the list moves on rather than cut the text
  const dense = `Plan\n${'A sentence that takes some room on the card. '.repeat(4)}\n\n- a\n- b\n- c\n- d\n- e`;
  assert.deepEqual(cardsFromText(dense).map((d) => d.blocks.join()), ['title,text,checklist']);
  assert.deepEqual(cardsFromText(dense, '16:9').map((d) => d.blocks.join()), ['title,text', 'title,checklist']);
  assert.deepEqual(cardsFromText('  \n\n'), []);
  const made = blankProject();
  made.cards = drafts.map((d, i) => draftCard(d, Object.keys(made.theme.palettes), i));
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(made))).cards.map((c) => c.data.checkStart), [undefined, undefined, undefined, undefined, undefined]);
  made.cards = numbered.map((d, i) => draftCard(d, Object.keys(made.theme.palettes), i));
  assert.equal(parseProject(JSON.parse(JSON.stringify(made))).cards[1].data.checkStart, 5, 'kept on save and open');
  // full image: a fixed layout that keeps the words and the picture when a card moves to or from it
  const photo = retype({ ...getFresh('statement'), data: { title: 'Ride', body: 'Above the valley.' } }, 'full-image');
  assert.equal(photo.card.blocks, undefined);
  assert.deepEqual([photo.card.data.title, photo.card.data.body, photo.hidden], ['Ride', 'Above the valley.', []]);
  const backToText = retype({ ...photo.card, data: { ...photo.card.data, image: 'assets/a-1.png' } }, 'statement');
  assert.deepEqual([backToText.card.data.body, backToText.card.data.image, backToText.hidden], ['Above the valley.', 'assets/a-1.png', ['Image']]);
  const withPhoto = blankProject();
  withPhoto.cards = [photo.card];
  assert.equal(parseProject(JSON.parse(JSON.stringify(withPhoto))).cards[0].type, 'full-image');
  // ---- video on the full image card ------------------------------------------------------------
assert.deepEqual(
  [fitOf('auto', 1920, 1080, '16:9'), fitOf('auto', 1920, 1080, '9:16'), fitOf('auto', 1080, 1920, '9:16'), fitOf('auto', 1000, 1000, '9:16'), fitOf('fill', 1920, 1080, '9:16')],
  ['fill', 'fit', 'fill', 'fit', 'fill'],
);
// ---- 4:5: a post of pictures ------------------------------------------------------------------
assert.equal(parseProject({ ...JSON.parse(JSON.stringify(DEMO_PROJECT)), format: '4:5' }).format, '4:5');
// the opening, the demo's seven cards and the closing; a before and after, on a card or opening, makes two
assert.equal(postCount(DEMO_PROJECT), 9);
const compared = parseProject({ ...JSON.parse(JSON.stringify(DEMO_PROJECT)), intro: { kicker: '', headline: 'h', template: 'compare', before: 'assets/a.png', after: 'assets/b.png' } });
compared.cards.push({ ...newCard(compared, 'before-after'), id: 'pair' });
assert.equal(postCount(compared), 12);
assert.equal(clockText(134.4), '2:14');
const filmed = resolveTimelineSpec(toDeckSpec(DEMO_PROJECT));
filmed.cards[1].video = 60;
const before = buildTimeline(resolveTimelineSpec(toDeckSpec(DEMO_PROJECT)), computeLayout(9 / 16));
const longer = buildTimeline(filmed, computeLayout(9 / 16));
const slot = longer.videos[1]!;
assert.equal(longer.videos.filter(Boolean).length, 1);
assert.ok(slot.grow > longer.landing[1] && Math.abs(slot.end - slot.start - 60) < 1e-9, 'the video plays after the card lands');
assert.ok(longer.holdEnd[1] > slot.back && longer.rest.cards[1] > slot.back, 'the card rests again after its video');
// lead, grow, the video, back and tail, in place of the card's own rest
assert.equal((longer.duration - before.duration).toFixed(2), (1.5 + 1.2 + 60 + 0.45 - (before.holdEnd[1] - before.landing[1])).toFixed(2), 'the deck grows by the video');
const clip = { ...newCard(DEMO_PROJECT, 'full-image'), data: { title: 'Demo', body: '', image: 'assets/demo-1234abcd.mp4' } };
assert.ok(retype(clip, 'statement').hidden.includes('Video'), 'a type change that drops the video says so');
assert.ok(usedAssets({ ...DEMO_PROJECT, cards: [clip] }).has('assets/demo-1234abcd.mp4'));
const videoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-video-'));
writeProject(videoDir, '{"version":2}', { 'assets/a.png': new Uint8Array([1]) });
fs.writeFileSync(path.join(videoDir, 'assets', 'demo-1234abcd.mp4'), 'x');
const withVideo = readProject(videoDir);
assert.deepEqual([Object.keys(withVideo.assets), withVideo.videos], [['assets/a.png'], ['assets/demo-1234abcd.mp4']]);
fs.rmSync(videoDir, { recursive: true, force: true });

// ---- funnel and receipt -----------------------------------------------------------------------
assert.deepEqual(funnelRows([1000, 400, 120]), [8, 8, 8, 6, 5, 3, 3, 2, 1, 1]);
assert.deepEqual(funnelRows([100, 250, 0]), [8, 8, 8, 8, 8, 8, 8, 4, 0, 0]);
assert.deepEqual(funnelRows([1000, 120]), [8, 8, 8, 7, 5, 4, 2, 1, 1, 1]);
assert.deepEqual([4, 5].map((n) => funnelRows(Array<number>(n).fill(10)).length), [11, 14]);
assert.deepEqual([funnelShare(1000, 120), funnelShare(10000, 3), funnelShare(0, 3), funnelShare(50, 0)], ['12%', '<1%', '', '0%']);
assert.deepEqual(stepsOf('Cart\n- Account\n\n  – Coupon\nPay'), [
  { name: 'Cart', stays: true },
  { name: 'Account', stays: false },
  { name: 'Coupon', stays: false },
  { name: 'Pay', stays: true },
]);
assert.equal(stepsOf(Array.from({ length: 20 }, (_, n) => `s${n}`).join('\n')).length, 12);
// a chart saved with three set stages and the receipt as text opens as the two lists
const old = parseProject({
  version: 2,
  cards: [{ type: 'chart', data: { funnelFirst: { value: 50, label: 'saw' }, funnelLast: { value: 5, label: 'bought' }, receiptSteps: 'Cart\n- Account' } }],
}).cards[0].data;
assert.deepEqual(old.funnelStages, [
  { label: 'saw', value: 50 },
  { label: 'signed up', value: 400 },
  { label: 'bought', value: 5 },
]);
assert.deepEqual(old.receiptItems, [
  { stays: true, name: 'Cart' },
  { stays: false, name: 'Account' },
]);
assert.ok(!('funnelFirst' in old) && !('receiptSteps' in old));

// ---- chart block ---------------------------------------------------------------------------
assert.deepEqual(
  [changeLabel(12, 48), changeLabel(2, 5), changeLabel(40, 48), changeLabel(48, 12), changeLabel(0, 7), changeLabel(5, 5)],
  ['4×', '2.5×', '+20%', '−75%', '', ''],
);
const charted = parseProject({ version: 2, cards: [{ type: 'chart', data: { chartView: 'pie', towerBefore: 'x', towerAfter: 9 } }] }).cards[0];
assert.deepEqual(charted.blocks, ['title', 'chart']);
assert.deepEqual([charted.data.chartView, charted.data.towerBefore, charted.data.towerAfter], ['dots', 12, 9]);
// a race lasts as long as its slower number, up to five seconds, and the card waits for it
assert.deepEqual([raceSeconds(4.8, 1.2), raceSeconds(1, 2.5), raceSeconds(900, 40), raceSeconds(0, 0)], [4.8, 2.5, 5, 0]);
const racing = { ...chart.defaults, chartView: 'race', race: { before: 4.8, now: 1.2, unit: 's', label: '' } };
assert.deepEqual([chart.duration(racing), chart.duration({ ...racing, chartView: 'shrink' })], [6, 3]);

// the curve's values, and the points that show them
assert.deepEqual(['$', '%', 'k', 'ms', ''].map((u) => pointLabel(2420, u)), ['$2,420', '2,420%', '2,420k', '2,420 ms', '2,420']);
assert.deepEqual([toldPoints([1, 2, 3]), toldPoints([2420, 3610, 3380, 1990, 4720, 5960]), toldPoints([96, 81, 64, 52])], [[0, 1, 2], [0, 3, 5], [0, 3]]);
const flat = monotone([0, 1, 2], [5, 5, 9]);
assert.ok([0.25, 0.5, 0.75].every((x) => flat(x) === 5), 'a level stretch stays level');

// ---- web pages in the device block ---------------------------------------------------------
assert.deepEqual(
  [pageUrl('example.com/a'), pageUrl(' localhost:3000 '), pageUrl('http://x.dev'), pageUrl(''), pageUrl('file:///etc/passwd'), pageUrl('javascript://x')],
  ['https://example.com/a', 'http://localhost:3000/', 'http://x.dev/', null, null, null],
);
assert.equal(shownAddress('https://www.example.com/pricing/?token=1#x'), 'example.com/pricing');
assert.equal(shownAddress('https://example.com/reset/0123456789abcdef0123456789'), 'example.com', 'a long path stays out');
assert.deepEqual([secondsFor(100, 100), secondsFor(500, 100), secondsFor(9000, 100)], [3, 6, 10]);
const shots = parseProject({ version: 2, cards: [{ type: 'device-mock', data: { images: ['assets/a.png'] } }] }).cards[0];
assert.deepEqual([shots.data.source, shots.data.page, shots.data.pageSeconds], ['shots', '', 4], 'an older card keeps its screenshots');
const site = { ...shots, data: { ...shots.data, source: 'site', page: 'assets/site-phone-1.jpg', pageHead: 'assets/site-phone-head-2.png' } };
assert.deepEqual([...usedAssets({ ...blankProject(), cards: [site] })].sort(), ['assets/a.png', 'assets/site-phone-1.jpg', 'assets/site-phone-head-2.png']);
assert.ok(retype(site, 'statement').hidden.includes('Website recording'));

// ---- the spell's foil is a layout -----------------------------------------------------------
const savedSpell = (data: object) => parseProject({ version: 2, cards: [{ type: 'collectible', data: { model: 'spell', ...data } }] }).cards[0].data;
for (const style of ['v', 'laminate', undefined]) {
  const now = savedSpell({ layout: 'borderless', foil: true, foilStyle: style, foilTune: { speed: 50 } });
  assert.deepEqual([now.layout, 'foil' in now, 'foilStyle' in now, 'foilTune' in now], ['borderless-foil', false, false, false]);
}
assert.equal(savedSpell({ layout: 'borderless', foil: false }).layout, 'borderless');
assert.equal(savedSpell({ layout: 'regular', foil: true }).layout, 'regular');
assert.equal(savedSpell({ layout: 'extended', foil: true }).layout, 'extended');
assert.equal(savedSpell({ layout: 'borderless-foil' }).layout, 'borderless-foil');
assert.equal(savedSpell({ model: 'creature', finish: 'foil' }).finish, 'foil');

// ---- trimming a video ----------------------------------------------------------------------
assert.deepEqual([parseTime('1:05.5'), parseTime(' 65,5 '), parseTime('12'), parseTime('a'), parseTime('')], [65.5, 65.5, 12, null, null]);
assert.deepEqual([tenthsText(12), tenthsText(134.04), tenthsText(59.96)], ['0:12.0', '2:14.0', '1:00.0']);
assert.deepEqual([trimRange(0, 0, 10), trimRange(2, 5, 10), trimRange(9.9, 0, 10), trimRange(3, 40, 10)], [{ from: 0, to: 10 }, { from: 2, to: 5 }, { from: 9.5, to: 10 }, { from: 3, to: 10 }]);
const cut = { image: 'assets/demo-1.mp4', videoIn: 12, videoOut: 50, videoFor: 'demo-1.mp4' };
assert.deepEqual(trimRequest(cut), { from: 12, to: 50 });
assert.deepEqual(trimRequest({ ...cut, image: 'media://asset/demo-1.mp4' }), { from: 12, to: 50 });
assert.deepEqual(trimRequest({ ...cut, image: 'assets/other-2.mp4' }), { from: 0, to: 0 }, 'another file starts whole');
const older = parseProject({ version: 2, cards: [{ type: 'full-image', data: { image: 'assets/demo-1.mp4' } }] }).cards[0];
assert.deepEqual([older.data.videoIn, older.data.videoOut, older.data.videoFor], [0, 0, '']);

// ---- a card stays for the sum of its blocks ------------------------------------------------
// the shortest it can be given (`hold: 0`); without a hold of its own a card rests for 6
const stayOf = (blocks: string[], data: object, card: object = { hold: 0 }): string => {
  const spec = resolveTimelineSpec(toDeckSpec(parseProject({ version: 2, cardRest: 6, cards: [{ type: 'statement', blocks, data, ...card }] })));
  const tl = buildTimeline(spec, computeLayout(9 / 16, '9:16'));
  return (tl.holdEnd[0] - tl.landing[0]).toFixed(2);
};
// 1.2 to read a short headline, 1.7 for the number, 3 for the chart, and 0.6 of rest
assert.equal(stayOf(['title', 'stat', 'chart'], { title: 'Onboarding got shorter' }), '6.50');
// the short, medium and long cards of the approved mockup
assert.equal(stayOf(['title'], { title: 'Funciona offline' }), '1.80');
assert.equal(stayOf(['title'], { title: 'Funciona offline' }, {}), '6.00');
assert.equal(stayOf(['title'], { title: 'Funciona offline' }, { hold: 8 }), '8.00');
assert.equal(stayOf(['title', 'stat', 'chart'], { title: 'Onboarding got shorter' }, {}), '6.50');
// a hold saved before cards rested 6 s is dropped on reading, one saved since is kept
assert.equal(parseProject({ version: 2, cards: [{ type: 'blank', hold: 2 }] }).cards[0].hold, undefined);
assert.equal(parseProject({ version: 2, cardRest: 6, cards: [{ type: 'blank', hold: 2 }] }).cards[0].hold, 2);
assert.equal(stayOf(['title', 'text'], { title: 'Salva antes de enviar', body: 'Cada mudança fica no aparelho e sobe quando a conexão volta.' }), '3.75');
assert.equal(
  stayOf(['title', 'text'], {
    title: 'O que aprendemos com os testes',
    body: 'As pessoas fechavam o app logo depois de editar e perdiam o trabalho. Agora cada alteração é salva na hora e um aviso discreto confirma quando tudo foi enviado.',
  }),
  '6.45',
);
assert.deepEqual(
  ['', ' — ', 'One', 'People now reach the first useful screen without creating a team first'].map((t) => readingTime(t).toFixed(2)),
  ['0.00', '0.00', '1.20', '2.10'],
);

// ---- the cover's middle color --------------------------------------------------------------
for (const preset of THEME_PRESETS) {
  const picks = MIDDLE_PICKS[preset.name];
  assert.ok(picks?.length === 5, `${preset.name} has a middle color for each card color`);
  [...picks].forEach((letter, i) => assert.notEqual('ABCDE'.indexOf(letter), i, `${preset.name}: not the card's own color`));
}
const ocean = THEME_PRESETS.find((t) => t.name === 'Ocean')!.colors;
assert.deepEqual(middleColor(ocean, 4, ''), { kind: 'auto', hex: ocean[0], letter: 'A' });
assert.deepEqual(middleColor(ocean, 4, 'C'), { kind: 'letter', hex: ocean[2], letter: 'C' });
assert.deepEqual(middleColor(ocean, 4, '#123456'), { kind: 'hex', hex: '#123456', letter: '' });
const own = ['#101010', '#c04040', '#40a060', '#4060c0', '#e0c040'];
assert.ok(autoMiddle(own, 1) !== 1 && autoMiddle(own, 1) >= 0 && autoMiddle(own, 1) < 5, 'colors of one\'s own pick another color');
const accents = (data: object): string[] => {
  const [c] = parseProject({ version: 2, cards: [{ type: 'cover', data }] }).cards;
  return [c.data.middle as string];
};
assert.deepEqual([accents({ accent: '#d8668a' }), accents({ accent: '#336699' }), accents({ accent: '#336699', middle: 'B' })], [[''], ['#336699'], ['B']]);

// ---- the wallpaper -------------------------------------------------------------------------
{
  const walled = { ...blankProject(), wallpaper: { image: 'assets/dusk-1.jpg', frame: { fit: false, zoom: 9, x: 0.2, y: 0.5 }, blur: true, amount: 0 } };
  const back = parseProject(JSON.parse(JSON.stringify(walled)));
  assert.deepEqual(back.wallpaper, { image: 'assets/dusk-1.jpg', frame: { fit: false, zoom: 4, x: 0.2, y: 0.5 }, blur: true, amount: 1 });
  assert.ok(usedAssets(back).has('assets/dusk-1.jpg'), 'the wallpaper is saved with the project');
  assert.equal(parseProject({ version: 2, cards: [], wallpaper: { image: 'https://example.com/x.png' } }).wallpaper, undefined, 'only a picture of the project');
  assert.equal(toDeckSpec(back).wallpaper, undefined, 'a missing picture leaves the color');
  assert.equal(toDeckSpec(back, (a) => a).wallpaper?.blur, 0.01);
  // sharp under the opening, blurred from the first card on, and sharp again where a loop ends
  const tl = buildTimeline(resolveTimelineSpec({ ...toDeckSpec(back), loop: true }), computeLayout(9 / 16));
  assert.deepEqual([tl.backdrop(0), tl.backdrop(tl.landing[0]), tl.backdrop(tl.duration)].map((k) => Math.round(k * 100) / 100), [0, 1, 0]);
}

// ---- the user's own themes -----------------------------------------------------------------
{
  const from = { ...blankProject(), wallpaper: { image: 'assets/dusk-1.jpg', frame: { fit: false, zoom: 2, x: 0.2, y: 0.5 }, blur: true, amount: 40 } };
  from.fonts = { ...from.fonts, size: 'L' };
  const theme = { id: 't1', name: 'Acme', ...lookOf(from) };
  assert.deepEqual(parseThemes(JSON.parse(JSON.stringify([theme, { id: 'bad', name: 'Bad', colors: ['red'] }]))), [theme]);
  const onto = blankProject();
  onto.cards = [newCard(onto, 'blank'), newCard(onto, 'blank')];
  onto.title = 'Kept';
  applyTheme(onto, theme);
  assert.ok(sameLook(lookOf(onto), theme), 'the whole look is given');
  assert.deepEqual([onto.themeId, onto.title], ['t1', 'Kept']);
  assert.equal(parseProject(JSON.parse(JSON.stringify(onto))).themeId, 't1', 'the project remembers its theme');
  onto.wallpaper!.frame.zoom = 3;
  assert.equal(theme.wallpaper!.frame.zoom, 2, 'the project has its own copy');
  assert.ok(!sameLook(lookOf(onto), theme));
  applyTheme(onto, { ...theme, wallpaper: undefined });
  assert.equal(onto.wallpaper, undefined, 'a theme without a wallpaper takes it off');
  assert.equal(freeName('Acme', [theme]), 'Acme 2');
  assert.equal(freeName('Acme 2', [theme, { ...theme, name: 'acme 2' }]), 'Acme 3');

  // on disk: the list with its pictures; a picture no theme uses is cleared away
  const home = path.join(dir, 'themes');
  assert.deepEqual(readThemes(home), { json: '[]', assets: {} });
  writeThemes(home, { json: JSON.stringify([theme]), assets: { 'assets/dusk-1.jpg': new Uint8Array([1, 2, 3]), 'assets/old-2.jpg': new Uint8Array([4]) } });
  const read = readThemes(home);
  assert.deepEqual([parseThemes(JSON.parse(read.json)), Object.keys(read.assets), [...read.assets['assets/dusk-1.jpg']]], [[theme], ['assets/dusk-1.jpg'], [1, 2, 3]]);
  assert.ok(!fs.existsSync(path.join(home, 'assets', 'old-2.jpg')));
  assert.throws(() => writeThemes(home, { json: '[]', assets: { '../out.jpg': new Uint8Array() } }));
}

// a PowerPoint slide: an editable card or a picture, either way round, and saved with the project
{
  const slide: SlideInfo = { n: 4, hidden: false, title: 'Weekly hikers', parts: [{ kind: 'list', style: 'plain', items: ['Up', 'Down', 'Flat'] }], pictures: [], otherPictures: 0, chart: true, table: false, diagram: false, embedded: false };
  assert.deepEqual(planSlide(slide), { mode: 'picture', reason: 'Has a chart', editable: true });
  const [card] = slideCards([{ slide, mode: 'picture', picture: 'assets/slide-4.png' }], { file: 'q3.pptx', format: '9:16', palettes: ['a', 'b'], position: 1 });
  assert.deepEqual([card.type, card.palette, card.data.image, card.data.line, card.slide?.note], ['image', 'b', 'assets/slide-4.png', 'Weekly hikers', 'Keeps the text. The chart is left out.']);
  const project = blankProject();
  project.cards = [{ ...card, palette: Object.keys(project.theme.palettes)[0] }];
  const back = parseProject(JSON.parse(JSON.stringify(project))).cards[0];
  assert.deepEqual(back.slide, project.cards[0].slide);
  switchSlide(back);
  assert.deepEqual([back.type, back.slide?.mode, back.data.checks], ['checklist', 'card', ['Up', 'Down', 'Flat']]);
  project.cards = [back];
  assert.ok(usedAssets(project).has('assets/slide-4.png'), 'the other way keeps its picture');
  switchSlide(back);
  assert.equal(back.data.image, 'assets/slide-4.png');
}

// ---- grid cards -----------------------------------------------------------------------------
{
  const p = blankProject();
  const [a, b] = p.cards;
  const grid = gridCard(p, [a.id, b.id]);
  p.cards.push(grid);
  assert.ok(canMerge([a, b]) && !canMerge([a]) && !canMerge([a, grid]));
  const spec = cardSpec(p, grid).data as { linked: { data: { title?: string } }[]; gapColor: string };
  assert.equal(spec.linked.length, 2);
  assert.equal(spec.gapColor, '#1d1c1a');
  // an edit of a card shows on the grid
  a.data.title = 'Changed';
  assert.equal((cardSpec(p, grid).data as typeof spec).linked[0].data.title, 'Changed');
  assert.deepEqual(emptiedGrids(p, new Set([a.id])), []);
  assert.deepEqual(emptiedGrids(p, new Set([a.id, b.id])), [grid.id]);
  // a deleted card leaves the grid, and comes back with it
  p.cards = p.cards.filter((c) => c.id !== a.id);
  assert.deepEqual(linkedCards(p, grid).map((c) => c.id), [b.id]);
  const saved = parseProject(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(saved.cards.at(-1)!.data.cells, [a.id, b.id]);
  assert.equal(saved.cards.at(-1)!.type, 'grid');
}

// ---- poster cards and colors from a picture -------------------------------------------------
{
  const p = blankProject();
  const names = Object.keys(p.theme.palettes);
  const card = { ...newCard(p, 'poster'), palette: names[2] };
  p.cards.push(card);
  // the band takes the color after the card's until one is chosen
  assert.equal(bandOf(p, card), names[3]);
  card.data.bottomColor = names[0];
  assert.equal(bandOf(p, card), names[0]);
  card.data.bottomColor = 'gone';
  assert.equal(bandOf(p, card), names[3]);
  assert.deepEqual((cardSpec(p, card).data as { band: unknown }).band, p.theme.palettes[names[3]]);
  assert.equal(parseProject(JSON.parse(JSON.stringify(p))).cards.at(-1)!.type, 'poster');
  assert.equal(parseProject(JSON.parse(JSON.stringify(p))).cards.at(-1)!.data.lettering, 'condensed');

  const pixels = (...parts: [string, number][]): Uint8ClampedArray =>
    new Uint8ClampedArray(parts.flatMap(([hex, n]) => Array.from({ length: n }, () => [...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), 255]).flat()));
  const colors = paletteFromPixels(pixels(['#fbf6e8', 50], ['#ff5f3c', 300], ['#171426', 120], ['#3458d5', 80]))!;
  assert.equal(colors.length, 5);
  assert.equal(colors[0], '#fbf6e8', 'a light color is the page');
  assert.ok(colors.includes('#ff5f3c') && colors.includes('#171426') && colors.includes('#3458d5'));
  assert.equal(paletteFromPixels(new Uint8ClampedArray(400)), null, 'nothing to see, no colors');
}

console.log('project io + schema + retype + timeline + theme: ok');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
