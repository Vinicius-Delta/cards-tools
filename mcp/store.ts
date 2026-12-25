/**
 * The projects the server may touch, and how it writes one: only inside the chosen folder (and the
 * project the app had open last), only during a turn it holds, only over the version that was read,
 * and with a copy of what was there before.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  ackPath,
  agentsFolder,
  appData,
  BEAT_MS,
  heldLock,
  IDLE_MS,
  lockPath,
  PRESENCE_MS,
  readJson,
  remove,
  takenPath,
  writeJson,
  type Ack,
  type Lock,
  type Presence,
} from '../electron/agent-files';
import { isProjectFile, PROJECT_EXT, readProjectFile, workDirFor, writeProjectFile } from '../electron/project-file';
import { readProject, writeProject } from '../electron/project-io';
import { parseProject, usedAssets, type Project } from '../src/project/schema';
import { isVideoName } from '../src/project/media';

/** Copies kept of each project, from before each change. */
const BACKUPS = 10;
/** How long the app has to save the user's changes and step back. */
const ACK_MS = 8000;

/** A refusal the agent is told in words. */
export class Refusal extends Error {}

const TOOK = 'The user took this project back to edit it. Do not change it until they say you may continue.';

export interface Loaded {
  project: Project;
  revision: string;
  assets: Record<string, Uint8Array>;
  videos: string[];
  /** Where the videos of a project file are unpacked. */
  work: string;
}

interface Turn {
  token: string;
  beat: NodeJS.Timeout;
  lastCall: number;
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const hash = (text: string): string => crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);

/** Two paths to the same file, also where letter case does not count. */
const same = (a: string, b: string): boolean => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b);
const real = (p: string): string => {
  try {
    return fs.realpathSync.native(p);
  } catch {
    // not there yet: what exists of it, followed
    const up = path.dirname(p);
    return up === p ? p : path.join(real(up), path.basename(p));
  }
};
const within = (folder: string, p: string): boolean => {
  const rel = path.relative(folder, p);
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
};
const isProject = (p: string): boolean => (isProjectFile(p) ? fs.existsSync(p) && fs.statSync(p).isFile() : fs.existsSync(path.join(p, 'project.json')));

/** Into a project folder, under its final name only once it is whole. A name carries its content. */
const copyVideo = (from: string, to: string): void => {
  if (fs.existsSync(to) && fs.statSync(to).size === fs.statSync(from).size) return;
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, `${to}.part`);
  fs.renameSync(`${to}.part`, to);
};

export class Store {
  readonly data = appData();
  private readonly turns = new Map<string, Turn>();
  private readonly queues = new Map<string, Promise<unknown>>();

  private presence(): Presence | null {
    return readJson<Presence>(path.join(this.data, 'open.json'));
  }

  /** The folder the agent may work in: CARDS_DIR, else the one chosen in the app, else `Cards` in Documents. */
  folder(): string {
    if (process.env.CARDS_DIR) return path.resolve(process.env.CARDS_DIR);
    return agentsFolder(this.data, this.presence()?.documents);
  }

  lastProject(): string | null {
    const last = readJson<{ lastProject?: string }>(path.join(this.data, 'state.json'))?.lastProject;
    return last && isProject(last) ? last : null;
  }

  /** Whether the app has this project open right now. */
  openInApp(project: string): boolean {
    const p = this.presence();
    return !!p?.project && Date.now() - p.beat < PRESENCE_MS * 3 && same(real(p.project), real(project));
  }

  /** The projects in the folder, and the last one the app had open wherever it is. */
  list(): string[] {
    const folder = this.folder();
    const found: string[] = [];
    for (const e of fs.existsSync(folder) ? fs.readdirSync(folder, { withFileTypes: true }) : []) {
      const full = path.join(folder, e.name);
      if ((e.isFile() && isProjectFile(e.name)) || (e.isDirectory() && isProject(full))) found.push(full);
    }
    const last = this.lastProject();
    if (last && !found.some((f) => same(real(f), real(last)))) found.unshift(last);
    return found;
  }

