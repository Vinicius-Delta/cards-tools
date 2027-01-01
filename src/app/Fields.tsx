import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { Side } from '../cards/framing';
import type { Field } from '../cards/types';
import { isHex } from '../project/color';
import { clockText, isVideoName, type MediaInfo } from '../project/media';
import { TrimField } from './TrimField';
import { MiddleColorField } from './MiddleColorField';
import { defaultFor } from '../project/schema';
import { pageUrl, secondsFor, shownAddress, SITE_SCREEN, type SiteDevice } from '../project/site';
import { Swatches } from './CollectibleFields';
import { ChartPicker } from './ChartPicker';
import { DropZone, useFileDrop } from './DropZone';
import { IconPicker } from './IconPicker';
import { PictureLayoutPicker } from './PictureLayout';
import { TrashIcon } from './icons';

/** What the form needs from the app: image storage. */
export interface FieldContextValue {
  urlOf(asset: string): string | undefined;
  videoInfo(asset: string): MediaInfo | undefined;
  /** Stores a picked file in the project and returns its asset name. */
  addImage(file: File): Promise<string>;
}
export const FieldContext = createContext<FieldContextValue>({ urlOf: () => undefined, videoInfo: () => undefined, addImage: async () => '' });

/** The small player of a card's video, for the trim strip to show a moment in it. */
const PreviewContext = createContext<React.RefObject<HTMLVideoElement | null>>({ current: null });

/** Opens the image editor from the button at `from`, on the card's picture or one side of its before and after. */
export const ImageEditContext = createContext<((from: DOMRect, side?: Side, field?: PictureField) => void) | undefined>(undefined);
/** The card's fields a picture can be framed in: its picture and, on an immersive card, the other layers. */
export type PictureField = 'image' | 'image2' | 'cutout' | 'front';

/** `key` lets the store merge consecutive edits to the same input into one undo step. */
export type OnChange = (value: unknown, coalesceKey?: string) => void;

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

/** A titled block under a divider. */
export function Section({ title, children }: { title: string; children: React.ReactNode }): React.JSX.Element {
  return (
    <section className="block">
      <h4>{title}</h4>
      {children}
    </section>
  );
}

/**
 * The editor for a card's data. Fields appear in the card type's order, with its section headings;
 * neighbours that share a `block` go under one title.
 */
/** What the counter under a text field shows; `limit` is absent while it is being worked out. */
export type Meters = Record<string, { limit?: number; cut: boolean }>;

export function Fields({
  fields,
  data,
  onChange,
  meters,
}: {
  meters?: Meters;
  fields: Field[];
  data: Record<string, unknown>;
  onChange: (key: string, value: unknown, coalesceKey?: string) => void;
}): React.JSX.Element {
  const visible = fields.filter((f) => f.showIf?.(data) ?? true);
  const preview = useRef<HTMLVideoElement>(null);
  const blocks: { block?: string; fields: Field[] }[] = [];
  for (const f of visible) {
    const last = blocks[blocks.length - 1];
    if (f.block && last?.block === f.block) last.fields.push(f);
    else blocks.push({ block: f.block, fields: [f] });
  }
  const hint = (f: Field): string | undefined => (typeof f.hint === 'function' ? f.hint(data) : f.hint);
  const one = (f: Field, bare?: boolean): React.JSX.Element => (
    <div key={f.key} className={meters?.[f.key]?.cut ? 'fieldcut' : undefined}>
      {f.section ? <h4 className="sec">{f.section}</h4> : null}
      {f.kind === 'image' && f.compare ? (
        <CompareField data={data} onChange={onChange} />
      ) : f.kind === 'image' && f.pair ? (
        <PairField data={data} onChange={onChange} />
      ) : f.kind === 'image' && f.site ? (
        <SiteField data={data} onChange={onChange} />
      ) : f.kind === 'number' && f.trim ? (
        <TrimField data={data} onChange={onChange} preview={preview} />
      ) : (
        <FieldEditor field={f} value={data[f.key]} path={f.key} bare={bare} onChange={(v, k) => onChange(f.key, v, k)} />
      )}
      {meters?.[f.key] ? <Meter length={[...String(data[f.key] ?? '')].length} {...meters[f.key]} /> : null}
      {f.kind === 'text' && f.limit !== undefined ? <Meter length={[...String(data[f.key] ?? '')].length} limit={f.limit} cut={false} silent /> : null}
      {hint(f) ? <small className="hint">{hint(f)}</small> : null}
    </div>
  );
  return (
    <PreviewContext.Provider value={preview}>
      {blocks.map((b) =>
        b.block ? (
          <Section key={b.block} title={b.block}>
            {b.fields.map((f) => one(f, f.label === b.block))}
          </Section>
        ) : (
          one(b.fields[0])
        ),
      )}
    </PreviewContext.Provider>
  );
}

