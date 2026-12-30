/**
 * Videos. Unlike pictures they can be large, so their bytes stay on disk: the app knows them by
 * asset name and plays them from `media://asset/<file>`.
 */
import type { Format } from '../engine/types';

export const VIDEO_RE = /\.(mp4|m4v|mov|webm)$/i;
export const isVideoName = (v: unknown): v is string => typeof v === 'string' && VIDEO_RE.test(v);

export interface MediaInfo {
  /** `assets/<file>`, as the project refers to it. */
  name: string;
  width: number;
  height: number;
  /** Seconds. */
  duration: number;
  hasAudio: boolean;
}

export const mediaUrl = (name: string): string => `media://asset/${name.slice('assets/'.length)}`;
export const assetOfUrl = (url: string): string => `assets/${url.slice(url.lastIndexOf('/') + 1)}`;

/** Whether a video fills the screen or is shown whole, when it plays in a video of shape `format`. */
export function fitOf(choice: unknown, width: number, height: number, format: Format): 'fill' | 'fit' {
  if (choice === 'fill' || choice === 'fit') return choice;
  // fill when both are wide or both are tall; anything else would lose too much to the crop
  return (format === '16:9' ? width > height : height > width) ? 'fill' : 'fit';
}

/** "2:14" */
export function clockText(seconds: number): string {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** A length as the export screen says it: in seconds up to 59, then in minutes, then in hours. */
export function lengthText(seconds: number): string {
  const s = Math.round(seconds);
  const two = (n: number): string => String(n).padStart(2, '0');
  if (s <= 59) return `${seconds.toFixed(1)} s`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${two(s % 60)} s`;
  const m = Math.round(s / 60);
  return `${Math.floor(m / 60)} h ${two(m % 60)} min`;
}

/** The shortest a trimmed video can be, in seconds. */
export const TRIM_MIN = 0.5;

/**
 * The part of a video a card plays. The times belong to the file they were set on (`videoFor`), so a
 * video put in its place starts whole. An end of 0 means the end of the file.
 */
export function trimRequest(data: { image?: unknown; videoFor?: unknown; videoIn?: unknown; videoOut?: unknown }): { from: number; to: number } {
  const file = assetOfUrl(String(data.image ?? '')).slice('assets/'.length);
  if (!file || data.videoFor !== file) return { from: 0, to: 0 };
  return { from: Math.max(0, Number(data.videoIn) || 0), to: Math.max(0, Number(data.videoOut) || 0) };
}

/** `trimRequest` held to a video `length` seconds long. */
export function trimRange(from: number, to: number, length: number): { from: number; to: number } {
  const end = to > 0 ? Math.min(to, length) : length;
  const start = Math.min(Math.max(from, 0), Math.max(0, end - TRIM_MIN));
  return { from: start, to: end };
}

/** "0:12.0" */
export function tenthsText(seconds: number): string {
  const t = Math.round(Math.max(0, seconds) * 10);
  return `${Math.floor(t / 600)}:${String(Math.floor(t / 10) % 60).padStart(2, '0')}.${t % 10}`;
}

/** What was typed as a time: "1:05.5", "65.5" or "65,5". Null if it is not one. */
export function parseTime(text: string): number | null {
  const m = /^\s*(?:(\d+):)?(\d+(?:[.,]\d*)?)\s*$/.exec(text);
  return m ? Number(m[1] ?? 0) * 60 + Number(m[2].replace(',', '.')) : null;
}
