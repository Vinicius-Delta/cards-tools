/**
 * The app's side of taking turns with an agent's server: it says which project is open, watches that
 * project's lock, steps back when an agent is editing and takes the project back when the user asks.
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  ackPath,
  agentsFolder,
  connectedAgents,
  defaultFolder,
  heldLock,
  lockPath,
  PRESENCE_MS,
  readJson,
  readSettings,
  remove,
  settingsPath,
  takenPath,
  writeJson,
  type Ack,
  type Lock,
  type Presence,
} from './agent-files';
import type { AgentEvent, AgentsInfo } from '../src/renderer/api';

const POLL_MS = 300;

export class AgentWatch {
  private project: string | null = null;
  private last = '';
  private status: AgentEvent['status'] = 'free';
  private told = '';
  private readonly timers: NodeJS.Timeout[];

  constructor(
    private readonly data: string,
    private readonly documents: string,
    private readonly send: (event: AgentEvent) => void,
    private readonly sendInfo: (info: AgentsInfo) => void,
    /** The MCP server's program, for the instructions on connecting an agent. */
    private readonly server: string,
  ) {
    // an agent's server can run with the app closed: it has to find the right Documents then too
    this.settings({ documents });
    this.timers = [setInterval(() => this.poll(), POLL_MS), setInterval(() => this.present(), PRESENCE_MS), setInterval(() => this.tell(), 1000)];
    this.present();
  }

  info(): AgentsInfo {
    const fallback = defaultFolder(this.data, this.documents);
    const folder = agentsFolder(this.data, this.documents);
    return { folder, isDefault: folder === fallback, server: this.server, connected: connectedAgents(this.data) };
  }

  /** Chooses the folder agents work in; null goes back to the usual one. Nothing is moved. */
  choose(folder: string | null): AgentsInfo {
    this.settings({ folder: folder && folder !== defaultFolder(this.data, this.documents) ? folder : undefined });
    this.tell();
    return this.info();
  }

  private settings(change: { folder?: string; documents?: string }): void {
    try {
      fs.mkdirSync(this.data, { recursive: true });
      writeJson(settingsPath(this.data), { ...readSettings(this.data), ...change });
    } catch {
      /* the usual folder stays */
    }
  }

  private tell(): void {
    const info = this.info();
    const key = JSON.stringify(info);
    if (key === this.told) return;
    this.told = key;
    this.sendInfo(info);
  }

  /** The project on screen, or none; the state of its turn is told again from the start. */
  watch(project: string | null): void {
    this.project = project;
    this.last = '';
    this.status = 'free';
    this.present();
    this.poll();
  }

  /** The app's answer to a turn: whether what the user typed is on disk and it is now only looking. */
  ack(token: string, ok: boolean): void {
    if (this.project) writeJson(ackPath(this.project), { token, ok } satisfies Ack);
  }

  take(): void {
    if (!this.project) return;
    writeJson(takenPath(this.project), { at: Date.now() });
    remove(lockPath(this.project));
    remove(ackPath(this.project));
    this.poll();
  }

  /** Lets an agent the user had stopped go on; also what opening the project does. */
  resume(project = this.project): void {
    if (project) remove(takenPath(project));
    this.poll();
  }

  /** Whether the app must not write `project`: an agent has its turn and the app already stepped back. */
  barred(project: string): boolean {
    const lock = heldLock(project);
    return !!lock && !fs.existsSync(takenPath(project)) && readJson<Ack>(ackPath(project))?.token === lock.token;
  }

  close(): void {
    for (const t of this.timers) clearInterval(t);
    remove(path.join(this.data, 'open.json'));
  }

  private present(): void {
    try {
      fs.mkdirSync(this.data, { recursive: true });
      writeJson(path.join(this.data, 'open.json'), { project: this.project, beat: Date.now(), documents: this.documents } satisfies Presence);
    } catch {
      /* the server then takes the app for closed */
    }
  }

  private poll(): void {
    const project = this.project;
    let status: AgentEvent['status'] = 'free';
    let lock: Lock | null = null;
    if (project) {
      lock = readJson<Lock>(lockPath(project));
      if (fs.existsSync(takenPath(project))) status = 'taken';
      else if (lock && heldLock(project)) status = 'editing';
      else if (lock) {
        // the turn is over, one way or another, and the app has the last word on its files
        if (this.status === 'editing') status = lock.state === 'done' ? 'finished' : 'stopped';
        remove(lockPath(project));
        remove(ackPath(project));
      } else if (this.status === 'editing') status = 'stopped';
    }
    const event: AgentEvent = { project, status, token: lock?.token, agent: lock?.agent, revision: lock?.revision, changed: lock?.changed };
    const key = JSON.stringify(event);
    if (key === this.last) return;
    // the end of a turn is told once; the quiet after it is nothing new
    if (status === 'free' && (this.status === 'finished' || this.status === 'stopped')) return;
    this.last = key;
    this.status = status;
    this.send(event);
  }
}
