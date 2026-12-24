import { useContext, useEffect, useRef, useState } from 'react';
import { cardSpec, uid, type Project, type ProjectCard } from '../project/schema';
import { DropZone, useFileDrop } from './DropZone';
import { FieldContext } from './Fields';
import type { PasteMode } from './PasteText';
import { faceThumb } from './thumbs';

interface Picture {
  id: string;
  file: string;
  asset: string;
  title: string;
}

const MOVE = 'application/x-cards-picture';

/** "home-screen.png" starts as the headline "Home screen". */
export function headlineOf(file: string): string {
  const words = file.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Several pictures at once: one card each, with a preview before they are created. */
export function FromImages({
  project,
  onClose,
  onCreate,
}: {
  project: Project;
  onClose: () => void;
  onCreate: (cards: ProjectCard[], mode: PasteMode) => void;
}): React.JSX.Element {
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [mode, setMode] = useState<PasteMode>('add');
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [over, setOver] = useState<number | null>(null);
  /** Files still being read. */
  const [reading, setReading] = useState(0);
  const ctx = useContext(FieldContext);
  const { urlOf } = ctx;
  const wide = project.format === '16:9';
  const base = mode === 'add' ? project.cards.length : 0;
  const palettes = Object.keys(project.theme.palettes);

  const add = async (files: File[]): Promise<void> => {
    setReading((r) => r + 1);
    try {
      const added: Picture[] = [];
      for (const f of files) added.push({ id: uid(), file: f.name, asset: await ctx.addImage(f), title: headlineOf(f.name) });
      setPictures((p) => [...p, ...added]);
    } finally {
      setReading((r) => r - 1);
    }
  };
  const drop = useFileDrop((files) => void add(files), true);
  const input = useRef<HTMLInputElement>(null);

  const cards: ProjectCard[] = pictures.map((p, i) => ({
    id: p.id,
    type: 'statement',
    blocks: ['title', 'image'],
    data: { kicker: '', line: '', title: p.title, image: p.asset },
    palette: palettes[(base + i) % palettes.length],
  }));

  const key = JSON.stringify(cards);
  useEffect(() => {
    let live = true;
    // wait for a pause in the typing before drawing
    const timer = window.setTimeout(() => {
      void Promise.all(
        cards.map(async (c, i) => {
          const spec = cardSpec(project, c, urlOf);
          const pic = await faceThumb({
            type: c.type,
            blocks: c.blocks,
            format: project.format,
            data: spec.data,
            theme: spec.theme,
            fonts: project.fonts,
            brand: project.header.brand,
            footer: project.header.footer,
            index: base + i,
            total: base + cards.length,
            width: wide ? 520 : 372,
          });
          return [c.id, pic.url] as const;
        }),
      ).then((all) => live && setThumbs(Object.fromEntries(all)));
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, project, urlOf]);

  const move = (from: number, to: number): void => {
    if (to < 0 || to >= pictures.length || from === to) return;
    setPictures((all) => {
      const next = [...all];
      const [m] = next.splice(from, 1);
      next.splice(to, 0, m);
      return next;
    });
  };

  const n = pictures.length;
  const many = `${n} card${n === 1 ? '' : 's'}`;

  return (
    <div className="modal">
      <div
        className="box paste images"
        role="dialog"
        aria-modal="true"
        aria-labelledby="images-title"
        {...(n ? drop.handlers : {})}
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
          <h3 id="images-title">From images</h3>
          <button className="icon" autoFocus onClick={onClose} aria-label="Close">
            ✕
          </button>
        </header>
        <div className={`images-body ${n && drop.over ? 'over' : ''}`}>
          {n ? (
            <>
              <div className="images-top">
                <span>
                  <b>
                    {n} picture{n === 1 ? '' : 's'} · {many}.
                  </b>{' '}
                  Drag to reorder. Headlines start from the file names; change or clear them here.
                  {drop.wrong ? <em role="alert"> That file is not a picture.</em> : null}
                </span>
                <button onClick={() => input.current?.click()}>+ Add pictures</button>
                <input
                  ref={input}
                  type="file"
                  accept="image/*"
                  multiple
                  hidden
                  onChange={(e) => {
                    if (e.target.files) drop.take(e.target.files);
                    e.target.value = '';
                  }}
                />
              </div>
              <ul className={wide ? 'wide' : ''}>
                {pictures.map((p, i) => (
                  <li
                    key={p.id}
                    className={over === i ? 'over' : ''}
                    onDragOver={(e) => {
                      if (!e.dataTransfer.types.includes(MOVE)) return;
                      e.preventDefault();
                      setOver(i);
                    }}
                    onDrop={(e) => {
                      if (!e.dataTransfer.types.includes(MOVE)) return;
                      e.preventDefault();
                      move(Number(e.dataTransfer.getData(MOVE)), i);
                      setOver(null);
                    }}
                  >
                    <button
                      type="button"
                      className="shot"
                      draggable
                      aria-label={`Move picture ${i + 1} (drag, or use the arrow keys)`}
                      onDragStart={(e) => {
                        e.dataTransfer.setData(MOVE, String(i));
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onDragEnd={() => setOver(null)}
                      onKeyDown={(e) => {
                        const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
                        if (!d) return;
                        e.preventDefault();
                        move(i, i + d);
                        // the button moves with its picture: keep the keyboard on it
                        const el = e.currentTarget;
                        window.requestAnimationFrame(() => el.focus());
                      }}
                    >
                      {thumbs[p.id] ? <img src={thumbs[p.id]} alt="" draggable={false} /> : <i />}
                    </button>
                    <button type="button" className="out" aria-label={`Remove picture ${i + 1}`} title="Remove" onClick={() => setPictures((all) => all.filter((x) => x.id !== p.id))}>
                      ✕
                    </button>
                    <label>
                      Headline
                      <input type="text" value={p.title} onChange={(e) => setPictures((all) => all.map((x) => (x.id === p.id ? { ...x, title: e.target.value } : x)))} />
                    </label>
                    <small title={p.file}>{p.file}</small>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <DropZone title="Drop your pictures here" hint={reading ? 'Reading…' : 'PNG, JPG, GIF, WebP or SVG. Each one becomes a card.'} multiple onFiles={(f) => void add(f)} />
          )}
        </div>
        <footer>
          <small>
            {mode === 'replace' && project.cards.length
              ? `Removes your ${project.cards.length} current cards. Undo brings them back.`
              : 'One card per picture, cropped to fill its space. Files stay on your computer.'}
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
          <button className="primary" disabled={!n || reading > 0} onClick={() => onCreate(cards.map((c) => ({ ...c, id: uid() })), mode)}>
            {n ? `Create ${many}` : 'Create cards'}
          </button>
        </footer>
      </div>
    </div>
  );
}
