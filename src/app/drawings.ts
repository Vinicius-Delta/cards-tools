/**
 * The pictures of the video for the strips and the PNG grid, drawn off screen by one drawer. The
 * views that show them come one at a time (the length strip, the PNG grid, the card grid), so a
 * drawing under way or done is shared: going from one to another does not start it over.
 */
import { useEffect, useState } from 'react';
import { FORMAT_SIZE, type Format } from '../engine/types';
import { shownCards, toDeckSpec, type Project } from '../project/schema';
import { screenPng } from './encode';
import { pngNames } from './names';
import { Preview, type PngKind } from './preview';

type UrlOf = (asset: string) => string | undefined;

export interface Shot {
  name: string;
  url: string;
  /** The part it shows: a card's id, '@opening' or '@closing' (frames only). */
  key?: string;
}

const NONE: Shot[] = [];

/** The pictures drawn so far, and how far the drawing is. */
export interface Drawing {
  shots: Shot[];
  /** How many there will be; 0 until that is known. */
  total: number;
  done: boolean;
  /** Why they could not be drawn. */
  error?: string;
}

const NOTHING: Drawing = { shots: NONE, total: 0, done: false };

interface Job extends Drawing {
  project: Project;
  format: Format;
  kind: PngKind;
  longSide: number;
  /** No longer wanted: it stops at the next picture. */
  stale: boolean;
  watchers: Set<() => void>;
}

/** The last finished job of each format, kind and size. It owns its pictures. */
const finished = new Map<string, Job>();
let running: Job | null = null;

let drawer: Preview | null = null;
let idle = 0;

/** How long a job goes on with no view asking: enough to go from one view to the next. */
const UNWATCHED = 3000;
/** How long the drawer and what it has loaded are kept with nothing to draw. */
const KEPT = 60_000;

// after the screen has moved on to other ones
const letGo = (shots: Shot[]): void => void window.setTimeout(() => shots.forEach((s) => URL.revokeObjectURL(s.url)), 2000);

/** A job for the project as it is, at `longSide` or larger: the one under way or a finished one. */
function find(project: Project, kind: PngKind, longSide: number): Job | undefined {
  const fits = (j: Job): boolean => j.project === project && j.format === project.format && j.kind === kind && j.longSide >= longSide && !j.stale && !j.error;
  return running && fits(running) ? running : [...finished.values()].find(fits);
}

function rest(): void {
  window.clearTimeout(idle);
  idle = window.setTimeout(() => {
    if (running) return;
    drawer?.dispose();
    drawer?.renderer.forceContextLoss();
    drawer = null;
  }, KEPT);
}

async function draw(job: Job, urlOf: UrlOf): Promise<void> {
  const tell = (): void => job.watchers.forEach((w) => w());
  const out: Shot[] = [];
  const { project, kind, longSide } = job;
  try {
    if (shownCards(project).length) {
      window.clearTimeout(idle);
      const p = (drawer ??= new Preview(document.createElement('canvas'), null));
      // the pictures come in the video's order
      const keys = [project.intro.hidden ? null : '@opening', ...shownCards(project).map((c) => c.id), project.outro.hidden ? null : '@closing'].filter((k): k is string => k !== null);
      const full = FORMAT_SIZE[project.format];
      const k = longSide / Math.max(full.width, full.height);
      p.setFormat(project.format);
      await p.setDeck(toDeckSpec(project, urlOf));
      if (job.stale) return;
      await p.exportPngs(
        kind,
        { width: Math.round(full.width * k), height: Math.round(full.height * k) },
        async (name, bytes) => {
          // an edit or another choice since: the rest is not wanted
          if (job.stale) throw new Error('stale');
          out.push({ name, url: URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/png' })), key: kind === 'frame' ? keys[out.length] : undefined });
          job.shots = out.slice();
          tell();
        },
        pngNames(project),
        (_, count) => (job.total = count),
        screenPng,
      );
      if (job.stale) return letGo(out);
    }
    job.total = out.length;
    job.done = true;
    const key = `${job.format} ${kind} ${longSide}`;
    const before = finished.get(key);
    finished.set(key, job);
    if (before) letGo(before.shots);
    tell();
  } catch (err) {
    if (job.stale) return letGo(out);
    console.error('The pictures could not be drawn', err);
    job.done = true;
    job.error = err instanceof Error ? err.message : String(err);
    tell();
  } finally {
    if (running === job) {
      running = null;
      rest();
    }
  }
}

function stop(job: Job): void {
  job.stale = true;
  if (running === job) {
    running = null;
    rest();
  }
  if (!job.done) letGo(job.shots);
}

function start(project: Project, urlOf: UrlOf, kind: PngKind, longSide: number): Job {
  if (running) stop(running);
  const job: Job = { project, format: project.format, kind, longSide, shots: NONE, total: 0, done: false, stale: false, watchers: new Set() };
  running = job;
  void draw(job, urlOf);
  return job;
}

/**
 * The video's pictures at rest (or the cards alone), a moment after edits stop, and how far they
 * are. The first pictures of a format and kind come one by one, as a long deck takes a while; after
 * an edit the old ones stay until the new ones are all there.
 */
export function useDrawing(project: Project, urlOf: UrlOf, kind: PngKind, longSide: number): Drawing {
  const [made, setMade] = useState<Drawing & { of: string }>({ ...NOTHING, of: '' });
  const of = `${project.format} ${kind}`;
  useEffect(() => {
    let job: Job | undefined;
    const show = (): void => {
      const j = job!;
      setMade((now) => (!j.done && now.of === of && now.done ? now : { of, shots: j.shots, total: j.total, done: j.done, error: j.error }));
    };
    const watch = (j: Job): void => {
      job = j;
      j.watchers.add(show);
      show();
    };
    const ready = find(project, kind, longSide);
    const handle = ready ? 0 : window.setTimeout(() => watch(find(project, kind, longSide) ?? start(project, urlOf, kind, longSide)), 250);
    if (ready) watch(ready);
    return () => {
      window.clearTimeout(handle);
      const j = job;
      if (!j) return;
      j.watchers.delete(show);
      if (!j.done) window.setTimeout(() => !j.watchers.size && !j.done && stop(j), UNWATCHED);
    };
  }, [project, urlOf, kind, longSide]);
  // pictures of the other format or kind are not shown as this one while the new ones are drawn
  return made.of === of ? made : NOTHING;
}

export const useShots = (project: Project, urlOf: UrlOf, kind: PngKind, longSide: number): Shot[] => useDrawing(project, urlOf, kind, longSide).shots;
