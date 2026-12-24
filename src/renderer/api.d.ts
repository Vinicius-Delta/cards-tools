import type { MediaInfo } from '../project/media';
import type { SiteCapture, SiteDevice } from '../project/site';

export interface ExportOptions {
  out: string;
  width: number;
  height: number;
  fps: number;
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
  width: number;
  height: number;
  fps: number;
  /** Folder for --stills=<dir> (review PNGs); null when not capturing stills. */
  stills: string | null;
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
  /** Folder the project was opened from / last saved to; null if never saved. */
  dir: string | null;
  /** Ask for a new folder even if `dir` is set. */
  saveAs: boolean;
  name: string;
  json: string;
  /** Assets not on disk yet, keyed `assets/<file>`. */
  assets: Record<string, Uint8Array>;
  /** Videos the project refers to, copied into its folder if they are not there. */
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
  exportStart(opts: ExportOptions & { videos: ExportVideo[]; seconds: number }): Promise<void>;
  exportFrame(rgba: Uint8Array): Promise<void>;
  /** Writes the previous frame once more. */
  exportRepeat(): Promise<void>;
  /** Where a picked or dropped file is on disk ('' if it is not one). */
  pathForFile(file: File): string;
  /** Takes in a video from disk, converting it if the app cannot play it as it is. */
  addMedia(path: string): Promise<MediaInfo>;
  /** Opens the "Record page" window; null if it was closed without a recording. */
  recordPage(address: string, device: SiteDevice): Promise<SiteCapture | null>;
  exportEnd(): Promise<ExportResult>;
  /** Opens a project folder (a dialog when `dir` is null); null if cancelled. */
  openProject(dir: string | null): Promise<OpenedProject | null>;
  lastProject(): Promise<string | null>;
  /** Writes project.json + new assets; returns the folder, or null if the dialog was cancelled. */
  saveProject(o: SaveRequest): Promise<{ dir: string } | null>;
  /** Save dialog for the MP4; null if cancelled. */
  pickExportPath(suggested: string): Promise<string | null>;
  /** Folder dialog for the PNGs; makes a new folder `name` inside the picked one. Null if cancelled. */
  pickPngFolder(name: string): Promise<string | null>;
  /** Writes a file into the folder `pickPngFolder` made. */
  writePng(name: string, png: Uint8Array): Promise<void>;
  /** Writes a PNG into the --stills folder. */
  saveStill(name: string, png: Uint8Array): Promise<void>;
  quit(code: number, message: string): Promise<void>;
}

declare global {
  interface Window {
    api: CardsApi;
  }
}
