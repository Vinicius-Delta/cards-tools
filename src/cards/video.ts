/**
 * A video on a card, or the part of it the card plays. The card shows the first frame of that part;
 * while the video has the screen, the element plays in step with the timeline (and is heard).
 */
import { trimRange } from '../project/media';

type Frame = HTMLCanvasElement;

const MAX_SIDE = 1920;

function once(el: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const done = (): void => {
      el.removeEventListener(event, done);
      el.removeEventListener('error', fail);
      resolve();
    };
    const fail = (): void => {
      el.removeEventListener(event, done);
      el.removeEventListener('error', fail);
      reject(new Error('This video cannot be played'));
    };
    el.addEventListener(event, done);
    el.addEventListener('error', fail);
  });
}

async function seek(el: HTMLVideoElement, t: number): Promise<void> {
  const done = once(el, 'seeked');
  el.currentTime = t;
  await done;
}

function grab(el: HTMLVideoElement): Frame {
  const s = Math.min(1, MAX_SIDE / Math.max(el.videoWidth, el.videoHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(el.videoWidth * s);
  c.height = Math.round(el.videoHeight * s);
  c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height);
  return c;
}

export class Video {
  /** Called when a frame asked for by `sync` is there to draw. */
  onFrame?: () => void;

  constructor(
    readonly element: HTMLVideoElement,
    readonly poster: Frame,
    readonly last: Frame,
    /** Where in the file the part starts, and how long it is. */
    readonly from: number,
    readonly duration: number,
  ) {
    element.addEventListener('seeked', () => this.onFrame?.());
  }

  /** Shows the moment `at` of the part. While `playing` it runs by itself, and is only pulled back if it drifts. */
  sync(at: number, playing: boolean): void {
    const v = this.element;
    const t = this.from + Math.min(Math.max(at, 0), Math.max(0, this.duration - 0.01));
    if (playing) {
      if (v.paused) {
        v.currentTime = t;
        void v.play().catch(() => undefined);
      } else if (Math.abs(v.currentTime - t) > 0.25) v.currentTime = t;
    } else {
      v.pause();
      if (Math.abs(v.currentTime - t) > 0.02) v.currentTime = t;
    }
  }

  stop(): void {
    this.element.pause();
  }
}

async function read(url: string, inAt: number, outAt: number): Promise<Video> {
  const el = document.createElement('video');
  el.crossOrigin = 'anonymous';
  el.preload = 'auto';
  el.playsInline = true;
  const loaded = once(el, 'loadeddata');
  el.src = url;
  await loaded;
  if (!el.videoWidth) throw new Error('This video cannot be played');
  // recordings made in a browser only tell their length once the end has been visited
  if (!Number.isFinite(el.duration)) await seek(el, 1e7);
  const { from, to } = trimRange(inAt, outAt, el.duration);
  await seek(el, Math.max(from, to - 0.05));
  const last = grab(el);
  await seek(el, from);
  return new Video(el, grab(el), last, from, to - from);
}

/** A deck is rebuilt on every edit, so the videos in use stay open. */
const cache = new Map<string, Promise<Video>>();
const KEEP = 6;

/** Each part of a file has an element of its own: two cards can play two parts of one video. */
export function loadVideo(url: string, from = 0, to = 0, use = ''): Promise<Video> {
  // the opening has an element of its own too: a card may play the same file
  const key = `${url}#${from}-${to}${use}`;
  const hit = cache.get(key);
  const video = hit ?? read(url, from, to);
  cache.delete(key);
  cache.set(key, video);
  if (!hit) video.catch(() => cache.delete(key));
  while (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  return video;
}