/** "34 / 45": the length typed and about where this card cuts it. It warns only once something is cut. */
export function Meter({ length, limit, cut, silent }: { length: number; limit?: number; cut: boolean; /** The words are said elsewhere: the numbers alone. */ silent?: boolean }): React.JSX.Element {
  return (
    <div className={`meter ${cut ? 'cut' : ''}`}>
      {silent ? null : <span role="status">{cut ? 'Too long: the card cuts the end' : ''}</span>}
      {limit === undefined ? null : (
        <b>
          {length} / {limit}
        </b>
      )}
    </div>
  );
}

interface Props {
  field: Field;
  value: unknown;
  onChange: OnChange;
  path: string;
  /** Leave out the list heading (the block around it already says it). */
  bare?: boolean;
}

function FieldEditor({ field, value, onChange, path, bare }: Props): React.JSX.Element {
  switch (field.kind) {
    case 'text':
    case 'multiline':
    case 'number':
      if (field.kind === 'number' && field.slider) {
        const amount = typeof value === 'number' && Number.isFinite(value) ? value : (field.min ?? 0);
        return (
          <label className="row">
            <span>{field.label}</span>
            <span className="slide">
              <input type="range" min={field.min} max={field.max} step={field.step ?? 1} value={amount} onChange={(e) => onChange(Number(e.target.value), path)} />
              <small>
                {amount}
                {field.unit}
              </small>
            </span>
          </label>
        );
      }
      return (
        <label className="row">
          <span>{field.label}</span>
          <Input field={field} value={value} onChange={(v) => onChange(v, path)} />
        </label>
      );
    case 'select':
      if (field.swatches) return <Swatches label={field.label} which={field.swatches} value={str(value)} onChange={onChange} />;
      if (field.pictures) return <ChartPicker label={field.label} options={field.options} labels={field.optionLabels} value={str(value)} onChange={onChange} />;
      return field.segmented ? (
        <div className="row">
          <span>{field.label}</span>
          <Segmented label={field.label} options={field.options} labels={field.optionLabels} value={str(value)} onChange={onChange} />
        </div>
      ) : (
        <label className="row">
          <span>{field.label}</span>
          <select value={str(value)} onChange={(e) => onChange(e.target.value)}>
            {field.options.map((o, i) => (
              <option key={o} value={o}>
                {field.optionLabels?.[i] ?? o}
              </option>
            ))}
          </select>
        </label>
      );
    case 'check':
      return (
        <label className="row">
          <span>{field.label}</span>
          <Input field={field} value={value} onChange={(v) => onChange(v, path)} />
        </label>
      );
    case 'color':
      if (field.theme) return <MiddleColorField label={field.label} value={str(value)} onChange={onChange} />;
      return <ColorRow label={field.label} value={str(value)} onChange={(v) => onChange(v, path)} />;
    case 'image':
      return <ImageField value={str(value)} video={field.video} framed={field.key === 'image'} onChange={(v) => onChange(v)} />;
    case 'group': {
      const o = obj(value);
      return (
        <div className="columns" style={{ gridTemplateColumns: field.columns ?? '1fr' }}>
          {field.fields.map((f) => (
            // a long text takes the whole width under the others
            <label key={f.key} className={f.kind === 'multiline' ? 'wide' : undefined}>
              <span>{f.label}</span>
              <Input field={f} value={o[f.key]} onChange={(v) => onChange({ ...o, [f.key]: v }, `${path}.${f.key}`)} />
            </label>
          ))}
        </div>
      );
    }
    case 'list':
      return <ListEditor field={field} value={value} onChange={onChange} path={path} bare={bare} />;
  }
}

