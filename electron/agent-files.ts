/**
 * The files through which the app and an agent's server take turns on one project. Both only ever read
 * and write these; neither talks to the other directly.
 *
 *   <project>.lock         the agent is editing (kept fresh by its server)
 *   <project>.lock.ack     the app has saved its own changes and is now only looking
 *   <project>.lock.taken   the user took the project back
 *   <app data>/open.json   which project the app has open
 *   <app data>/agents.json the folder chosen for agents
 *   <app data>/agents/     one file for each agent server that is running
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isProjectFile } from './project-file';

/** How often the server renews its lock, and how old a lock may get before it counts for nothing. */
export const BEAT_MS = 3000;
export const STALE_MS = 10_000;
/** An agent that asks for nothing this long has stopped editing. */
export const IDLE_MS = 60_000;
/** How often the app says which project it has open. */
export const PRESENCE_MS = 2000;

export interface Lock {
  /** Tells one turn of editing from the next. */
  token: string;
  /** Who is editing, as shown to the user. */
  agent: string;
  state: 'editing' | 'done' | 'idle';
  beat: number;
  /** The project as last written, so that the app knows when to read it again. */
  revision: string;
  /** The card last added or changed. */
  changed?: { id: string; number: number; title: string };
}

export interface Ack {
  token: string;
  /** False: the app could not save what the user had typed, so the agent must not write. */
  ok: boolean;
}

export interface Presence {
  project: string | null;
  beat: number;
  /** The user's Documents folder, which may not be the obvious one (OneDrive). */
  documents: string;
}

export const lockPath = (project: string): string => (isProjectFile(project) ? `${project}.lock` : path.join(project, 'project.lock'));
export const ackPath = (project: string): string => `${lockPath(project)}.ack`;
export const takenPath = (project: string): string => `${lockPath(project)}.taken`;

/** The app's data folder (Electron's `userData` for this package), for a program that is not the app. */
export function appData(): string {
  if (process.env.CARDS_APP_DATA) return path.resolve(process.env.CARDS_APP_DATA);
  const home = os.homedir();
  if (process.platform === 'win32') return path.join(process.env.APPDATA ?? path.join(home, 'AppData', 'Roaming'), 'cards');
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'cards');
  return path.join(process.env.XDG_CONFIG_HOME ?? path.join(home, '.config'), 'cards');
}

export function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

/** Written whole or not at all: the other side reads at any moment. */
export function writeJson(file: string, value: unknown): void {
  const tmp = `${file}.${process.pid}.part`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  try {
    fs.renameSync(tmp, file);
  } catch {
    // Windows refuses while the other side has it open
    fs.writeFileSync(file, JSON.stringify(value));
    fs.rmSync(tmp, { force: true });
  }
}

export const remove = (file: string): void => {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    /* gone or held for a moment: it goes stale on its own */
  }
};

/** The lock that holds the project now, if an agent's turn is on. */
export function heldLock(project: string): Lock | null {
  const lock = readJson<Lock>(lockPath(project));
  return lock?.state === 'editing' && Date.now() - lock.beat < STALE_MS ? lock : null;
}

// ---- the folder for agents ------------------------------------------------------------------------

export interface AgentSettings {
  /** The folder the user chose; absent: `Cards` in Documents. */
  folder?: string;
  /** The user's Documents folder as the app knows it (OneDrive may have moved it). */
  documents?: string;
}

export const settingsPath = (data: string): string => path.join(data, 'agents.json');
export const readSettings = (data: string): AgentSettings => readJson<AgentSettings>(settingsPath(data)) ?? {};

export const defaultFolder = (data: string, documents?: string): string => path.join(documents || readSettings(data).documents || path.join(os.homedir(), 'Documents'), 'Cards');
/** Where agents may create and edit projects. */
export const agentsFolder = (data: string, documents?: string): string => readSettings(data).folder || defaultFolder(data, documents);

// ---- the agents that are connected -----------------------------------------------------------------

export interface Connected {
  name: string;
  beat: number;
}

export const connectedDir = (data: string): string => path.join(data, 'agents');

/** The names of the agents whose server is running now. */
export function connectedAgents(data: string): string[] {
  let files: string[] = [];
  try {
    files = fs.readdirSync(connectedDir(data)).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  return files.sort().flatMap((f) => {
    const file = path.join(connectedDir(data), f);
    const c = readJson<Connected>(file);
    if (c && Date.now() - c.beat < PRESENCE_MS * 3) return [c.name];
    // left by a server that was killed
    if (c && Date.now() - c.beat > 60_000) remove(file);
    return [];
  });
}

