/** The MCP server, driven as an agent would, with a stand-in for the app. Run: npm run test:mcp */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { ackPath, connectedAgents, connectedDir, lockPath, settingsPath, takenPath, type Lock } from '../electron/agent-files';
import { readProjectFile } from '../electron/project-file';
import { writeProject } from '../electron/project-io';

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'cards-mcp-')));
const folder = path.join(root, 'Cards');
const data = path.join(root, 'data');
fs.mkdirSync(data, { recursive: true });

const child = spawn(process.execPath, ['dist-electron/mcp.cjs'], { env: { ...process.env, CARDS_DIR: folder, CARDS_APP_DATA: data }, stdio: ['pipe', 'pipe', 'inherit'] });
const waiting = new Map<number, (m: any) => void>();
createInterface({ input: child.stdout }).on('line', (line) => {
  const m = JSON.parse(line); // anything else on stdout would break a client
  waiting.get(m.id)?.(m);
});
let id = 0;
const rpc = (method: string, params: unknown): Promise<any> =>
  new Promise((resolve, reject) => {
    const n = ++id;
    const late = setTimeout(() => reject(new Error(`no answer to ${method}`)), 20_000);
    waiting.set(n, (m) => (clearTimeout(late), m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: n, method, params })}\n`);
  });
const call = async (name: string, args: object = {}): Promise<{ ok: boolean; out: any }> => {
  const r = await rpc('tools/call', { name, arguments: args });
  const text = r.content[0].text as string;
  return r.isError ? { ok: false, out: text } : { ok: true, out: JSON.parse(text) };
};
const must = async (name: string, args: object = {}): Promise<any> => {
  const r = await call(name, args);
  assert.ok(r.ok, `${name}: ${r.out}`);
  return r.out;
};
const refused = async (name: string, args: object, why: RegExp): Promise<void> => {
  const r = await call(name, args);
  assert.ok(!r.ok && why.test(String(r.out)), `${name} should refuse (${why}), got ${JSON.stringify(r.out)}`);
};

try {
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '1' } });
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  // while it runs, the app can show who is connected
  for (let i = 0; i < 40 && connectedAgents(data)[0] !== 'Claude Code'; i++) await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(connectedAgents(data), ['Claude Code']);
  const tools = (await rpc('tools/list', {})).tools.map((t: { name: string }) => t.name);
  assert.deepEqual(tools.sort(), ['add_cards', 'add_image', 'add_video', 'create_project', 'describe_cards', 'export_images', 'export_video', 'finish_editing', 'import_pdf', 'import_pptx', 'list_projects', 'move_card', 'preview_cards', 'read_project', 'remove_card', 'update_card', 'update_project']);
  assert.ok((await must('describe_cards')).cards.blocks.length > 8);

  // a new project, then cards into it
  const made = await must('create_project', { name: 'Orbit: a test!' });
  const file = made.project as string;
  assert.equal(path.dirname(file), folder);
  assert.equal(made.cards.length, 0);
  assert.equal((await must('create_project', { name: 'Orbit: a test!' })).project, path.join(folder, 'Orbit a test 2.cards'));
  assert.equal((await must('create_project', { name: 'From outline', template: 'Case study' })).cards.length, 4);

  let { revision } = made;
  const added = await must('add_cards', { project: file, revision, cards: [{ data: { title: 'One', body: 'First.' } }, { blocks: ['title', 'checklist'], data: { title: 'Two', checks: ['a', 'b'] }, color: 'D' }, { type: 'cover', data: { title: 'Three' } }] });
  assert.equal(added.added.length, 3);
  assert.deepEqual(added.added.map((c: any) => c.color), ['A', 'D', 'C']);
  assert.ok(!fs.existsSync(lockPath(file)) || (JSON.parse(fs.readFileSync(lockPath(file), 'utf8')) as Lock).state === 'editing');
  await refused('add_cards', { project: file, revision, cards: [{}] }, /changed since you read it/);
  revision = added.revision;
  await refused('update_card', { project: file, revision, card: 1, data: { nope: 1 } }, /has no "nope"/);
  await refused('update_card', { project: file, revision, card: 1, data: { title: 5 } }, /must be text/);
  await refused('update_card', { project: file, revision, card: 9, data: {} }, /no card 9/);
  await refused('add_cards', { project: file, revision, cards: [{ blocks: ['chart', 'image'] }] }, /only one of them large/);
  revision = (await must('update_card', { project: file, revision, card: added.added[0].id, data: { title: 'One, better' }, caption: { kicker: 'K', line: 'L' } })).revision;
  revision = (await must('move_card', { project: file, revision, card: 3, position: 1 })).revision;
  revision = (await must('remove_card', { project: file, revision, cards: [3] })).revision;
  revision = (await must('update_project', { project: file, revision, theme: 'midnight', format: '16:9', header: { footer: 'agent' }, intro: { headline: 'Hello' } })).revision;

  // a picture: copied in, never pointed at
  const png = path.join(root, 'dot.png');
  fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpRGgAAAABJRU5ErkJggg==', 'base64'));
  const pictured = await must('add_cards', { project: file, revision, cards: [{ type: 'full-image' }] });
  revision = pictured.revision;
  await refused('update_card', { project: file, revision, card: pictured.added[0].id, data: { image: 'https://example.com/x.png' } }, /add_image/);
  await refused('add_image', { project: file, revision, card: 1, file: '/etc/hostname' }, /full path of a png/);
  const put = await must('add_image', { project: file, revision, card: pictured.added[0].id, file: png });
  revision = put.revision;
  // an icon grid: ready icons by name, and a picture in the place of one
  const gridded = await must('add_cards', { project: file, revision, cards: [{ blocks: ['title', 'icongrid'], data: { title: 'The stack', icons: [{ icon: 'atom', label: 'React' }, { label: 'CSS' }] } }] });
  revision = gridded.revision;
  const grid = gridded.added[0].id;
  await refused('update_card', { project: file, revision, card: grid, data: { icons: [{ icon: 'nope', label: 'x' }] } }, /must be one of/);
  await refused('update_card', { project: file, revision, card: grid, data: { icons: Array.from({ length: 10 }, () => ({ label: 'x' })) } }, /at most 9/);
  await refused('add_image', { project: file, revision, card: grid, file: png, field: 'icons.5' }, /holds at most 9/);
  const own = await must('add_image', { project: file, revision, card: grid, file: png, field: 'icons.1' });
  revision = (await must('add_image', { project: file, revision: own.revision, card: grid, file: png, field: 'icons.3' })).revision;
  const rows = (await must('read_project', { project: file })).cards.at(-1).data.icons;
  assert.deepEqual(rows.map((r: { icon: string; image: string; label: string }) => [r.icon, r.image, r.label]), [['', own.picture, 'React'], ['', '', 'CSS'], ['', own.picture, '']]);
  revision = (await must('remove_card', { project: file, revision, cards: [grid] })).revision;

  // a grid card shows other cards by their ids, loses the deleted ones and goes with the last
  const pair = await must('add_cards', { project: file, revision, cards: [{ data: { title: 'Left' } }, { data: { title: 'Right' } }] });
  const [left, right] = pair.added.map((c: { id: string }) => c.id);
  await refused('add_cards', { project: file, revision: pair.revision, cards: [{ type: 'grid' }] }, /needs data.cells/);
  await refused('add_cards', { project: file, revision: pair.revision, cards: [{ type: 'grid', data: { cells: [left, 'nothing'] } }] }, /no card nothing/);
  const merged = await must('add_cards', { project: file, revision: pair.revision, cards: [{ type: 'grid', data: { cells: [left, right], gap: 'B', line: 'Both' } }] });
  const both = merged.added[0];
  assert.deepEqual([both.data.cells, both.data.gap, both.data.line], [[left, right], 'B', 'Both']);
  await refused('add_cards', { project: file, revision: merged.revision, cards: [{ type: 'grid', data: { cells: [both.id, left] } }] }, /cannot show another grid/);
  revision = (await must('remove_card', { project: file, revision: merged.revision, cards: [left] })).revision;
  assert.deepEqual((await must('read_project', { project: file })).cards.at(-1).data.cells, [right]);
  revision = (await must('remove_card', { project: file, revision, cards: [right] })).revision;
  assert.ok(!(await must('read_project', { project: file })).cards.some((c: { id: string }) => c.id === both.id), 'an emptied grid card goes too');

  const saved = await readProjectFile(file, path.join(root, 'work'));
  assert.ok(saved.assets[put.picture], 'the picture is inside the project file');
  const project = JSON.parse(saved.json);
  assert.deepEqual([project.cards.length, project.format, project.header.footer, project.intro.headline], [3, '16:9', 'agent', 'Hello']);
  assert.equal(project.cards[1].data.title, 'One, better');
  const copies = fs.readdirSync(path.join(data, 'agent-backups'), { recursive: true }).filter((f) => String(f).endsWith('.cards'));
  assert.ok(copies.length >= 5 && copies.length <= 10, `backups: ${copies.length}`);

  // a video: copied into the project file, only on a card that plays one, and kept by later changes
  const clip = path.join(root, 'Clip one.mp4');
  const ffmpeg = createRequire(import.meta.url)('ffmpeg-static') as string;
  const made2 = spawnSync(ffmpeg, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x284:rate=10:duration=2', '-pix_fmt', 'yuv420p', clip]);
  assert.equal(made2.status, 0, String(made2.stderr));
  const full = pictured.added[0].id;
  await refused('add_video', { project: file, revision, card: 1, file: clip }, /full-image/);
  await refused('add_video', { project: file, revision, card: full, file: png }, /full path of an mp4/);
  await refused('add_video', { project: file, revision, card: full, file: clip, from: 1.8 }, /leave at least/);
  const clipped = await must('add_video', { project: file, revision, card: full, file: clip, from: 0.5, screen: 'fit' });
  revision = clipped.revision;
  assert.match(clipped.video.name, /^assets\/clip-one-[0-9a-f]{8}\.mp4$/);
  assert.deepEqual([clipped.video.width, clipped.video.height, clipped.video.sound, clipped.video.converted], [160, 284, false, false]);
  const { data: d } = clipped.card;
  assert.deepEqual([d.image, d.videoIn, d.videoOut, d.videoFor, d.videoFit], [clipped.video.name, 0.5, 0, clipped.video.name.slice(7), 'fit']);
  revision = (await must('update_card', { project: file, revision, card: full, data: { videoOut: 1.5 } })).revision;
  assert.deepEqual((await readProjectFile(file, path.join(root, 'work2'))).videos, [clipped.video.name]);
  assert.equal(fs.statSync(path.join(root, 'work2', clipped.video.name)).size, fs.statSync(clip).size);
  // the same in a project kept as a folder
  const asFolder = path.join(folder, 'As a folder');
  const opened = await readProjectFile(file, path.join(root, 'work3'));
  writeProject(asFolder, opened.json, {});
  const before = await must('read_project', { project: asFolder });
  await must('add_video', { project: asFolder, revision: before.revision, card: full, file: clip });
  assert.equal(fs.statSync(path.join(asFolder, clipped.video.name)).size, fs.statSync(clip).size);
  await must('finish_editing', { project: asFolder });

  // pictures need the app and a screen: here only what is refused before drawing
  await refused('preview_cards', { project: file, cards: [99] }, /no card 99/);
  await refused('export_images', { project: file }, /for 4:5 projects/);
  revision = (await must('update_project', { project: file, revision, format: '4:5' })).revision;
  assert.equal((await must('read_project', { project: file })).format, '4:5');
  revision = (await must('update_project', { project: file, revision, format: '16:9' })).revision;

  // outside the folder: refused, unless it is what the app opened last
  const outside = path.join(root, 'elsewhere.cards');
  fs.copyFileSync(file, outside);
  await refused('read_project', { project: outside }, /outside the folder/);
  await refused('read_project', { project: '../elsewhere.cards' }, /outside the folder/);
  fs.writeFileSync(path.join(data, 'state.json'), JSON.stringify({ lastProject: outside }));
  assert.equal((await must('read_project', { project: outside })).cards.length, 3);
  assert.ok((await must('list_projects')).projects.some((p: any) => p.project === outside));

  // the app has it open: the agent waits for its word
  await must('finish_editing', { project: file });
  assert.ok(!fs.existsSync(lockPath(file)), 'with the app closed, nothing is left behind');
  const presence = (): void => fs.writeFileSync(path.join(data, 'open.json'), JSON.stringify({ project: file, beat: Date.now(), documents: root }));
  presence();
  let answer = true;
  const app = setInterval(() => {
    presence();
    if (!fs.existsSync(lockPath(file))) return;
    const lock = JSON.parse(fs.readFileSync(lockPath(file), 'utf8')) as Lock;
    if (lock.state === 'editing') fs.writeFileSync(ackPath(file), JSON.stringify({ token: lock.token, ok: answer }));
  }, 100);
  try {
    answer = false;
    await refused('update_card', { project: file, revision, card: 1, data: { title: 'no' } }, /could not save/);
    answer = true;
    revision = (await must('update_card', { project: file, revision, card: 2, data: { title: 'With the app watching' } })).revision;
    const lock = JSON.parse(fs.readFileSync(lockPath(file), 'utf8')) as Lock;
    assert.deepEqual([lock.agent, lock.state, lock.changed?.number, lock.changed?.title, lock.revision], ['Claude', 'editing', 2, 'With the app watching', revision]);
    await must('finish_editing', { project: file });
    assert.equal((JSON.parse(fs.readFileSync(lockPath(file), 'utf8')) as Lock).state, 'done');
    // the user takes over
    revision = (await must('update_card', { project: file, revision, card: 2, data: { title: 'Again' } })).revision;
    fs.writeFileSync(takenPath(file), '{}');
    await refused('update_card', { project: file, revision, card: 2, data: { title: 'no' } }, /took this project back/);
    fs.rmSync(takenPath(file));
    revision = (await must('update_card', { project: file, revision, card: 2, data: { title: 'Back' } })).revision;
    // a poster, in a project of its own: its two colors go by letter
    const other = await must('create_project', { name: 'Poster' });
    const posted = await must('add_cards', { project: other.project, revision: other.revision, cards: [{ type: 'poster', data: { title: 'Big\nnews', lettering: 'chunky', topColor: 'C', bottomColor: 'D' } }, { type: 'full-image', data: { clean: true } }] });
    const [sheet, clean] = (await must('read_project', { project: other.project })).cards.slice(-2);
    assert.deepEqual([sheet.type, sheet.data.topColor, sheet.data.bottomColor, sheet.data.lettering, clean.data.clean], ['poster', 'C', 'D', 'chunky', true]);
    await refused('add_cards', { project: other.project, revision: posted.revision, cards: [{ type: 'poster', data: { bottomColor: 'Z' } }] }, /./);
    await refused('update_project', { project: other.project, revision: posted.revision, colorsFrom: 'assets/none.png' }, /colorsFrom takes a picture/);
    await must('finish_editing', { project: other.project });

    // the agent's program closing says so
    child.stdin.end();
    await new Promise((r) => child.on('exit', r));
    assert.equal((JSON.parse(fs.readFileSync(lockPath(file), 'utf8')) as Lock).state, 'idle');
    assert.deepEqual([connectedAgents(data), fs.readdirSync(connectedDir(data))], [[], []]);
  } finally {
    clearInterval(app);
  }

  // without CARDS_DIR: the folder chosen in the app, else Cards in Documents
  const chosen = path.join(root, 'Client decks');
  const env: NodeJS.ProcessEnv = { ...process.env, CARDS_APP_DATA: data };
  delete env.CARDS_DIR;
  const folderNow = async (): Promise<string> => {
    const program = spawn(process.execPath, ['dist-electron/mcp.cjs'], { env, stdio: ['pipe', 'pipe', 'inherit'] });
    const reply = new Promise<any>((resolve) => createInterface({ input: program.stdout }).on('line', (line) => JSON.parse(line).id === 2 && resolve(JSON.parse(line))));
    program.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'other', version: '1' } } })}\n`);
    program.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_projects', arguments: {} } })}\n`);
    const listed = JSON.parse((await reply).result.content[0].text) as { folder: string };
    program.stdin.end();
    await new Promise((r) => program.on('exit', r));
    return listed.folder;
  };
  fs.rmSync(path.join(data, 'open.json'), { force: true });
  fs.writeFileSync(settingsPath(data), JSON.stringify({ documents: root }));
  assert.equal(await folderNow(), folder);
  fs.writeFileSync(settingsPath(data), JSON.stringify({ documents: root, folder: chosen }));
  assert.equal(await folderNow(), chosen);
  console.log('mcp server: ok');
} finally {
  child.kill();
  fs.rmSync(root, { recursive: true, force: true });
}