/** A web page for the Device block: opens the window that records it, then shows what it recorded. */
function SiteField({ data, onChange }: { data: Record<string, unknown>; onChange: (key: string, value: unknown, coalesceKey?: string) => void }): React.JSX.Element {
  const ctx = useContext(FieldContext);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const device: SiteDevice = data.device === 'browser' ? 'browser' : 'phone';
  const value = str(data.page);
  const url = value ? ctx.urlOf(value) : undefined;
  // the file is named for the screen it was recorded on
  const other = value && !value.startsWith(`assets/site-${device}`);
  // the card can change while the window is open
  const latest = useRef(data);
  latest.current = data;

  const record = async (): Promise<void> => {
    if (!window.api) return;
    setBusy(true);
    setNote('');
    try {
      const typed = str(latest.current.url);
      const r = await window.api.recordPage(typed === 'example.com' ? '' : typed, device);
      if (!r) return;
      const page = await ctx.addImage(new File([r.page as BlobPart], `site-${device}.jpg`));
      const head = r.head ? await ctx.addImage(new File([r.head as BlobPart], `site-${device}-head.png`)) : '';
      const img = await createImageBitmap(new Blob([r.page as BlobPart]));
      const seconds = secondsFor(img.height, SITE_SCREEN[device].out.h);
      img.close();
      // one undo step
      const key = `site:${page}`;
      onChange('page', page, key);
      onChange('pageHead', head, key);
      onChange('pageView', r.still || r.short ? 'still' : 'scroll', key);
      onChange('pageSeconds', seconds, key);
      if (!pageUrl(typed) || typed === 'example.com') onChange('url', shownAddress(r.url), key);
      if (r.short && !r.still) setNote('This page has nothing to scroll, so it shows as a still.');
    } catch (err) {
      setNote(`Could not record: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const open = (label: string): React.JSX.Element => (
    <button type="button" disabled={busy || !window.api} title={window.api ? undefined : 'Needs the desktop app'} onClick={() => void record()}>
      {label}
    </button>
  );
  return (
    <>
      <div className="row">
        <span />
        <span>{open(busy ? 'Recording window open…' : 'Open page…')}</span>
      </div>
      {value ? (
        <>
          <div className={`sitepreview ${value.startsWith('assets/site-phone') ? 'phone' : ''}`}>
            {url ? <img src={url} alt="The recorded page" /> : <em className="missing">missing: {value}</em>}
          </div>
          <div className="sitebar">
            <small>{data.pageView === 'still' ? 'Still' : `Scroll · ${Number(data.pageSeconds) || 4} s`}</small>
            {open('Record again')}
            <button
              type="button"
              onClick={() => {
                onChange('page', '', 'site:remove');
                onChange('pageHead', '', 'site:remove');
              }}
            >
              Remove
            </button>
          </div>
        </>
      ) : null}
      {note || other || !value ? (
        <small className="hint" role="status">
          {note || (other ? `Recorded on the ${device === 'phone' ? 'browser' : 'phone'} screen. Record again for this one.` : 'Open the page, accept cookies or sign in, then record it.')}
        </small>
      ) : null}
    </>
  );
}

/** The input for a text or number field. */
function Input({ field, value, onChange, label }: { field: Field; value: unknown; onChange: (v: unknown) => void; label?: string }): React.JSX.Element {
  if (field.kind === 'number') {
    const empty = field.emptyValue;
    const shown = typeof value === 'number' && Number.isFinite(value) && value !== empty ? value : '';
    return (
      <input
        type="number"
        aria-label={label}
        value={shown}
        min={field.min}
        max={field.max}
        step={field.step ?? 'any'}
        placeholder={empty === undefined ? undefined : 'none'}
        onChange={(e) => {
          const n = e.target.valueAsNumber;
          if (Number.isFinite(n)) onChange(n);
          else if (empty !== undefined && e.target.value === '') onChange(empty);
        }}
      />
    );
  }
  if (field.kind === 'check') return <input type="checkbox" className="check" aria-label={label} checked={value === true} onChange={(e) => onChange(e.target.checked)} />;
  const placeholder = field.kind === 'text' ? field.placeholder : undefined;
  return field.kind === 'multiline' ? (
    <textarea rows={2} className="para" aria-label={label} value={str(value)} onChange={(e) => onChange(e.target.value)} />
  ) : (
    <LineInput label={label} placeholder={placeholder} value={str(value)} onChange={field.kind === 'text' && field.limit !== undefined ? (v) => onChange([...v].slice(0, field.limit).join('')) : onChange} />
  );
}

/**
 * A one-line value in a box that grows by a line when the text does not fit, so none of it is
 * hidden. It stays one line of text: Enter does nothing and pasted line breaks become spaces.
 */
export function LineInput({
  value,
  onChange,
  label,
  className,
  placeholder,
  name,
  onFocus,
  onBlur,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  className?: string;
  placeholder?: string;
  name?: string;
  onFocus?: () => void;
  onBlur?: () => void;
}): React.JSX.Element {
  return (
    <textarea
      rows={1}
      name={name}
      onFocus={onFocus}
      onBlur={onBlur}
      placeholder={placeholder}
      className={`line ${className ?? ''}`}
      aria-label={label}
      value={value}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.preventDefault();
      }}
      onChange={(e) => onChange(e.target.value.replace(/\r?\n/g, ' '))}
    />
  );
}

export function Segmented({
  label,
  options,
  labels,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  labels?: string[];
  value: string;
  onChange: (v: string) => void;
}): React.JSX.Element {
  return (
    // more than four do not fit side by side: they wrap in rows of three
    <div className="seg" role="group" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length > 4 ? 3 : options.length}, 1fr)` }}>
      {options.map((o, i) => (
        <button key={o} type="button" aria-pressed={o === value} onClick={() => onChange(o)}>
          {labels?.[i] ?? o}
        </button>
      ))}
    </div>
  );
}

