import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { SlideDeck } from '../../electron/slides';
import { cardSpec, uid, type Project, type ProjectCard } from '../project/schema';
import { planSlide, slideCards, type SlideChoice, type SlideMode } from '../project/from-slides';
import { FieldContext } from './Fields';
import type { PasteMode } from './PasteText';
import { faceThumb } from './thumbs';

export type DocumentKind = 'pptx' | 'pdf';

/** The words of each kind of file. */
const KINDS = {
  pptx: {
    title: 'From PowerPoint',
    named: /\.pptx$/i,
    accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation',
    wrong: 'That is not a .pptx file. An old .ppt can be saved as .pptx in PowerPoint.',
    unit: 'slide',
    picture: 'Slide picture',
    starts: 'Charts and diagrams start as pictures.',
    left: 'Animations, transitions, video and speaker notes are left out.',
    drop: 'Drop your PowerPoint here',
    hint: 'A .pptx file. Each slide becomes a card. The file stays on your computer.',
  },
  pdf: {
    title: 'From PDF',
    named: /\.pdf$/i,
    accept: '.pdf,application/pdf',
    wrong: 'That is not a .pdf file.',
    unit: 'page',
    picture: 'Page picture',
    starts: 'Charts and tables start as pictures.',
    left: 'A PDF has no slide structure, so check titles and order before you create.',
    drop: 'Drop your PDF here',
    hint: 'A .pdf file. Its pages become cards. The file stays on your computer.',
  },
};

export const IMPORT_NAME = /\.(pptx|pdf)$/i;
export const kindOf = (name: string): DocumentKind => (KINDS.pdf.named.test(name) ? 'pdf' : 'pptx');
const cap = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
/** Past this a file is mostly video, which is left out anyway. */
const MOST_BYTES = 300 * 1024 * 1024;

interface Drawn {
  picture: string;
  image?: string;
}

const why = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '') : String(e));

