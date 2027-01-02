import type { SlideDeck } from '../../electron/slides';
import type { MediaInfo } from '../project/media';
import type { SiteCapture, SiteDevice } from '../project/site';

export interface ExportOptions {
  out: string;
  width: number;
  height: number;
  fps: number;
  /** Write a GIF instead of an MP4; `alpha` when the frames have see-through parts. */
  gif?: { alpha: boolean };
}

/** The deck to present: pictures named `asset:…` with their bytes, and the page to open on. */
export interface PresentShow {
  spec: import('../engine/types').DeckSpec;
  images: Record<string, Uint8Array>;
  start: number;
}

/** A web page of the deck: the deck with assets named `asset:…`, and what those names hold. */
export interface PageRequest {
  title: string;
  spec: import('../engine/types').DeckSpec;
  images: Record<string, Uint8Array>;
  videos: string[];
}

/** The sound of an opening's video: from the start of the output, repeated to `duration`, then faded out. */
export interface ExportSound {
  asset: string;
  duration: number;
  fade: number;
}

/** A video that takes the whole screen from `start` seconds of the output, for `duration` seconds. */
export interface ExportVideo {
  asset: string;
  /** Where in the file the part that plays starts. */
  from: number;
  start: number;
  duration: number;
  fit: boolean;
}

export interface LaunchArgs {
  /** Output path when launched with --export=<path>; null in interactive mode. */
  export: string | null;
  /** --gif=<path> and --html=<path>, the other headless exports. */
  gif: string | null;
  html: string | null;
  /** Card numbers (from 1) for --gif; one alone exports that card by itself. */
  pick: number[];
  width: number;
  height: number;
  fps: number;
  /** Folder for --stills=<dir> (review PNGs); null when not capturing stills. */
  stills: string | null;
  /** Folder for --pngs=<dir>: the pictures of a 4:5 project; null otherwise. */
  pngs: string | null;
  /** `--captions`: those pictures show the words around the card, as the video has them. */
  captions: boolean;
  /** Folder for --preview=<dir>: a picture of each card in `pick` and end in `ends`, and what of it is cut. */
  preview: string | null;
  /** --colors=assets/<file>, with --preview: only the five theme colors of that picture are said. */
  colors: string | null;
  /** --ends=opening,closing, for --preview. */
  ends: ('opening' | 'closing')[];
  /** Scene times (seconds) to capture, from --times=a,b,c. */
  times: number[];
  /** Card-face local times (seconds) to dump for every card, from --faces=a,b,c. */
  faces: number[];
  /** Folder from --project=<dir>: export/stills use this project instead of the demo. */
  project: string | null;
}

export interface OpenedProject {
  dir: string;
  json: string;
  assets: Record<string, Uint8Array>;
  /** The project's videos, which stay on disk. */
  media: MediaInfo[];
}

export interface SaveRequest {
  /** File (.cards) or folder the project was opened from / last saved to; null if never saved. */
  dir: string | null;
  /** Ask for a new file even if `dir` is set. */
  saveAs: boolean;
  name: string;
  json: string;
  /** Keyed `assets/<file>`: for a folder, those not on disk yet; for a file, all the project uses. */
  assets: Record<string, Uint8Array>;
  /** Videos the project refers to, copied into the project. */
  media: string[];
}

export interface ExportResult {
  frames: number;
  /** SHA-256 over the per-frame SHA-256 hashes (raw RGBA pixels). */
  digest: string;
  bytes: number;
}