/** A color picker plus hex box; typing only applies once the text is a complete color. */
export function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }): React.JSX.Element {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <label className="row">
      <span>{label}</span>
      <span className="color">
        <input type="color" value={isHex(value) ? value : '#888888'} onChange={(e) => onChange(e.target.value)} />
        <input
          type="text"
          aria-label={`${label} hex`}
          value={draft}
          spellCheck={false}
          aria-invalid={!isHex(draft)}
          onChange={(e) => {
            setDraft(e.target.value);
            if (isHex(e.target.value)) onChange(e.target.value.toLowerCase());
          }}
          onBlur={() => setDraft(value)}
        />
      </span>
    </label>
  );
}

/** The two screens of a before and after, their labels and where it ends. */
function CompareField({ data, onChange }: { data: Record<string, unknown>; onChange: (key: string, value: unknown, coalesceKey?: string) => void }): React.JSX.Element {
  const ctx = useContext(FieldContext);
  const editImage = useContext(ImageEditContext);
  const before = str(data.compareBefore);
  const after = str(data.compareAfter);
  // two files at once fill both, in order; either way it is one step to undo
  const add = async (key: string, files: File[]): Promise<void> => {
    const keys = files.length > 1 ? ['compareBefore', 'compareAfter'] : [key];
    const names = await Promise.all(keys.map((_, i) => ctx.addImage(files[i]))).catch(() => null);
    const step = `compare:${Date.now()}`;
    names?.forEach((name, i) => onChange(keys[i], name, step));
  };
  const swap = (): void => {
    const step = `compare:${Date.now()}`;
    onChange('compareBefore', after, step);
    onChange('compareAfter', before, step);
  };
  const slot = (key: string, name: Side, value: string): React.JSX.Element => {
    const url = value ? ctx.urlOf(value) : undefined;
    const label = str(data[`${key}Label`]).trim();
    return (
      <DropZone title={name} hint={value && !url ? 'Missing file' : 'Drop a picture'} choose="Choose file…" multiple onFiles={(f) => void add(key, f)}>
        {url
          ? (choose) => (
              <>
                <div className="shot">
                  <img src={url} alt={`${name} screen`} />
                  {label && <b>{label}</b>}
                  <button type="button" aria-label={`Remove ${name} picture`} title="Remove" onClick={() => onChange(key, '')}>
                    ✕
                  </button>
                </div>
                <div className="acts">
                  {editImage && (
                    <button type="button" aria-label={`Edit ${name} picture`} onClick={(e) => editImage(e.currentTarget.getBoundingClientRect(), name)}>
                      Edit…
                    </button>
                  )}
                  <button type="button" aria-label={`Replace ${name} picture`} onClick={choose}>
                    Replace…
                  </button>
                </div>
              </>
            )
          : undefined}
      </DropZone>
    );
  };
  return (
    <div className="comparefield">
      <div className="slots">
        {slot('compareBefore', 'Before', before)}
        {slot('compareAfter', 'After', after)}
      </div>
      {before || after ? (
        <button type="button" onClick={swap}>
          ↔ Swap before and after
        </button>
      ) : (
        <small className="hint">Without them, the card shows sample pictures.</small>
      )}
      <div className="labels">
        {(['Before', 'After'] as const).map((name) => (
          <label className="row" key={name}>
            <span>{name} label</span>
            <input type="text" value={str(data[`compare${name}Label`])} onChange={(e) => onChange(`compare${name}Label`, e.target.value, `compare${name}Label`)} />
          </label>
        ))}
      </div>
      <div className="row">
        <span>Ends on</span>
        <Segmented label="Ends on" options={['half', 'after']} labels={['Half and half', 'After']} value={str(data.compareEnd) || 'half'} onChange={(v) => onChange('compareEnd', v)} />
      </div>
    </div>
  );
}

