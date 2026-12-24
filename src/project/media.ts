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