/** A .pptx file or a PDF, slide by slide: what each would become, chosen before anything is created. */
export function FromDocument({
  kind,
  project,
  initial,
  onClose,
  onCreate,
}: {
  kind: DocumentKind;
  project: Project;
  /** A file that was dropped on the window. */
  initial: File | null;
  onClose: () => void;
  onCreate: (cards: ProjectCard[], mode: PasteMode) => void;
}): React.JSX.Element {
  const say = KINDS[kind];
  const [name, setName] = useState('');
  const [deck, setDeck] = useState<SlideDeck | null>(null);
  const [drawn, setDrawn] = useState<Record<number, Drawn>>({});
  const [modes, setModes] = useState<Record<number, SlideMode>>({});
  const [out, setOut] = useState<ReadonlySet<number>>(new Set());
  const [error, setError] = useState('');
  const [mode, setMode] = useState<PasteMode>('add');
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const ctx = useContext(FieldContext);
  const { urlOf } = ctx;
  const wide = project.format === '16:9';
  const base = mode === 'add' ? project.cards.length : 0;
  /** Which file is being read: another one, or closing, drops the work on the last. */
  const run = useRef(0);
  const addImage = useRef(ctx.addImage);
  addImage.current = ctx.addImage;
  /** The page last clicked, where a Shift+click starts from. */
  const anchor = useRef<number | null>(null);

  const open = async (file: File): Promise<void> => {
    const mine = ++run.current;
    const stale = (): boolean => run.current !== mine;
    setName(file.name);
    setDeck(null);
    setDrawn({});
    setModes({});
    setOut(new Set());
    anchor.current = null;
    setThumbs({});
    setError('');
    try {
      if (!window.api) throw new Error('Reading files like this needs the desktop app');
      if (!say.named.test(file.name)) throw new Error(say.wrong);
      if (file.size > MOST_BYTES) throw new Error('The file is over 300 MB');
      const found = await window.api.openDocument(new Uint8Array(await file.arrayBuffer()));
      if (stale()) return;
      setDeck(found);
      setModes(Object.fromEntries(found.slides.map((s) => [s.n, planSlide(s).mode])));
      // hidden slides start unticked
      setOut(new Set(found.slides.filter((s) => s.hidden).map((s) => s.n)));
      const stem = file.name.replace(say.named, '');
      for (const s of found.slides) {
        const png = await window.api.documentPicture(s.n);
        if (stale()) return;
        const picture = await addImage.current(new File([png as BlobPart], `${stem}-${say.unit}-${s.n}.png`));
        const own = s.pictures[0];
        const image = own && (await addImage.current(new File([own.bytes as BlobPart], own.name)));
        if (stale()) return;
        setDrawn((d) => ({ ...d, [s.n]: { picture, image } }));
      }
      void window.api.closeDocument();
    } catch (e) {
      if (!stale()) setError(why(e));
    }
  };

  const opened = useRef(false);
  useEffect(() => {
    if (initial && !opened.current) void open(initial);
    opened.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // closing the dialog stops the reading
  useEffect(
    () => () => {
      run.current++;
      void window.api?.closeDocument();
    },
    [],
  );

  // Ctrl+A ticks every page. On the window: a click on a page leaves nothing in the dialog focused.
  useEffect(() => {
    const all = (e: KeyboardEvent): void => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'a') return;
      e.preventDefault();
      setOut(new Set());
    };
    window.addEventListener('keydown', all);
    return () => window.removeEventListener('keydown', all);
  }, []);

  /** Ctrl+click turns one page's tick over; Shift+click gives the pages up to it the tick of the last one clicked. */
  const tick = (n: number, range: boolean): void => {
    const numbers = deck!.slides.map((s) => s.n);
    const from = anchor.current;
    if (!range) anchor.current = n;
    setOut((all) => {
      const next = new Set(all);
      if (!range) {
        if (!next.delete(n)) next.add(n);
        return next;
      }
      const start = from ?? numbers[0];
      const leave = from !== null && all.has(start);
      const [a, b] = [numbers.indexOf(start), numbers.indexOf(n)].sort((x, y) => x - y);
      for (const m of numbers.slice(a, b + 1)) {
        if (leave) next.add(m);
        else next.delete(m);
      }
      return next;
    });
  };

  const input = useRef<HTMLInputElement>(null);
  const pick = (list: FileList | null): void => {
    if (list?.[0]) void open(list[0]);
  };

  const ready = deck?.slides.filter((s) => drawn[s.n]) ?? [];
  const chosen = ready.filter((s) => !out.has(s.n));
  const choice = (n: number): SlideChoice => ({ slide: deck!.slides[n - 1], mode: modes[n] ?? 'card', ...drawn[n] });
  const options = { file: name, format: project.format, palettes: Object.keys(project.theme.palettes), ...(kind === 'pdf' ? { kind } : {}) };
  // every slide gets its preview, ticked or not: the colors and numbers follow the ticked ones
  const { cards, bySlide } = useMemo(() => {
    const cards: ProjectCard[] = [];
    const bySlide: Record<number, ProjectCard[]> = {};
    for (const s of ready) {
      const made = slideCards([choice(s.n)], { ...options, position: base + cards.length });
      bySlide[s.n] = made;
      if (!out.has(s.n)) cards.push(...made);
    }
    return { cards, bySlide };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck, drawn, modes, out, base, project.format, project.theme.palettes, name]);

  const key = JSON.stringify(Object.values(bySlide).map((made) => [made[0].type, made[0].blocks, made[0].data, made[0].palette]));
  useEffect(() => {
    let live = true;
    const timer = window.setTimeout(() => {
      let at = 0;
      for (const [n, made] of Object.entries(bySlide)) {
        const index = base + at;
        if (!out.has(Number(n))) at += made.length;
        const c = made[0];
        const spec = cardSpec(project, c, urlOf);
        void faceThumb({
          type: c.type,
          blocks: c.blocks,
          format: project.format,
          data: spec.data,
          theme: spec.theme,
          fonts: project.fonts,
          brand: project.header.brand,
          footer: project.header.footer,
          index,
          total: Math.max(index + made.length, base + cards.length),
          width: wide ? 520 : 372,
        }).then((pic) => live && setThumbs((t) => ({ ...t, [n]: pic.url })));
      }
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, project, urlOf, base]);

  const reading = !!name && !error && (!deck || ready.length < deck.slides.length);
  // counted by card: a long page makes several
  const pictures = cards.filter((c) => c.slide?.mode === 'picture').length;
  const editables = cards.length - pictures;
  const n = cards.length;
  const many = `${n} card${n === 1 ? '' : 's'}`;
  const count = (k: number, what: string): string => `${k} ${what}${k === 1 ? '' : 's'}`;

  return (
    <div className="modal">
      <div
        className="box paste pptx"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pptx-title"
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) e.preventDefault();
        }}
        onDrop={(e) => {
          if (!deck || !e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          pick(e.dataTransfer.files);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
          if (e.key !== 'Tab') return;
          // keep Tab inside the dialog
          const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not([hidden])')];
          const at = all.indexOf(document.activeElement as HTMLElement);
          e.preventDefault();
          all[(at + (e.shiftKey ? all.length - 1 : 1)) % all.length]?.focus();
        }}
      >
        <header>
          <h3 id="pptx-title">
            {say.title}
            {name ? (
              <small>
                {name}
                {deck ? ` · ${count(deck.slides.length, say.unit)}${deck.total ? ` of ${deck.total}: only the first are read` : ''}` : ''}
              </small>
            ) : null}
          </h3>
          <button className="icon" autoFocus onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className="images-body">
          <input
            ref={input}
            type="file"
            accept={say.accept}
            hidden
            onChange={(e) => {
              pick(e.target.files);
              e.target.value = '';
            }}
          />
          {deck ? (
            <>
              <div className="images-top">
                <span aria-live="polite">
                  <b>{reading ? `Drawing ${say.unit} ${ready.length + 1} of ${deck.slides.length}…` : `${count(editables, 'editable card')}, ${count(pictures, say.picture.toLowerCase())}.`}</b> Change any {say.unit} before you create them. {say.starts}
                  {error ? <em role="alert"> {error}</em> : null}
                </span>
                <button onClick={() => input.current?.click()}>Change file</button>
              </div>
              <ul
                className="slides"
                // Shift+click must not mark the words on screen
                onMouseDown={(e) => {
                  if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault();
                }}
              >
                {deck.slides.map((s) => {
                  const plan = planSlide(s);
                  const d = drawn[s.n];
                  const now = modes[s.n] ?? plan.mode;
                  const made = bySlide[s.n];
                  const title = s.title || `${cap(say.unit)} ${s.n}`;
                  return (
                    <li
                      key={s.n}
                      className={`${out.has(s.n) ? 'off' : ''} ${plan.mode === 'picture' ? 'flag' : ''}`}
                      onClick={(e) => {
                        const on = e.target as HTMLElement;
                        const held = e.shiftKey || e.ctrlKey || e.metaKey;
                        if (!held) anchor.current = s.n;
                        // the checkbox and the two buttons answer for themselves
                        else if (!on.closest('input, .seg')) {
                          e.preventDefault();
                          tick(s.n, e.shiftKey);
                        }
                      }}
                    >
                      <figure>
                        {d ? <img src={urlOf(d.picture)} alt={`${cap(say.unit)} ${s.n}`} /> : <i />}
                        <figcaption>
                          {cap(say.unit)} {s.n}
                        </figcaption>
                      </figure>
                      <span className="to" aria-hidden="true">
                        →
                      </span>
                      <div className={`made ${wide ? 'wide' : ''}`}>{thumbs[s.n] ? <img src={thumbs[s.n]} alt="The card it becomes" /> : <i />}</div>
                      <div className="about">
                        <label>
                          <b title={title}>{title}</b>
                          <input
                            type="checkbox"
                            aria-label={`Include ${say.unit} ${s.n}`}
                            checked={!out.has(s.n)}
                            onChange={(e) => {
                              const keys = e.nativeEvent as MouseEvent;
                              if (keys.shiftKey || keys.ctrlKey || keys.metaKey) return tick(s.n, keys.shiftKey);
                              setOut((all) => {
                                const next = new Set(all);
                                if (e.target.checked) next.delete(s.n);
                                else next.add(s.n);
                                return next;
                              });
                            }}
                          />
                        </label>
                        <span className="chip">
                          {s.hidden ? 'Hidden in PowerPoint' : plan.reason}
                          {made && made.length > 1 ? ` · ${made.length} cards` : ''}
                        </span>
                        <div className="seg" role="group" aria-label={`${cap(say.unit)} ${s.n} becomes`}>
                          <button type="button" aria-pressed={now === 'card'} disabled={!plan.editable} onClick={() => setModes((m) => ({ ...m, [s.n]: 'card' }))}>
                            Editable card
                          </button>
                          <button type="button" aria-pressed={now === 'picture'} onClick={() => setModes((m) => ({ ...m, [s.n]: 'picture' }))}>
                            {say.picture}
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : name && !error ? (
            <p className="reading" role="status">
              Reading {name}…
            </p>
          ) : (
            <>
              {error ? (
                <p className="reading" role="alert">
                  {error}
                </p>
              ) : null}
              <DropZoneFor title={say.drop} hint={say.hint} onPick={() => input.current?.click()} onFile={(f) => void open(f)} />
            </>
          )}
        </div>
        <footer>
          <small>
            {mode === 'replace' && project.cards.length ? `Removes your ${project.cards.length} current cards. Undo brings them back.` : say.left}
          </small>
          <div className="seg" role="group" aria-label="Where the cards go">
            <button type="button" aria-pressed={mode === 'add'} onClick={() => setMode('add')}>
              Add at the end
            </button>
            <button type="button" aria-pressed={mode === 'replace'} onClick={() => setMode('replace')}>
              Replace all cards
            </button>
          </div>
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!n || reading} onClick={() => onCreate(cards.map((c) => ({ ...c, id: uid() })), mode)}>
            {n ? `Create ${many}` : 'Create cards'}
          </button>
        </footer>
      </div>
    </div>
  );
}

/** The invitation before there is a file. */
function DropZoneFor({ title, hint, onFile, onPick }: { title: string; hint: string; onFile: (f: File) => void; onPick: () => void }): React.JSX.Element {
  return (
    <div
      className="dropzone"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files[0]) onFile(e.dataTransfer.files[0]);
      }}
    >
      <b>{title}</b>
      <small>{hint}</small>
      <button type="button" onClick={onPick}>
        Choose file…
      </button>
    </div>
  );
}