/** The image block's pictures: one, with room to add a second; with two, each on its own and how they are laid out. */
function PairField({ data, onChange }: { data: Record<string, unknown>; onChange: (key: string, value: unknown, coalesceKey?: string) => void }): React.JSX.Element {
  const ctx = useContext(FieldContext);
  const editImage = useContext(ImageEditContext);
  const first = str(data.image);
  const second = str(data.image2);
  // each change below is one step to undo, however many values it writes
  const set = (values: Record<string, unknown>): void => {
    const step = `pair:${Date.now()}`;
    for (const [key, v] of Object.entries(values)) onChange(key, v, step);
  };
  // two files at once fill both, in order
  const add = async (keys: string[], files: File[]): Promise<void> => {
    const names = await Promise.all(files.slice(0, keys.length).map((f) => ctx.addImage(f))).catch(() => null);
    if (names) set(Object.fromEntries(names.map((name, i) => [keys[i], name])));
  };

  if (!second) {
    return (
      <>
        <ImageField value={first} framed onChange={(v) => onChange('image', v)} onMany={(f) => void add(['image', 'image2'], f)} />
        {first && !isVideoName(first) ? <AddSecond onFiles={(f) => void add(['image2'], f)} /> : <small className="hint">Without one, the card shows a sample picture.</small>}
      </>
    );
  }

  // a framing stays with its picture
  const swap = (): void => set({ image: second, image2: first, imageFrame: data.image2Frame, image2Frame: data.imageFrame });
  // the second moves up when the first goes
  const remove = (n: number): void => set({ ...(n === 1 ? { image: second, imageFrame: data.image2Frame } : {}), image2: '', image2Frame: undefined });
  const slot = (n: number, key: 'image' | 'image2', value: string): React.JSX.Element => {
    const url = value && !isVideoName(value) ? ctx.urlOf(value) : undefined;
    return (
      <DropZone title={`Image ${n}`} hint={value && !url ? 'Missing file' : 'Drop a picture'} choose="Choose file…" onFiles={(f) => void add([key], f)}>
        {url
          ? (choose) => (
              <>
                <div className="shot">
                  <img src={url} alt={`Image ${n}`} />
                  <b>{n}</b>
                  <button type="button" aria-label={`Remove image ${n}`} title="Remove" onClick={() => remove(n)}>
                    ✕
                  </button>
                </div>
                <div className="acts">
                  {editImage && (
                    <button type="button" aria-label={`Edit image ${n}`} onClick={(e) => editImage(e.currentTarget.getBoundingClientRect(), undefined, key)}>
                      Edit…
                    </button>
                  )}
                  <button type="button" aria-label={`Replace image ${n}`} onClick={choose}>
                    Replace…
                  </button>
                </div>
              </>
            )
          : undefined}
      </DropZone>
    );
  };
  return (
    <div className="comparefield pairfield">
      <div className="slots">
        {slot(1, 'image', first)}
        {slot(2, 'image2', second)}
      </div>
      <button type="button" onClick={swap}>
        ↔ Swap images
      </button>
      <PictureLayoutPicker value={str(data.imageLayout) || 'auto'} onChange={(v) => onChange('imageLayout', v)} />
    </div>
  );
}

