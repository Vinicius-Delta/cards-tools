/**
 * The export screen: how to export on the right, and in place of the card list and stage, what will
 * come out. MP4 keeps the video preview, with each part's length under it; GIF picks a card or a
 * few; PNG shows the pictures; HTML shows the page.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { faceSize } from '../cards/kit';
import * as THREE from 'three';
import { DeckScene } from '../engine/deck';
import { CLOSING_HOLD, loopLength, type Part } from '../engine/timeline';
import { FORMAT_SIZE, type DeckSpec } from '../engine/types';
import { mountPlayer, type Player } from '../player/player';
import { isVideoName } from '../project/media';
import { shownCards, toDeckSpec, type Project, type ProjectCard } from '../project/schema';
import { GIF_LIMIT, GIF_MAX_CARDS, gifSize, sequenceSpec, type GifPlan } from './gif';
import { examplesLeft, type Example } from './examples';
import { FormatPicker } from './Inspector';
import { cardSummary, type Edit } from './Panels';
import { Preview, type PngKind } from './preview';
import { pngNames, postCount } from './names';
import { cardFace, faceThumb } from './thumbs';
import { Sizer } from './Sizer';

export type ExportAs = 'mp4' | 'gif' | 'png' | 'html';

export interface ExportChoice {
  as: ExportAs;
  gifMode: 'one' | 'sequence';
  /** The picked card ids; null until the person picks, which follows the selected card. */
  one: string | null;
  sequence: string[] | null;
  pngKind: PngKind;
  /** The video, or the GIF of several cards, goes back to how it began before it ends. */
  loopMp4: boolean;
  loopGif: boolean;
}

/** What each picture can show, for a video's formats and for a 4:5 post. */
const PNG_SHOWS: [PngKind, string][] = [['frame', 'Video frame'], ['card', 'Card only']];
const POST_SHOWS: [PngKind, string][] = [['post', 'Full card'], ['captioned', 'With caption']];

export const FIRST_CHOICE: ExportChoice = { as: 'mp4', gifMode: 'one', one: null, sequence: null, pngKind: 'frame', loopMp4: false, loopGif: true };

type UrlOf = (asset: string) => string | undefined;

const seconds = (s: number): string => `${s.toFixed(1)} s`;

/** Positions (in the video) of the cards a GIF takes. */
export function gifPicks(project: Project, choice: ExportChoice, selected: string | null, parts: Part[] | null): number[] {
  const cards = shownCards(project);
  if (!cards.length) return [];
  const from = Math.max(0, cards.findIndex((c) => c.id === selected));
  if (choice.gifMode === 'one') {
    const at = cards.findIndex((c) => c.id === choice.one);
    return [at >= 0 ? at : from];
  }
  if (choice.sequence) return cards.flatMap((c, i) => (choice.sequence!.includes(c.id) ? [i] : [])).slice(0, GIF_MAX_CARDS);
  // to begin with: the selected card and what follows it, as far as the limit allows
  const picks = [from];
  // the first one is in place from the start, without its way in; the way back to it counts too
  const first = parts?.[from];
  let total = (first ? first.end - first.start - Math.max(0, first.lead - 0.3) : 0) + (choice.loopGif ? loopLength(false, false, project.transition) : 0);
  for (let i = from + 1; i < cards.length && picks.length < GIF_MAX_CARDS && parts?.[i]; i++) {
    total += parts[i].end - parts[i].start;
    if (total > GIF_LIMIT) break;
    picks.push(i);
  }
  return picks;
}