export interface CardsApi {
  args(): Promise<LaunchArgs>;
  /** How far the app is in loading, for the splash. */
  loading(text: string, done: number): Promise<void>;
  /** The editor has its cards drawn: the splash goes and the window shows. */
  ready(): Promise<void>;
  /** The splash again, as an about box. */
  about(): Promise<void>;
  /** Opens the presentation on a whole screen. */
  present(show: PresentShow): Promise<void>;
  /** In the presentation's own window: what to show, and how many screens there are. */
  presentData(): Promise<(PresentShow & { screens: number }) | null>;
  presentExit(): Promise<void>;
  /** Moves the presentation to the other screen. */
  presentSwap(): Promise<void>;
  exportStart(opts: ExportOptions & { videos: ExportVideo[]; seconds: number; sound?: ExportSound }): Promise<void>;
  exportFrame(rgba: Uint8Array): Promise<void>;
  /** Writes the previous frame once more. */
  exportRepeat(): Promise<void>;
  /** Where a picked or dropped file is on disk ('' if it is not one). */
  pathForFile(file: File): string;
  /** Takes in a video from disk, converting it if the app cannot play it as it is. */
  addMedia(path: string): Promise<MediaInfo>;
  /** Reads a PowerPoint file or a PDF: what each slide or page holds. One file is open at a time. */
  openDocument(bytes: Uint8Array): Promise<SlideDeck>;
  /** Slide or page `n` of the open file as a PNG. */
  documentPicture(n: number): Promise<Uint8Array>;
  closeDocument(): Promise<void>;
  /** Opens the "Record page" window; null if it was closed without a recording. */
  recordPage(address: string, device: SiteDevice): Promise<SiteCapture | null>;
  exportEnd(): Promise<ExportResult>;
  /** Shows a file or folder this session exported, selected in its folder. */
  revealExport(target: string): Promise<void>;
  /** Gives up on the export in progress and removes its partial file. */
  exportAbort(): Promise<void>;
  /** Writes the web page to `out`; returns its size. */
  savePage(o: PageRequest & { out: string }): Promise<{ bytes: number }>;
  /** Opens a project file or folder (a dialog when `dir` is null); null if cancelled. */
  openProject(dir: string | null): Promise<OpenedProject | null>;
  lastProject(): Promise<string | null>;
  /** The open project read again, as an agent left it. */
  reloadProject(dir: string): Promise<OpenedProject>;
  /** Hears about an agent's turn on the project given to `watchAgent`; returns how to stop hearing. */
  onAgent(listen: (event: AgentEvent) => void): () => void;
  watchAgent(dir: string | null): Promise<void>;
  /** Says the user's changes are saved (`ok`) and the app is only looking. */
  ackAgent(token: string, ok: boolean): Promise<void>;
  takeOverAgent(): Promise<void>;
  resumeAgent(): Promise<void>;
  /** The folder for agents and who is connected; null without a window to show it in. */
  agentsInfo(): Promise<AgentsInfo | null>;
  onAgentsInfo(listen: (info: AgentsInfo) => void): () => void;
  /** Opens the folder picker; the info as it is afterwards, chosen or not. */
  chooseAgentsFolder(): Promise<AgentsInfo | null>;
  useDefaultAgentsFolder(): Promise<AgentsInfo | null>;
  /** The user's own themes (`json`: the list) and the pictures they use. */
  loadThemes(): Promise<{ json: string; assets: Record<string, Uint8Array> }>;
  saveThemes(files: { json: string; assets: Record<string, Uint8Array> }): Promise<void>;
  /** Saves the project; returns its file or folder, or null if the dialog was cancelled. */
  saveProject(o: SaveRequest): Promise<{ dir: string } | null>;
  /** Save dialog for an MP4, GIF or web page, by the name's ending; null if cancelled. */
  pickExportPath(suggested: string): Promise<string | null>;
  /** Folder dialog for the PNGs; makes a new folder `name` inside the picked one. Null if cancelled. */
  pickPngFolder(name: string): Promise<string | null>;
  /** Writes a file into the folder `pickPngFolder` made. */
  writePng(name: string, png: Uint8Array): Promise<void>;
  /** Writes a PNG into the --stills folder. */
  saveStill(name: string, png: Uint8Array): Promise<void>;
  quit(code: number, message: string): Promise<void>;
}

/** Where the open project stands with an agent's server. */
export interface AgentEvent {
  project: string | null;
  /** `taken`: the user took it back and the agent may not write until let. */
  status: 'free' | 'editing' | 'finished' | 'stopped' | 'taken';
  token?: string;
  agent?: string;
  /** The project as the agent last wrote it. */
  revision?: string;
  changed?: { id: string; number: number; title: string };
}

export interface AgentsInfo {
  folder: string;
  isDefault: boolean;
  /** The MCP server's program, by its full path. */
  server: string;
  /** The names of the agents connected now. */
  connected: string[];
}

declare global {
  interface Window {
    api: CardsApi;
  }
}