/** The way to a second picture: pick a file, or drop one on it. */
function AddSecond({ onFiles }: { onFiles: (files: File[]) => void }): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const { over, wrong, take, handlers } = useFileDrop(onFiles);
  return (
    <>
      <button type="button" className={`addsecond ${over ? 'over' : ''}`} {...handlers} onClick={() => input.current?.click()}>
        + Add second image
      </button>
      <small className="hint" role={wrong ? 'alert' : undefined}>
        {wrong ? 'That file is not a picture.' : 'Click or drop a picture here.'}
      </small>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          if (e.target.files) take(e.target.files);
          e.target.value = '';
        }}
      />
    </>
  );
}

/** A card's one picture (or video, with `video`): a drop area while it is empty, then what it has. */
export function ImageField({ value, video, framed, onChange, onMany }: { value: string; video?: boolean; framed?: boolean; onChange: (v: string) => void; /** Takes several files dropped on it while it is empty. */ onMany?: (files: File[]) => void }): React.JSX.Element {
  const ctx = useContext(FieldContext);
  const editImage = useContext(ImageEditContext);
  const preview = useContext(PreviewContext);
  const isVideo = isVideoName(value);
  // a video left from a card that showed it is not something a picture field can show
  const url = value && (video || !isVideo) ? ctx.urlOf(value) : undefined;
  const info = isVideo ? ctx.videoInfo(value) : undefined;
  const fileName = value.slice('assets/'.length).replace(/-[0-9a-f]{8}(?=\.\w+$)/, '');
  // a video that could not be added says why in the top bar
  const add = async (files: File[]): Promise<void> => {
    if (files.length > 1 && onMany) return onMany(files);
    await ctx.addImage(files[0]).then(onChange, () => undefined);
  };
  const empty = isVideo && !video ? 'The video is kept for the Full image card' : value && !url ? `Missing: ${value}` : video ? 'PNG, JPG, GIF, SVG, MP4, MOV or WebM' : 'PNG, JPG, GIF, WebP or SVG';
  return (
    <DropZone title={video ? 'Drop an image or video here' : 'Drop an image here'} hint={empty} video={video} multiple={!!onMany && !url} choose="Choose file…" onFiles={(f) => void add(f)}>
      {url
        ? (choose) => (
            <>
              {isVideo ? <video ref={preview} src={url} muted preload="metadata" /> : <img src={url} alt="" />}
              <div className="bar">
                <small title={framed && !isVideo ? 'Drop another to replace it' : undefined}>{info ? `${fileName} · ${clockText(info.duration)}` : framed && !isVideo && editImage ? fileName : 'Drop another to replace it'}</small>
                {framed && !isVideo && editImage && (
                  <button type="button" onClick={(e) => editImage(e.currentTarget.getBoundingClientRect())}>
                    Edit…
                  </button>
                )}
                <button type="button" onClick={choose}>
                  Replace…
                </button>
                <button type="button" onClick={() => onChange('')}>
                  Remove
                </button>
              </div>
            </>
          )
        : undefined}
    </DropZone>
  );
}

function ImageBox({ value, onChange }: { value: string; onChange: (v: string) => void }): React.JSX.Element {
  const ctx = useContext(FieldContext);
  const input = useRef<HTMLInputElement>(null);
  const url = value ? ctx.urlOf(value) : undefined;
  return (
    <span className="imagebox">
      {value ? (
        url ? (
          <img src={url} alt="" />
        ) : (
          <em className="missing" title={value}>
            missing: {value}
          </em>
        )
      ) : (
        <em>none</em>
      )}
      <button type="button" onClick={() => input.current?.click()}>
        {value ? 'Replace…' : 'Choose…'}
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onChange(await ctx.addImage(file));
        }}
      />
    </span>
  );
}

