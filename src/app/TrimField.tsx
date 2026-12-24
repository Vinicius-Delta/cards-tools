/**
 * Which part of a card's video plays: a strip of frames with a handle at each end, and the two times
 * typed. The file is never changed. While a handle is dragged the small player above shows the frame
 * under it; the card takes the new times when the handle is let go.
 */
import { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { clockText, parseTime, tenthsText, TRIM_MIN, trimRange, trimRequest } from '../project/media';
import { FieldContext } from './Fields';

type End = 'from' | 'to';
type Range = { from: number; to: number };

const FRAMES = 9;
/** Frames of the files seen so far. */
const strips = new Map<string, Promise<string[]>>();

async function frames(url: string): Promise<string[]> {
  const el = document.createElement('video');
  el.crossOrigin = 'anonymous';
  el.muted = true;
  el.preload = 'auto';
  const on = (name: string): Promise<void> =>
    new Promise((resolve, reject) => {
      el.addEventListener(name, () => resolve(), { once: true });
      el.addEventListener('error', () => reject(new Error('unreadable video')), { once: true });
    });
  const loaded = on('loadeddata');
  el.src = url;
  await loaded;
  const c = document.createElement('canvas');
  c.height = 92;
  c.width = Math.max(1, Math.round((c.height * el.videoWidth) / el.videoHeight));
  const length = Number.isFinite(el.duration) ? el.duration : 0;
  const out: string[] = [];
  for (let i = 0; i < FRAMES && length; i++) {
    const seeked = on('seeked');
    el.currentTime = ((i + 0.5) * length) / FRAMES;
    await seeked;
    c.getContext('2d')!.drawImage(el, 0, 0, c.width, c.height);
    out.push(c.toDataURL('image/jpeg', 0.7));
  }
  el.removeAttribute('src');
  el.load();
  return out;
}

function useStrip(url: string | undefined): string[] {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    setList([]);
    if (!url) return;
    let live = true;
    let strip = strips.get(url);
    if (!strip) strips.set(url, (strip = frames(url)));
    strip.then(
      (f) => live && setList(f),
      () => strips.delete(url),
    );
    return () => {
      live = false;
    };
  }, [url]);
  return list;
}