// ---- right panel ----------------------------------------------------------------------------------
export function ExportPanel({
  project,
  preview,
  choice,
  onChoice,
  gif,
  canExport,
  onExport,
  edit,
  onFix,
}: {
  project: Project;
  preview: Preview;
  choice: ExportChoice;
  onChoice: (c: ExportChoice) => void;
  /** The GIF as it stands: its length in seconds, or null while it is being worked out. */
  gif: { plan: GifPlan; length: number } | null;
  canExport: boolean;
  onExport: () => void;
  edit: Edit;
  onFix: (where: Example['where']) => void;
}): React.JSX.Element {
  const duration = useSyncExternalStore(preview.subscribe, () => preview.duration);
  const { width, height } = FORMAT_SIZE[project.format];
  const count = shownCards(project).length;
  // 4:5 is a post: its pictures are one per card, the card filling each
  const post = project.format === '4:5';
  const files = post ? postCount(project) : choice.pngKind === 'card' || !count ? count : count + (project.intro.hidden ? 0 : 1) + (project.outro.hidden ? 0 : 1);
  const face = faceSize(project.format);
  const png = choice.pngKind === 'card' ? `${face.w} × ${face.h}` : `${width} × ${height}`;
  const options: { as: ExportAs; name: string; note: string }[] = [
    { as: 'mp4', name: 'Video (MP4)', note: `${width} × ${height} · 30 fps${count ? ` · ${seconds(duration)}` : ''}` },
    { as: 'gif', name: 'GIF', note: `Loops · up to ${GIF_LIMIT} s` },
    { as: 'png', name: 'Images (PNG)', note: `${png} · ${files} ${files === 1 ? 'file' : 'files'}` },
    { as: 'html', name: 'Web page (HTML)', note: 'One file · opens in a browser' },
  ];
  const over = choice.as === 'gif' && !!gif && gif.length > GIF_LIMIT + 0.001;
  const label = choice.as === 'png' ? `Export ${files} ${files === 1 ? 'PNG' : 'PNGs'}` : `Export ${choice.as.toUpperCase()}`;
  const ends = choice.as === 'mp4' || choice.as === 'html' || (choice.as === 'png' && choice.pngKind !== 'card');
  // a GIF takes only the cards picked for it
  const taken = choice.as !== 'gif' || !gif ? undefined : gif.plan.kind === 'card' ? [gif.plan.index] : gif.plan.spec.cards.map((c, i) => c.number?.index ?? i);
  const examples = examplesLeft(project, ends, taken);
  const ready = canExport && (choice.as !== 'gif' || (!!gif && !over));
  // one card has nothing to come back from
  const sequence = choice.as === 'gif' && choice.gifMode === 'sequence' && !(gif?.plan.kind === 'sequence' && gif.plan.spec.cards.length < 2);
  const ends2 = choice.as === 'mp4' ? { opening: !project.intro.hidden, closing: !project.outro.hidden } : { opening: false, closing: false };
  const back = loopLength(ends2.opening, ends2.closing, project.transition);
  const loop =
    (choice.as === 'mp4' && (count > 1 || (ends2.opening && ends2.closing))) || sequence
      ? {
          on: choice.as === 'mp4' ? choice.loopMp4 : choice.loopGif,
          title: ends2.opening && ends2.closing ? 'Loop back to the opening' : ends2.opening || ends2.closing ? 'Loop back to the start' : 'Loop back to the first card',
          does: ends2.opening && ends2.closing ? 'Closing turns into the opening.' : ends2.opening || ends2.closing ? 'Ends where it begins.' : 'Last card turns into the first.',
        }
      : null;
  return (
    <div className="exportpanel">
      <div className="inspector-body">
        {examples.length ? (
          <div className="examples" role="status">
            <b>{examples.length === 1 ? '1 thing is' : `${examples.length} things are`} still the example</b>
            <ul>
              {examples.map((x) => (
                <li key={x.text}>
                  <span title={x.text}>{x.text}</span>
                  <button type="button" aria-label={`Edit ${x.text}`} onClick={() => onFix(x.where)}>
                    Edit
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <FormatPicker project={project} edit={edit} />
        <fieldset className="exportas">
          <legend>Export as</legend>
          {options.map((o) => (
            <label key={o.as}>
              <input type="radio" name="export-as" checked={choice.as === o.as} onChange={() => onChoice({ ...choice, as: o.as })} />
              <span>
                <b>{o.name}</b>
                <small>{o.note}</small>
              </span>
            </label>
          ))}
        </fieldset>
        {choice.as === 'gif' ? (
          <div className="exportopt">
            <span id="gif-what">What goes in</span>
            <div className="seg" role="group" aria-labelledby="gif-what">
              {(['one', 'sequence'] as const).map((m) => (
                <button key={m} type="button" aria-pressed={choice.gifMode === m} onClick={() => onChoice({ ...choice, gifMode: m })}>
                  {m === 'one' ? 'One card' : 'Sequence'}
                </button>
              ))}
            </div>
            <small>Loops forever. {GIF_LIMIT} s at most.</small>
          </div>
        ) : null}
        {loop ? (
          <button type="button" role="switch" aria-checked={loop.on} className="looprow" onClick={() => onChoice(choice.as === 'mp4' ? { ...choice, loopMp4: !loop.on } : { ...choice, loopGif: !loop.on })}>
            <span>
              <b>{loop.title}</b>
              <small>
                {loop.does} +{seconds(back)}
              </small>
            </span>
            <i aria-hidden="true" />
          </button>
        ) : null}
        {choice.as === 'png' ? (
          <div className="exportopt">
            <span id="png-what">Each picture shows</span>
            <div className="seg" role="group" aria-labelledby="png-what">
              {(post ? POST_SHOWS : PNG_SHOWS).map(([k, name]) => (
                <button key={k} type="button" aria-pressed={choice.pngKind === k} onClick={() => onChoice({ ...choice, pngKind: k })}>
                  {name}
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
      <footer>
        {over ? <p role="status">Over {GIF_LIMIT} s. {choice.gifMode === 'sequence' ? 'Uncheck a card to export' : 'Shorten the card to export'}</p> : null}
        <button type="button" className="primary" disabled={!ready} title={canExport ? undefined : 'Needs the desktop app and at least one card'} onClick={onExport}>
          {label}
        </button>
      </footer>
    </div>
  );
}

// ---- pictures of the video, for the strips and the PNG grid ---------------------------------------
interface Shot {
  name: string;
  url: string;
  /** The part it shows: a card's id, '@opening' or '@closing' (frames only). */
  key?: string;
}

const NONE: Shot[] = [];

/** The pictures drawn so far, and how far the drawing is. */
interface Drawing {
  shots: Shot[];
  /** How many there will be; 0 until that is known. */
  total: number;
  done: boolean;
  /** Why they could not be drawn. */
  error?: string;
}

const NOTHING: Drawing = { shots: NONE, total: 0, done: false };

/** The video's pictures at rest (or the cards alone), drawn off screen a moment after edits stop. */
export function useShots(project: Project, urlOf: UrlOf, kind: PngKind, longSide: number): Shot[] {
  return useDrawing(project, urlOf, kind, longSide).shots;
}

/**
 * As `useShots`, saying how far it is. The first pictures of a format and kind come one by one, as a
 * long deck takes a while; after an edit the old ones stay until the new ones are all there.
 */
function useDrawing(project: Project, urlOf: UrlOf, kind: PngKind, longSide: number): Drawing {
  const [made, setMade] = useState<Drawing & { of: string }>({ ...NOTHING, of: '' });
  const of = `${project.format} ${kind}`;
  const latest = useRef(made);
  latest.current = made;
  const drawer = useRef<Preview | null>(null);
  useEffect(() => {
    const p = new Preview(document.createElement('canvas'), null);
    drawer.current = p;
    return () => {
      drawer.current = null;
      p.dispose();
      p.renderer.forceContextLoss();
    };
  }, []);
  useEffect(() => {
    let live = true;
    const show = (d: Drawing): void => setMade({ ...d, of });
    const handle = window.setTimeout(() => {
      const p = drawer.current;
      if (!p || !shownCards(project).length) return show({ shots: NONE, total: 0, done: true });
      const oneByOne = !(latest.current.of === of && latest.current.done);
      const out: Shot[] = [];
      let total = 0;
      // the pictures come in the video's order
      const keys = [project.intro.hidden ? null : '@opening', ...shownCards(project).map((c) => c.id), project.outro.hidden ? null : '@closing'].filter((k): k is string => k !== null);
      void (async () => {
        if (oneByOne) show({ shots: NONE, total: 0, done: false });
        const full = FORMAT_SIZE[project.format];
        const k = longSide / Math.max(full.width, full.height);
        p.setFormat(project.format);
        await p.setDeck(toDeckSpec(project, urlOf));
        if (!live) return;
        await p.exportPngs(
          kind,
          { width: Math.round(full.width * k), height: Math.round(full.height * k) },
          async (name, bytes) => {
            // an edit or another choice since: the rest is not wanted
            if (!live) throw new Error('stale');
            out.push({ name, url: URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'image/png' })), key: kind === 'frame' ? keys[out.length] : undefined });
            if (oneByOne) show({ shots: out.slice(), total, done: false });
          },
          pngNames(project),
          (_, count) => (total = count),
        );
        if (live) show({ shots: out, total: out.length, done: true });
      })().catch((err: unknown) => {
        if (!live) return;
        console.error('The pictures could not be drawn', err);
        show({ shots: out, total, done: true, error: err instanceof Error ? err.message : String(err) });
      });
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(handle);
    };
  }, [project, urlOf, kind, longSide]);
  // a picture is let go of once it is no longer among those shown
  const held = useRef<Shot[]>(NONE);
  useEffect(() => {
    const now = new Set(made.shots.map((s) => s.url));
    held.current.forEach((s) => now.has(s.url) || URL.revokeObjectURL(s.url));
    held.current = made.shots;
  }, [made]);
  useEffect(() => () => held.current.forEach((s) => URL.revokeObjectURL(s.url)), []);
  // pictures of the other format or kind are not shown as this one while the new ones are drawn
  return made.of === of ? made : NOTHING;
}

// ---- MP4: how long each part is -------------------------------------------------------------------
/** A length box: what is typed is taken on leaving it or on Enter. */
function LengthInput({ label, value, disabled, onSet }: { label: string; value: number; disabled?: boolean; onSet: (v: number) => void }): React.JSX.Element {
  const [text, setText] = useState<string | null>(null);
  const commit = (): void => {
    if (text === null) return;
    const n = Number(text.replace(',', '.'));
    if (text.trim() && Number.isFinite(n)) onSet(n);
    setText(null);
  };
  return (
    <span className="length">
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        disabled={disabled}
        value={text ?? value.toFixed(1)}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          else if (e.key === 'Escape') setText(null);
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            onSet(Math.round((value + (e.key === 'ArrowUp' ? 0.1 : -0.1)) * 10) / 10);
            setText(null);
          }
        }}
      />
      s
    </span>
  );
}

interface Item {
  key: string;
  number: string;
  name: string;
  part: Part;
  edited: boolean;
  /** A card with a video lasts as long as the video does. */
  video: boolean;
  seek: number;
}

const DurationItem = memo(function DurationItem({
  item,
  shot,
  active,
  onSeek,
  onSet,
}: {
  item: Item;
  shot: string | undefined;
  active: boolean;
  onSeek: (t: number) => void;
  onSet: (key: string, length: number | null) => void;
}): React.JSX.Element {
  const length = item.part.end - item.part.start;
  return (
    <li className={active ? 'on' : ''}>
      <button type="button" className="shot" aria-label={`Show ${item.name}`} onClick={() => onSeek(item.seek)}>
        {shot ? <img src={shot} alt="" /> : null}
      </button>
      <span className="name">
        {item.number ? <i>{item.number}</i> : null}
        {item.name}
      </span>
      <small>Duration</small>
      <LengthInput label={`${item.name} duration in seconds`} value={length} disabled={item.video} onSet={(v) => onSet(item.key, v)} />
      {item.video ? (
        <small>video</small>
      ) : item.edited ? (
        <button type="button" className="auto" onClick={() => onSet(item.key, null)}>
          ↺ Auto ({seconds(item.part.auto)})
        </button>
      ) : (
        <small>auto</small>
      )}
    </li>
  );
});

export function DurationStrip({
  project,
  preview,
  urlOf,
  edit,
  onSeek,
}: {
  project: Project;
  preview: Preview;
  urlOf: UrlOf;
  edit: Edit;
  /** The person moved the video here. */
  onSeek: () => void;
}): React.JSX.Element | null {
  const shots = useShots(project, urlOf, 'frame', 360);
  const playingAt = useSyncExternalStore(preview.subscribe, () => {
    const p = preview.parts;
    if (!p) return '';
    const t = preview.time;
    const all = [p.opening, ...p.cards, p.closing];
    return `${preview.deckNumber} ${all.findIndex((x) => x && t >= x.start && t < x.end)}`;
  });
  const parts = preview.parts;
  const rest = preview.rest;
  const cards = shownCards(project);
  const items: (Item | null)[] = useMemo(() => {
    if (!parts || !rest || parts.cards.length !== cards.length) return [];
    const videoCard = (c: ProjectCard): boolean => c.type === 'full-image' && isVideoName(c.data.image);
    return [
      parts.opening && { key: '@opening', number: '', name: 'Opening', part: parts.opening, edited: !!project.intro.hold, video: false, seek: rest.opening ?? 0 },
      ...cards.map((c, i) => ({
        key: c.id,
        number: String(i + 1),
        name: cardSummary(c),
        part: parts.cards[i],
        edited: Math.abs(parts.cards[i].end - parts.cards[i].start - parts.cards[i].auto) > 0.05,
        video: videoCard(c),
        seek: rest.cards[i],
      })),
      parts.closing && { key: '@closing', number: '', name: 'Closing', part: parts.closing, edited: Math.abs(project.outro.hold - CLOSING_HOLD) > 0.001, video: false, seek: rest.closing ?? 0 },
    ];
    // playingAt changes with the deck, whose parts are read here
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, playingAt.split(' ')[0]]);

  const latest = useRef(items);
  latest.current = items;
  const actions = useMemo(
    () => ({
      seek: (t: number): void => {
        onSeek();
        preview.pause();
        preview.seek(t);
      },
      /** `length` null goes back to automatic. */
      set: (key: string, length: number | null): void => {
        const item = latest.current.find((x) => x?.key === key);
        if (!item) return;
        const { part } = item;
        const wanted = length === null ? part.auto : Math.max(part.least, length);
        const automatic = length === null || Math.abs(wanted - part.auto) < 0.05;
        edit((d) => {
          if (key === '@opening') d.intro.hold = automatic ? undefined : wanted - part.auto;
          else if (key === '@closing') d.outro.hold = automatic ? CLOSING_HOLD : Math.round((wanted - part.lead) * 100) / 100;
          else {
            const card = d.cards.find((c) => c.id === key);
            // a card cannot be shorter than it takes to show its content
            if (card) card.hold = automatic ? undefined : Math.round((wanted - part.lead) * 100) / 100;
          }
        }, `length:${key}`);
      },
    }),
    [preview, edit, onSeek],
  );

  if (!cards.length) return null;
  const activeAt = Number(playingAt.split(' ')[1] ?? -1);
  return (
    <section className="xstrip" aria-label="Duration of each part">
      <Sizer kind="grow" />
      <header>
        <h4>Cards</h4>
        <b>{seconds(preview.duration)} total</b>
        {preview.loopSeconds ? (
          <span className="loopback">
            ↻ {seconds(preview.loopSeconds)} back to the {project.intro.hidden ? 'start' : 'opening'}
          </span>
        ) : null}
        <span>Auto follows animation and reading time. Never shorter than the animation.</span>
      </header>
      <ul className={project.format === '16:9' ? 'wide' : 'tall'}>
        {items.map((item, k) => {
          if (!item) return null;
          // the pictures come in the same order, without the parts that are hidden
          const shot = shots[items.slice(0, k).filter(Boolean).length];
          return <DurationItem key={item.key} item={item} shot={shot?.url} active={k === activeAt} onSeek={actions.seek} onSet={actions.set} />;
        })}
      </ul>
    </section>
  );
}

// ---- GIF ------------------------------------------------------------------------------------------
/** The GIF playing: a few cards in the video's frame, or one card on a see-through ground. */
function GifScreen({ plan, onParts }: { plan: GifPlan; onParts: (parts: Part[], back: number) => void }): React.JSX.Element {
  const holder = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const box = holder.current!;
    const canvas = document.createElement('canvas');
    box.appendChild(canvas);
    let live = true;
    let stop = (): void => undefined;
    const failed = (e: unknown): void => setError(e instanceof Error ? e.message : String(e));
    setError('');
    if (plan.kind === 'sequence') {
      const p = new Preview(canvas, box);
      p.setFormat(plan.spec.format ?? '9:16');
      p.layout();
      void p
        .setDeck(plan.spec)
        .then(() => {
          if (!live || !p.parts) return;
          onParts(p.parts.cards, p.loopSeconds);
          p.play(0);
        })
        .catch(failed);
      stop = () => {
        p.dispose();
        p.renderer.forceContextLoss();
      };
    } else {
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
      const deck = new DeckScene(plan.spec, renderer.capabilities.getMaxAnisotropy());
      let raf = 0;
      const size = gifSize(plan);
      const fit = (): void => {
        const k = Math.min(box.clientWidth / size.width, box.clientHeight / size.height);
        canvas.style.width = `${Math.floor(size.width * k)}px`;
        canvas.style.height = `${Math.floor(size.height * k)}px`;
        renderer.setPixelRatio(window.devicePixelRatio);
        renderer.setSize(Math.max(2, Math.floor(size.width * k)), Math.max(2, Math.floor(size.height * k)), false);
        shown = '';
      };
      let shown = '';
      const watch = new ResizeObserver(fit);
      watch.observe(box);
      fit();
      void deck
        .prepare()
        .then(() => {
          if (!live) return;
          const start = performance.now();
          const tick = (now: number): void => {
            raf = requestAnimationFrame(tick);
            const t = ((now - start) / 1000) % plan.seconds;
            const sig = deck.cardSignature(plan.index, t);
            if (sig === shown) return;
            deck.renderCard(renderer, plan.index, t);
            shown = sig;
          };
          raf = requestAnimationFrame(tick);
        })
        .catch(failed);
      stop = () => {
        cancelAnimationFrame(raf);
        watch.disconnect();
        deck.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
      };
    }
    return () => {
      live = false;
      stop();
      canvas.remove();
    };
  }, [plan, onParts]);
  return (
    <div className={`gifstage ${plan.kind}`}>
      <div className="holder" ref={holder} />
      <span className="loop">Loop</span>
      {error ? <p role="alert">{error}</p> : null}
    </div>
  );
}

/** A card's face, small. */
function CardThumb({ project, position, urlOf }: { project: Project; position: number; urlOf: UrlOf }): React.JSX.Element {
  const [url, setUrl] = useState('');
  const card = shownCards(project)[position];
  const at = project.cards.indexOf(card);
  useEffect(() => {
    let live = true;
    const handle = window.setTimeout(() => {
      void faceThumb(cardFace(project, card.id, urlOf, at)).then((p) => live && setUrl(p.url));
    }, 120);
    return () => {
      live = false;
      window.clearTimeout(handle);
    };
  }, [project, card, at, urlOf]);
  return url ? <img src={url} alt="" /> : <span className="blank" />;
}

export function GifView({
  project,
  preview,
  urlOf,
  selected,
  choice,
  onChoice,
  onGif,
}: {
  project: Project;
  preview: Preview;
  urlOf: UrlOf;
  selected: string | null;
  choice: ExportChoice;
  onChoice: (c: ExportChoice) => void;
  onGif: (gif: { plan: GifPlan; length: number } | null) => void;
}): React.JSX.Element {
  const deckNumber = useSyncExternalStore(preview.subscribe, () => preview.deckNumber);
  const cards = shownCards(project);
  // the project as of a moment after the last edit, as for the main preview
  const [settled, setSettled] = useState(project);
  useEffect(() => {
    const handle = window.setTimeout(() => setSettled(project), 200);
    return () => window.clearTimeout(handle);
  }, [project]);
  const deckLengths = useMemo(() => (preview.parts && preview.parts.cards.length === cards.length ? preview.parts.cards : null), [deckNumber, cards.length, preview]);
  const picks = useMemo(() => gifPicks(project, choice, selected, deckLengths), [project, choice, selected, deckLengths]);
  const picked = picks.map((i) => cards[i]?.id).join(' ');

  const [sequence, setSequence] = useState<{ parts: Part[]; back: number }>({ parts: [], back: 0 });
  const onParts = useCallback((parts: Part[], back: number) => setSequence({ parts, back }), []);
  const plan = useMemo((): GifPlan | null => {
    const shown = shownCards(settled);
    const at = picked.split(' ').map((id) => shown.findIndex((c) => c.id === id)).filter((i) => i >= 0);
    if (!at.length) return null;
    const spec: DeckSpec = toDeckSpec(settled, urlOf);
    const playsVideo = isVideoName(shown[at[0]].data.image) && shown[at[0]].type === 'full-image';
    // a video needs the whole frame: by itself it is a sequence of one
    if (choice.gifMode === 'one' && !playsVideo) {
      const part = deckLengths?.[at[0]];
      return part ? { kind: 'card', spec, index: at[0], seconds: Math.round((part.end - part.start) * 100) / 100 } : null;
    }
    return { kind: 'sequence', spec: { ...sequenceSpec(spec, at), loop: choice.gifMode === 'sequence' && choice.loopGif && at.length > 1 } };
  }, [settled, picked, choice.gifMode, choice.loopGif, deckLengths, urlOf]);

  useEffect(() => setSequence({ parts: [], back: 0 }), [plan]);
  const lengths = !plan ? [] : plan.kind === 'card' ? [plan.seconds] : sequence.parts.map((p) => p.end - p.start);
  const back = plan?.kind === 'sequence' ? sequence.back : 0;
  const total = lengths.reduce((a, b) => a + b, 0) + back;
  const known = !!plan && lengths.length > 0;
  useEffect(() => onGif(known ? { plan: plan!, length: total } : null), [plan, total, known, onGif]);
  useEffect(() => () => onGif(null), [onGif]);

  const toggle = (id: string): void => {
    if (choice.gifMode === 'one') return onChoice({ ...choice, one: id });
    const now = picks.map((i) => cards[i].id);
    const next = now.includes(id) ? now.filter((x) => x !== id) : now.length < GIF_MAX_CARDS ? [...now, id] : now;
    if (next.length) onChoice({ ...choice, sequence: next });
  };
  const over = total > GIF_LIMIT + 0.001;
  const scale = Math.max(GIF_LIMIT, total);
  const full = choice.gifMode === 'sequence' && picks.length >= GIF_MAX_CARDS;
  return (
    <>
      {plan ? <GifScreen plan={plan} onParts={onParts} /> : <div className="gifstage" />}
      <div className={`giflength${over ? ' over' : ''}`}>
        <small>GIF length</small>
        <p>
          <b>{known ? seconds(total) : '…'}</b>
          <span>{over ? `${seconds(total - GIF_LIMIT)} over the ${GIF_LIMIT} s limit` : `of ${GIF_LIMIT} s`}</span>
        </p>
        <div className="bar">
          {lengths.map((s, k) => (
            <span key={k} style={{ width: `${(s / scale) * 100}%` }}>
              Card {(picks[k] ?? 0) + 1} · {seconds(s)}
            </span>
          ))}
          {back ? (
            <span className="loopback" style={{ width: `${(back / scale) * 100}%` }} title="Back to the first card">
              ↻ {seconds(back)}
            </span>
          ) : null}
          <i style={over ? { left: `${(GIF_LIMIT / scale) * 100}%` } : undefined} aria-hidden="true">
            {GIF_LIMIT} s limit
          </i>
        </div>
      </div>
      <section className="xstrip" aria-label="Cards in the GIF">
        <Sizer kind="grow" />
        <header>
          <h4>Cards</h4>
          <b>{choice.gifMode === 'one' ? 'Pick one card' : `${picks.length} of ${GIF_MAX_CARDS} chosen`}</b>
          {full ? <span>{GIF_MAX_CARDS} is the maximum. Uncheck one to pick another.</span> : null}
        </header>
        <ul className={project.format === '16:9' ? 'wide pick' : 'tall pick'}>
          {cards.map((c, i) => {
            const k = picks.indexOf(i);
            const on = k >= 0;
            const own = on && plan?.kind === 'sequence' ? lengths[k] : undefined;
            const part = deckLengths?.[i];
            return (
              <li key={c.id} className={on ? 'on' : full ? 'off' : ''}>
                <button type="button" role={choice.gifMode === 'one' ? 'radio' : 'checkbox'} aria-checked={on} aria-label={`Card ${i + 1}: ${cardSummary(c)}`} disabled={!on && full} onClick={() => toggle(c.id)}>
                  <CardThumb project={project} position={i} urlOf={urlOf} />
                  <em aria-hidden="true">{on ? (choice.gifMode === 'one' ? '✓' : k + 1) : ''}</em>
                </button>
                <span className="name">
                  <i>{i + 1}</i>
                  {cardSummary(c)}
                </span>
                <small>{own !== undefined ? seconds(own) : part ? seconds(part.end - part.start) : ''}</small>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

// ---- PNG ------------------------------------------------------------------------------------------
export function PngView({ project, urlOf, kind }: { project: Project; urlOf: UrlOf; kind: PngKind }): React.JSX.Element {
  const { shots, total, done, error } = useDrawing(project, urlOf, kind, 640);
  const ends = kind !== 'card' && (!project.intro.hidden || !project.outro.hidden);
  const pairs = (kind === 'post' || kind === 'captioned') && postCount(project) > shownCards(project).length + (project.intro.hidden ? 0 : 1) + (project.outro.hidden ? 0 : 1);
  return (
    <section className="pnggrid" aria-label="Pictures">
      <header>
        <b role="status">{done ? `${shots.length} ${shots.length === 1 ? 'picture' : 'pictures'}` : total ? `Drawing pictures: ${shots.length} of ${total}` : 'Drawing pictures…'}</b>
        <span>{kind === 'card' ? 'One per card, with see-through corners' : `One per card${ends ? ', with opening and closing' : ''}${pairs ? ' · Before / after makes two' : ''}`}</span>
      </header>
      {error ? <p role="alert">The preview could not be drawn: {error}</p> : null}
      <ul className={`${project.format === '16:9' ? 'wide' : 'tall'} ${kind}`}>
        {shots.map((s) => (
          <li key={s.name}>
            <img src={s.url} alt="" />
            <small title={s.name}>{s.name}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---- HTML -----------------------------------------------------------------------------------------
export function HtmlView({ project, urlOf, selected, fileName }: { project: Project; urlOf: UrlOf; selected: string | null; fileName: string }): React.JSX.Element {
  const holder = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const latest = useRef(selected);
  latest.current = selected;
  useEffect(() => {
    let live = true;
    let player: Player | null = null;
    const box = document.createElement('div');
    box.style.height = '100%';
    const handle = window.setTimeout(() => {
      if (!shownCards(project).length) return;
      holder.current!.replaceChildren(box);
      const spec = toDeckSpec(project, urlOf);
      const at = shownCards(project).findIndex((c) => c.id === latest.current);
      setError('');
      void mountPlayer(box, spec, { keys: false, start: Math.max(0, at) + (project.intro.hidden ? 0 : 1) })
        .then((p) => {
          if (live) player = p;
          else p.destroy();
        })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(handle);
      player?.destroy();
      box.remove();
    };
  }, [project, urlOf]);
  return (
    <section className="htmlview" aria-label="Web page preview">
      <div className="browser">
        <header>
          <i />
          <i />
          <i />
          <span>{fileName}</span>
        </header>
        <div className="body" ref={holder} />
      </div>
      <p role={error ? 'alert' : undefined}>{error || 'In the file, the arrows show while the mouse moves; the ← → keys work too.'}</p>
    </section>
  );
}