/** One compact row per item: drag handle, its inputs, remove. */
function ListEditor({ field, value, onChange, path, bare }: Props & { field: Extract<Field, { kind: 'list' }> }): React.JSX.Element {
  const items = Array.isArray(value) ? (value as unknown[]) : [];
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const handles = useRef<(HTMLButtonElement | null)[]>([]);
  const set = (next: unknown[], k?: string): void => onChange(next, k);
  const move = (from: number, to: number): void => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m);
    set(next);
  };
  const full = field.max !== undefined && items.length >= field.max;
  const ctx = useContext(FieldContext);
  // files take a moment to read: they join the list as it is by then
  const latest = useRef(items);
  latest.current = items;
  const addPictures = async (files: File[]): Promise<void> => {
    const names: string[] = [];
    for (const f of files) names.push(await ctx.addImage(f));
    set([...latest.current, ...names].slice(0, field.max));
  };
  const item = field.item;
  // a picture picked in the icon's place has no column of its own
  const subs = item.kind === 'group' ? item.fields.filter((s) => !(s.kind === 'image' && s.withIcon)) : null;
  const pictureKey = item.kind === 'group' ? item.fields.find((s) => s.kind === 'image' && s.withIcon)?.key : undefined;
  const template = `18px ${field.columns ?? '1fr'} ${field.plain ? 28 : 24}px`;
  const least = items.length <= (field.min ?? 0);
  const name = field.itemLabel ?? 'Item';
  const update = (i: number, v: unknown, k?: string): void => set(items.map((x, j) => (j === i ? v : x)), k);
  return (
    <div className="list">
      {bare || field.plain ? null : (
        <div className="listhead">
          <b>{field.label}</b>
          <small>{field.max !== undefined ? `${items.length} of ${field.max}` : items.length || ''}</small>
        </div>
      )}
      {subs && items.length ? (
        <div className="listrow cols" style={{ gridTemplateColumns: template }} aria-hidden="true">
          <span />
          {subs.map((s) => (
            <span key={s.key}>{s.label}</span>
          ))}
          <span />
        </div>
      ) : null}
      {items.map((it, i) => (
        <div
          className={`listrow ${over === i && drag !== null && drag !== i ? 'over' : ''}`}
          style={{ gridTemplateColumns: template }}
          key={i}
          onDragOver={(e) => {
            if (drag === null) return;
            e.preventDefault();
            setOver(i);
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (drag !== null) move(drag, i);
            setDrag(null);
            setOver(null);
          }}
        >
          <button
            type="button"
            className="grip"
            ref={(el) => {
              handles.current[i] = el;
            }}
            draggable
            aria-label={`Move ${name.toLowerCase()} ${i + 1} (drag, or use the arrow keys)`}
            title="Drag to reorder"
            onDragStart={(e) => {
              setDrag(i);
              e.dataTransfer.effectAllowed = 'move';
              if (e.currentTarget.parentElement) e.dataTransfer.setDragImage(e.currentTarget.parentElement, 8, 14);
            }}
            onDragEnd={() => {
              setDrag(null);
              setOver(null);
            }}
            onKeyDown={(e) => {
              const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
              if (!d || i + d < 0 || i + d >= items.length) return;
              e.preventDefault();
              move(i, i + d);
              handles.current[i + d]?.focus();
            }}
          >
            ⋮⋮
          </button>
          {subs ? (
            subs.map((s) =>
              s.kind === 'select' && s.icons && pictureKey ? (
                <IconPicker
                  key={s.key}
                  label={`${name} ${i + 1} ${s.label.toLowerCase()}`}
                  icon={str(obj(it)[s.key])}
                  image={str(obj(it)[pictureKey])}
                  onChange={(icon, image) => update(i, { ...obj(it), [s.key]: icon, [pictureKey]: image })}
                />
              ) : (
              <Input
                key={s.key}
                field={s}
                label={`${name} ${i + 1} ${s.label}`}
                value={obj(it)[s.key]}
                onChange={(v) => update(i, { ...obj(it), [s.key]: v }, `${path}[${i}].${s.key}`)}
              />
              ),
            )
          ) : item.kind === 'image' ? (
            <ImageBox value={str(it)} onChange={(v) => update(i, v)} />
          ) : (
            <Input field={item} label={`${name} ${i + 1}`} value={it} onChange={(v) => update(i, v, `${path}[${i}]`)} />
          )}
          <button
            type="button"
            className={field.plain ? 'trash' : 'del'}
            title="Remove"
            aria-label={`Remove ${name.toLowerCase()} ${i + 1}`}
            disabled={least}
            onClick={() => set(items.filter((_, j) => j !== i))}
          >
            {field.plain ? <TrashIcon /> : '✕'}
          </button>
        </div>
      ))}
      {item.kind === 'image' ? (
        full ? null : <DropZone title={`Drop ${name.toLowerCase()}s here`} hint="Several at once, added in order" multiple onFiles={(f) => void addPictures(f)} />
      ) : full && field.hideFull ? null : (
        <button type="button" className="add" disabled={full} onClick={() => set([...items, defaultFor(item)])}>
          + Add {name.toLowerCase()}
        </button>
      )}
    </div>
  );
}