  /** `given` as a project the agent may read and change; anything else is refused. */
  allowed(given: string): string {
    let p = path.resolve(this.folder(), given);
    if (path.basename(p) === 'project.json') p = path.dirname(p);
    if (!isProject(p)) throw new Refusal(`There is no project at ${p}. Use list_projects.`);
    const at = real(p);
    const last = this.lastProject();
    if (within(real(this.folder()), at) || (last && same(real(last), at))) return at;
    throw new Refusal(`${p} is outside the folder you may work in (${this.folder()}) and is not the project the app opened last.`);
  }

  async load(project: string): Promise<Loaded> {
    const work = isProjectFile(project) ? workDirFor(path.join(this.data, 'projects'), project) : project;
    const raw = isProjectFile(project) ? await readProjectFile(project, work) : readProject(project);
    return { project: parseProject(JSON.parse(raw.json)), revision: hash(raw.json), assets: raw.assets, videos: raw.videos, work };
  }

  /** A new project file in the folder, under a name no file has. */
  async create(name: string, project: Project): Promise<string> {
    const folder = this.folder();
    fs.mkdirSync(folder, { recursive: true });
    const base = name.replace(/[^\p{L}\p{N} _.-]+/gu, '').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60) || 'project';
    let file = path.join(folder, `${base}.${PROJECT_EXT}`);
    for (let n = 2; fs.existsSync(file); n++) file = path.join(folder, `${base} ${n}.${PROJECT_EXT}`);
    await writeProjectFile(file, JSON.stringify(project, null, 2), {}, [], `${file}.agent-${process.pid}.tmp`);
    return file;
  }

  /** Any call about a project keeps its turn alive. */
  touch(project: string): void {
    const turn = this.turns.get(project);
    if (turn) turn.lastCall = Date.now();
  }

  /**
   * Takes the project's turn, or keeps the one held: the lock file, then, with the app open on it, the
   * app's word that it has saved what the user typed and is now only looking.
   */
  private async begin(project: string, agent: string): Promise<void> {
    if (fs.existsSync(takenPath(project))) throw new Refusal(TOOK);
    const held = this.turns.get(project);
    const lock = readJson<Lock>(lockPath(project));
    if (held && lock?.token === held.token && lock.state === 'editing') {
      held.lastCall = Date.now();
      return;
    }
    if (held) this.drop(project);
    if (heldLock(project)) throw new Refusal('Another agent is editing this project. Try again when it has finished.');
    const token = crypto.randomUUID();
    const revision = (await this.load(project)).revision;
    remove(lockPath(project));
    remove(ackPath(project));
    try {
      fs.writeFileSync(lockPath(project), JSON.stringify({ token, agent, state: 'editing', beat: Date.now(), revision } satisfies Lock), { flag: 'wx' });
    } catch {
      throw new Refusal('Another agent has just started on this project. Try again when it has finished.');
    }
    const beat = setInterval(() => this.beat(project), BEAT_MS);
    beat.unref();
    this.turns.set(project, { token, beat, lastCall: Date.now() });
    if (!this.openInApp(project)) return;
    for (const until = Date.now() + ACK_MS; Date.now() < until; await wait(100)) {
      const ack = readJson<Ack>(ackPath(project));
      if (ack?.token === token) {
        if (ack.ok) return;
        this.release(project);
        throw new Refusal('The app could not save the changes the user had made, so nothing was changed. Ask the user to look at the app.');
      }
      if (fs.existsSync(takenPath(project))) break;
    }
    const took = fs.existsSync(takenPath(project));
    this.release(project);
    throw new Refusal(took ? TOOK : 'The app has this project open and did not answer, so nothing was changed. Ask the user to look at the app.');
  }

  private beat(project: string): void {
    const turn = this.turns.get(project);
    if (!turn) return;
    const lock = readJson<Lock>(lockPath(project));
    if (fs.existsSync(takenPath(project)) || (lock && lock.token !== turn.token)) return this.drop(project);
    if (!lock) return;
    if (Date.now() - turn.lastCall > IDLE_MS) return this.end(project, 'idle');
    writeJson(lockPath(project), { ...lock, beat: Date.now() });
  }

  /** Forgets the turn; the lock file is someone else's business now. */
  private drop(project: string): void {
    const turn = this.turns.get(project);
    if (turn) clearInterval(turn.beat);
    this.turns.delete(project);
  }

  /** Gives the turn up leaving no trace (nothing was changed). */
  private release(project: string): void {
    const turn = this.turns.get(project);
    this.drop(project);
    if (turn && readJson<Lock>(lockPath(project))?.token === turn.token) remove(lockPath(project));
    remove(ackPath(project));
  }

  /** Ends the turn, telling the app how: finished, or gone quiet. Without the app, nothing is left. */
  end(project: string, how: 'done' | 'idle'): void {
    const turn = this.turns.get(project);
    if (!turn) return;
    const lock = readJson<Lock>(lockPath(project));
    if (!lock || lock.token !== turn.token || !this.openInApp(project)) return this.release(project);
    this.drop(project);
    writeJson(lockPath(project), { ...lock, state: how, beat: Date.now() });
  }

  endAll(how: 'done' | 'idle'): void {
    for (const project of [...this.turns.keys()]) this.end(project, how);
  }

  /**
   * One change: `mutate` gets the project as it is on disk, if that is still the version `revision`
   * names, and returns the card to point at. New pictures go into `assets` as bytes and new videos into
   * `videos` as the file to copy. The result is checked, the old file copied aside, and the new one put
   * in its place.
   */
  change(
    project: string,
    agent: string,
    revision: string,
    mutate: (draft: Project, loaded: Loaded, assets: Record<string, Uint8Array>, videos: Record<string, string>) => string | undefined,
  ): Promise<{ revision: string; project: Project }> {
    const run = (this.queues.get(project) ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        await this.begin(project, agent);
        const loaded = await this.load(project);
        if (loaded.revision !== revision) throw new Refusal(`The project changed since you read it. Read it again with read_project (it is now at revision ${loaded.revision}).`);
        const draft = structuredClone(loaded.project);
        const added: Record<string, Uint8Array> = {};
        const videos: Record<string, string> = {};
        const changed = mutate(draft, loaded, added, videos);
        // what cannot be opened again is never written
        const next = parseProject(JSON.parse(JSON.stringify(draft)));
        const json = JSON.stringify(next, null, 2);
        this.backup(project);
        if (fs.existsSync(takenPath(project))) throw new Refusal(TOOK);
        await this.write(project, json, loaded, added, videos, next);
        const out = hash(json);
        const lock = readJson<Lock>(lockPath(project));
        if (lock && lock.token === this.turns.get(project)?.token) {
          const at = next.cards.findIndex((c) => c.id === changed);
          const data = next.cards[at]?.data;
          const title = String(data?.title || data?.name || '');
          writeJson(lockPath(project), { ...lock, beat: Date.now(), revision: out, changed: at < 0 ? lock.changed : { id: changed!, number: at + 1, title } } satisfies Lock);
        }
        return { revision: out, project: next };
      });
    this.queues.set(project, run);
    return run;
  }

  private async write(project: string, json: string, loaded: Loaded, added: Record<string, Uint8Array>, clips: Record<string, string>, next: Project): Promise<void> {
    const tmp = `agent-${process.pid}.tmp`;
    const put = async (): Promise<void> => {
      if (!isProjectFile(project)) {
        for (const [name, from] of Object.entries(clips)) copyVideo(from, path.join(project, name));
        return writeProject(project, json, added, path.join(project, `project.json.${tmp}`));
      }
      const used = usedAssets(next);
      const all = { ...loaded.assets, ...added };
      const pictures = Object.fromEntries(Object.entries(all).filter(([name]) => used.has(name)));
      const videos = [...new Set([...loaded.videos, ...Object.keys(clips)])]
        .filter((v) => used.has(v) && isVideoName(v))
        .map((name) => ({ name, path: clips[name] ?? path.join(loaded.work, name) }));
      await writeProjectFile(project, json, pictures, videos, `${project}.${tmp}`);
    };
    // OneDrive and antivirus programs hold files for a moment
    for (let n = 0; ; n++) {
      try {
        return await put();
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (n >= 4 || (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES')) throw err;
        await wait(250 * (n + 1));
      }
    }
  }

  private backup(project: string): void {
    const file = isProjectFile(project) ? project : path.join(project, 'project.json');
    const dir = path.join(this.data, 'agent-backups', `${path.basename(project)}-${hash(project)}`);
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(file, path.join(dir, `${stamp}${path.extname(file)}`));
    for (const old of fs.readdirSync(dir).sort().slice(0, -BACKUPS)) remove(path.join(dir, old));
  }
}