export function TrimField({
  data,
  onChange,
  preview,
}: {
  data: Record<string, unknown>;
  onChange: (key: string, value: unknown, coalesceKey?: string) => void;
  preview: React.RefObject<HTMLVideoElement | null>;
}): React.JSX.Element | null {
  const ctx = useContext(FieldContext);
  const image = String(data.image ?? '');
  const length = ctx.videoInfo(image)?.duration ?? 0;
  const url = ctx.urlOf(image);
  const strip = useStrip(url);
  const asked = trimRequest(data);
  const stored = trimRange(asked.from, asked.to, length);
  /** While a handle is held: where it is, not yet on the card. */
  const [held, setHeld] = useState<{ end: End; range: Range } | null>(null);
  const range = held?.range ?? stored;
  const track = useRef<HTMLDivElement>(null);
  const trimmed = range.from > 0.05 || range.to < length - 0.05;

  /** Puts the small player on a moment of the file. */
  const show = (t: number): void => {
    const v = preview.current;
    if (v) v.currentTime = Math.min(t, Math.max(0, length - 0.05));
  };
  // at rest it shows the first frame that plays
  useEffect(() => {
    const v = preview.current;
    if (!v || held) return;
    const rest = (): void => show(stored.from);
    if (v.readyState >= 1) rest();
    else v.addEventListener('loadedmetadata', rest, { once: true });
    return () => v.removeEventListener('loadedmetadata', rest);
  }, [image, stored.from, held === null]);

  if (!length) return null;

  const commit = (next: Range): void => {
    const whole = next.from < 0.05 && next.to > length - 0.05;
    const key = `trim:${image}:${next.from}:${next.to}`;
    onChange('videoFor', whole ? '' : image.slice('assets/'.length), key);
    onChange('videoIn', whole ? 0 : Math.round(next.from * 10) / 10, key);
    // an end at the end of the file is kept as "the end"
    onChange('videoOut', whole || next.to > length - 0.05 ? 0 : Math.round(next.to * 10) / 10, key);
  };
  /** `range` with one end moved to `t`, the other staying put. */
  const moved = (from: Range, end: End, t: number): Range =>
    end === 'from'
      ? { from: Math.min(Math.max(0, t), from.to - TRIM_MIN), to: from.to }
      : { from: from.from, to: Math.max(Math.min(length, t), from.from + TRIM_MIN) };

  const timeAt = (clientX: number): number => {
    const box = track.current!.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (clientX - box.left) / box.width)) * length * 10) / 10;
  };
  const down = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    const t = timeAt(e.clientX);
    // the handle under the pointer, or else the nearer one
    const end = ((e.target as HTMLElement).dataset.end as End) ?? (Math.abs(t - stored.from) <= Math.abs(t - stored.to) ? 'from' : 'to');
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    // a press on a handle does not move it until the pointer does
    const next = (e.target as HTMLElement).dataset.end ? stored : moved(stored, end, t);
    setHeld({ end, range: next });
    show(next[end]);
  };
  const move = (e: React.PointerEvent): void => {
    if (!held) return;
    const next = moved(held.range, held.end, timeAt(e.clientX));
    setHeld({ end: held.end, range: next });
    show(next[held.end]);
  };
  const up = (): void => {
    if (!held) return;
    if (held.range.from !== stored.from || held.range.to !== stored.to) commit(held.range);
    setHeld(null);
  };
  const keys = (end: End) => (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 1 : 0.1;
    const t = e.key === 'ArrowLeft' ? range[end] - step : e.key === 'ArrowRight' ? range[end] + step : e.key === 'Home' ? 0 : e.key === 'End' ? length : null;
    if (t === null) return;
    e.preventDefault();
    const next = moved(range, end, t);
    commit(next);
    show(next[end]);
  };

  const pc = (t: number): string => `${(t / length) * 100}%`;
  const handle = (end: End, name: string): React.JSX.Element => (
    <button
      type="button"
      role="slider"
      className={`handle ${end === 'from' ? 'in' : 'out'} ${held?.end === end ? 'held' : ''}`}
      data-end={end}
      aria-label={name}
      aria-valuemin={0}
      aria-valuemax={length}
      aria-valuenow={range[end]}
      aria-valuetext={tenthsText(range[end])}
      // inside the part that plays, so that both stay reachable at the ends of the strip
      style={end === 'from' ? { left: pc(range.from) } : { left: `calc(${pc(range.to)} - 11px)` }}
      onKeyDown={keys(end)}
    />
  );

  return (
    <div className="trim">
      {held && preview.current?.parentElement ? <Stamp host={preview.current.parentElement} text={`${held.end === 'from' ? 'In' : 'Out'}  ${tenthsText(range[held.end])}`} /> : null}
      <div className="trimhead">
        <span>Trim</span>
        {trimmed ? (
          <>
            <b>
              {clockText(range.to - range.from)} of {clockText(length)}
            </b>
            <button type="button" className="link" onClick={() => commit({ from: 0, to: length })}>
              Reset
            </button>
          </>
        ) : (
          <span>Full video · {clockText(length)}</span>
        )}
      </div>
      <div className="strip" ref={track} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setHeld(null)}>
        <div className="frames" aria-hidden="true">
          {strip.map((src, i) => (
            <img key={i} src={src} alt="" draggable={false} />
          ))}
        </div>
        <div className="shade" style={{ left: 0, width: pc(range.from) }} />
        <div className="shade" style={{ left: pc(range.to), right: 0 }} />
        <div className="range" style={{ left: pc(range.from), width: pc(range.to - range.from) }} />
        {handle('from', 'Start of the part that plays')}
        {handle('to', 'End of the part that plays')}
      </div>
      <div className="trimtimes">
        <span>In</span>
        <TimeBox label="In" value={range.from} onCommit={(t) => commit(moved(stored, 'from', t))} />
        <span>Out</span>
        <TimeBox label="Out" value={range.to} onCommit={(t) => commit(moved(stored, 'to', t))} />
      </div>
      <small className="hint">Only this part plays. The file is not changed.</small>
    </div>
  );
}

/** The time of the held handle, over the small player. */
function Stamp({ host, text }: { host: HTMLElement; text: string }): React.ReactNode {
  return createPortal(<span className="stamp">{text}</span>, host);
}

/** A time that applies on Enter or on leaving the box. */
function TimeBox({ label, value, onCommit }: { label: string; value: number; onCommit: (t: number) => void }): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null);
  const done = (): void => {
    const t = draft === null ? null : parseTime(draft);
    if (t !== null && tenthsText(t) !== tenthsText(value)) onCommit(t);
    setDraft(null);
  };
  return (
    <input
      type="text"
      aria-label={label}
      spellCheck={false}
      value={draft ?? tenthsText(value)}
      aria-invalid={draft !== null && parseTime(draft) === null}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') done();
        if (e.key === 'Escape') setDraft(null);
      }}
    />
  );
}
