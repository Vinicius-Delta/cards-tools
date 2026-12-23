import { useState } from 'react';
import { CARD_TYPES, getCardType } from '../cards';
import type { FaceTheme } from '../engine/types';
import { applyColors, type Project, type ProjectCard } from '../project/schema';
import { ThemeColors, ThemePresets } from './ThemeColors';
import { ColorRow, FieldEditor } from './Fields';

export type Selection = { kind: 'deck' } | { kind: 'theme' } | { kind: 'intro' } | { kind: 'outro' } | { kind: 'card'; id: string };
export type Edit = (produce: (draft: Project) => void, coalesceKey?: string) => void;

const COMMON_KEYS = ['meta', 'kicker', 'line'];

function Text({ label, value, onChange, multiline }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean }): React.JSX.Element {
  return (
    <label className="row">
      <span>{label}</span>
      {multiline ? <textarea rows={2} value={value} onChange={(e) => onChange(e.target.value)} /> : <input type="text" value={value} onChange={(e) => onChange(e.target.value)} />}
    </label>
  );
}

/** One-line description of a card for the list. */
function cardSummary(c: ProjectCard): string {
  const d = c.data;
  const pick = (k: string): string => (typeof d[k] === 'string' ? (d[k] as string) : '');
  return pick('title') || pick('name') || getCardType(c.type).label;
}

// ---- left: cards ----------------------------------------------------------------------------------
export function DeckList({
  project,
  selection,
  onSelect,
  edit,
  addCard,
}: {
  project: Project;
  selection: Selection;
  onSelect: (s: Selection) => void;
  edit: Edit;
  addCard: (typeId: string) => void;
}): React.JSX.Element {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const drop = (targetId: string): void => {
    if (!dragId || dragId === targetId) return;
    edit((d) => {
      const from = d.cards.findIndex((c) => c.id === dragId);
      const to = d.cards.findIndex((c) => c.id === targetId);
      if (from < 0 || to < 0) return;
      const [moved] = d.cards.splice(from, 1);
      d.cards.splice(to, 0, moved);
    });
  };
  return (
    <div className="decklist">
      <div className="section">Project</div>
      <button className={`navitem ${selection.kind === 'deck' ? 'active' : ''}`} onClick={() => onSelect({ kind: 'deck' })}>
        Deck &amp; text
      </button>
      <button className={`navitem ${selection.kind === 'theme' ? 'active' : ''}`} onClick={() => onSelect({ kind: 'theme' })}>
        Theme
      </button>
      <div className="section">Cards ({project.cards.length})</div>
      <div className="cards">
        <BookendItem
          label="Opening"
          text={project.intro.headline}
          hidden={!!project.intro.hidden}
          active={selection.kind === 'intro'}
          onClick={() => onSelect({ kind: 'intro' })}
        />
        {project.cards.map((c, i) => {
          const pal = project.theme.palettes[c.palette];
          const active = selection.kind === 'card' && selection.id === c.id;
          return (
            <button
              key={c.id}
              draggable
              className={`carditem ${active ? 'active' : ''} ${overId === c.id && dragId !== c.id ? 'over' : ''}`}
              onClick={() => onSelect({ kind: 'card', id: c.id })}
              onDragStart={() => setDragId(c.id)}
              onDragOver={(e) => {
                e.preventDefault();
                setOverId(c.id);
              }}
              onDragLeave={() => setOverId(null)}
              onDrop={() => {
                drop(c.id);
                setDragId(null);
                setOverId(null);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverId(null);
              }}
            >
              <span className="swatch" style={{ background: pal ? `linear-gradient(${pal.top}, ${pal.bottom})` : '#888' }} />
              <span className="num">{i + 1}</span>
              <span className="meta">
                <b>{cardSummary(c)}</b>
                <small>{getCardType(c.type).label}</small>
              </span>
            </button>
          );
        })}
        <BookendItem
          label="Closing"
          text={project.outro.headline}
          hidden={!!project.outro.hidden}
          active={selection.kind === 'outro'}
          onClick={() => onSelect({ kind: 'outro' })}
        />
      </div>
      <select
        className="addcard"
        value=""
        onChange={(e) => {
          if (e.target.value) addCard(e.target.value);
        }}
      >
        <option value="">+ Add card…</option>
        {Object.values(CARD_TYPES).map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The opening and closing in the card list: fixed at the two ends, so they cannot be dragged. */
function BookendItem({ label, text, hidden, active, onClick }: { label: string; text: string; hidden: boolean; active: boolean; onClick: () => void }): React.JSX.Element {
  return (
    <button className={`carditem bookend ${active ? 'active' : ''} ${hidden ? 'off' : ''}`} onClick={onClick}>
      <span className="swatch" />
      <span className="num" />
      <span className="meta">
        <b>{label}</b>
        <small>{hidden ? 'Hidden from the video' : text}</small>
      </span>
    </button>
  );
}

// ---- right: card --------------------------------------------------------------------------------
export function CardInspector({
  project,
  card,
  index,
  edit,
  onDuplicate,
  onDelete,
  onMove,
  onRetype,
}: {
  project: Project;
  card: ProjectCard;
  index: number;
  edit: Edit;
  onRetype: (typeId: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (delta: number) => void;
}): React.JSX.Element {
  const type = getCardType(card.type);
  const mut = (fn: (c: ProjectCard) => void, key?: string): void =>
    edit((d) => {
      const c = d.cards.find((x) => x.id === card.id);
      if (c) fn(c);
    }, key && `${card.id}:${key}`);
  const dataFields = type.fields.filter((f) => !COMMON_KEYS.includes(f.key));
  const captionFields = type.fields.filter((f) => COMMON_KEYS.includes(f.key));
  const field = (f: (typeof type.fields)[number]): React.JSX.Element => (
    <FieldEditor
      key={f.key}
      field={f}
      value={card.data[f.key] ?? (type.defaults as Record<string, unknown>)[f.key]}
      path={f.key}
      onChange={(v, k) => mut((c) => (c.data[f.key] = v), k)}
    />
  );
  return (
    <div className="inspector-body">
      <div className="cardhead">
        <div>
          <h2>{type.label}</h2>
          <small>
            Card {index + 1} of {project.cards.length}
          </small>
        </div>
        <div className="tools">
          <button title="Move earlier" disabled={index === 0} onClick={() => onMove(-1)}>
            ↑
          </button>
          <button title="Move later" disabled={index === project.cards.length - 1} onClick={() => onMove(1)}>
            ↓
          </button>
          <button title="Duplicate" onClick={onDuplicate}>
            ⧉
          </button>
          <button title="Delete card" className="danger" onClick={onDelete}>
            ✕
          </button>
        </div>
      </div>

      <label className="row typerow">
        <span>Type</span>
        <select value={card.type} onChange={(e) => onRetype(e.target.value)}>
          {Object.values(CARD_TYPES).map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </label>

      <div className="section">Content</div>
      {dataFields.map(field)}

      <div className="section">Label &amp; caption</div>
      {captionFields.map(field)}

      <div className="section">Card</div>
      <label className="row">
        <span>Colors</span>
        <select value={card.palette} onChange={(e) => mut((c) => (c.palette = e.target.value))}>
          {Object.keys(project.theme.palettes).map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <label className="row">
        <span>Arrives by</span>
        <select value={card.transition} onChange={(e) => mut((c) => (c.transition = e.target.value as ProjectCard['transition']))}>
          <option value="swipe">swipe (slide in)</option>
          <option value="flip">flip (turn over)</option>
        </select>
      </label>
      {index === 0 ? (
        <small className="hint">
          {project.intro.hidden ? 'The opening is hidden, so the video starts with this card in place.' : 'The first card always flips in from the opening stack.'}
        </small>
      ) : null}
      <label className="row">
        <span>Hold (s)</span>
        <input
          type="number"
          min={0}
          step={0.1}
          placeholder="auto"
          value={card.hold ?? ''}
          onChange={(e) => mut((c) => (c.hold = e.target.value === '' ? undefined : Math.max(0, e.target.valueAsNumber || 0)), 'hold')}
        />
      </label>
      <small className="hint">Minimum rest after landing. The deck stretches it so the card's own animation always finishes.</small>
      <Text label="Back label" value={card.back.label} onChange={(v) => mut((c) => (c.back.label = v), 'backlabel')} />
      <label className="row">
        <span>Back pattern</span>
        <select value={card.back.pattern} onChange={(e) => mut((c) => (c.back.pattern = e.target.value as 'grid' | 'circles'))}>
          <option value="grid">grid</option>
          <option value="circles">circles</option>
        </select>
      </label>
    </div>
  );
}

// ---- right: deck + text -------------------------------------------------------------------------
export function DeckInspector({ project, edit }: { project: Project; edit: Edit }): React.JSX.Element {
  return (
    <div className="inspector-body">
      <h2>Deck &amp; text</h2>
      <div className="section">Project</div>
      <Text label="Name" value={project.name} onChange={(v) => edit((d) => (d.name = v), 'name')} />
      <label className="row">
        <span>Format</span>
        <select value={project.format} onChange={(e) => edit((d) => (d.format = e.target.value as Project['format']))}>
          <option value="9:16">9:16 vertical (1080×1920)</option>
          <option value="16:9">16:9 landscape (1920×1080)</option>
        </select>
      </label>
      <div className="section">Header</div>
      <Text label="Brand" value={project.header.brand} onChange={(v) => edit((d) => (d.header.brand = v), 'brand')} />
      <Text label="Suffix" value={project.header.suffix} onChange={(v) => edit((d) => (d.header.suffix = v), 'suffix')} />
      <small className="hint">The opening and closing text are in the card list, at its two ends.</small>
    </div>
  );
}

// ---- right: opening / closing -------------------------------------------------------------------
function ShowInVideo({ hidden, onChange }: { hidden: boolean; onChange: (hidden: boolean) => void }): React.JSX.Element {
  return (
    <label className="check">
      <input type="checkbox" checked={!hidden} onChange={(e) => onChange(!e.target.checked)} />
      Show in the video
    </label>
  );
}

export function OpeningInspector({ project, edit }: { project: Project; edit: Edit }): React.JSX.Element {
  return (
    <div className="inspector-body">
      <h2>Opening</h2>
      <small>The fanned stack before the first card. Always first.</small>
      <ShowInVideo hidden={!!project.intro.hidden} onChange={(h) => edit((d) => (d.intro.hidden = h))} />
      <div className="section">Text</div>
      <Text label="Kicker" value={project.intro.kicker} onChange={(v) => edit((d) => (d.intro.kicker = v), 'ikicker')} />
      <Text label="Headline" multiline value={project.intro.headline} onChange={(v) => edit((d) => (d.intro.headline = v), 'iheadline')} />
    </div>
  );
}

export function ClosingInspector({ project, edit }: { project: Project; edit: Edit }): React.JSX.Element {
  return (
    <div className="inspector-body">
      <h2>Closing</h2>
      <small>The grid of all cards after the last one. Always last.</small>
      <ShowInVideo hidden={!!project.outro.hidden} onChange={(h) => edit((d) => (d.outro.hidden = h))} />
      <div className="section">Text</div>
      <Text label="Headline" multiline value={project.outro.headline} onChange={(v) => edit((d) => (d.outro.headline = v), 'oheadline')} />
      <Text label="Lead line" value={project.outro.lead} onChange={(v) => edit((d) => (d.outro.lead = v), 'olead')} />
      <Text label="Link / URL" value={project.outro.url} onChange={(v) => edit((d) => (d.outro.url = v), 'ourl')} />
      <label className="row">
        <span>Final hold (s)</span>
        <input
          type="number"
          min={0}
          step={0.1}
          value={project.outro.hold}
          onChange={(e) => {
            const n = e.target.valueAsNumber;
            if (Number.isFinite(n)) edit((d) => (d.outro.hold = Math.max(0, n)), 'ohold');
          }}
        />
      </label>
    </div>
  );
}

// ---- right: theme -------------------------------------------------------------------------------
const PALETTE_FIELDS: { key: 'top' | 'bottom' | 'ink' | 'muted'; label: string }[] = [
  { key: 'top', label: 'Top' },
  { key: 'bottom', label: 'Bottom' },
  { key: 'ink', label: 'Text' },
  { key: 'muted', label: 'Muted text' },
];

export function ThemeInspector({ project, edit }: { project: Project; edit: Edit }): React.JSX.Element {
  const names = Object.keys(project.theme.palettes);
  const used = (n: string): number => project.cards.filter((c) => c.palette === n).length;
  const addPalette = (): void =>
    edit((d) => {
      let i = names.length + 1;
      while (`palette ${i}` in d.theme.palettes) i++;
      d.theme.palettes[`palette ${i}`] = { ...d.theme.palettes[names[0]] };
    });
  const rename = (from: string, to: string): void => {
    const name = to.trim();
    if (!name || name === from || name in project.theme.palettes) return;
    edit((d) => {
      d.theme.palettes = Object.fromEntries(Object.entries(d.theme.palettes).map(([k, v]) => [k === from ? name : k, v]));
      for (const c of d.cards) if (c.palette === from) c.palette = name;
    });
  };
  const remove = (n: string): void =>
    edit((d) => {
      const rest = Object.keys(d.theme.palettes).filter((k) => k !== n);
      if (!rest.length) return;
      delete d.theme.palettes[n];
      for (const c of d.cards) if (c.palette === n) c.palette = rest[0];
    });
  return (
    <div className="inspector-body">
      <h2>Theme</h2>
      <div className="section">Themes</div>
      <ThemePresets project={project} onPick={(colors) => edit((d) => applyColors(d, colors))} />
      {project.theme.colors ? (
        <ThemeColors
          project={project}
          onChange={(i, v) => edit((d) => applyColors(d, d.theme.colors!.map((c, j) => (j === i ? v : c))), `color:${i}`)}
          onByHand={() =>
            edit((d) => {
              delete d.theme.colors;
              for (const p of Object.values(d.theme.palettes)) delete p.aa;
            })
          }
        />
      ) : (
        <>
          <div className="section">Page</div>
          <ColorRow label="Background" value={project.theme.background} onChange={(v) => edit((d) => (d.theme.background = v), 'bg')} />
          <small className="hint">Header and caption text switch to light on a dark background.</small>
          <div className="section">Card colors</div>
          {names.map((n) => {
            const p = project.theme.palettes[n];
            return (
              <fieldset className="group palette" key={n}>
                <legend>
                  <span className="swatch" style={{ background: `linear-gradient(${p.top}, ${p.bottom})` }} />
                  <PaletteName name={n} onCommit={(to) => rename(n, to)} />
                  <small>{used(n)} card{used(n) === 1 ? '' : 's'}</small>
                  <button type="button" title="Delete palette (its cards move to the first one)" disabled={names.length < 2} onClick={() => remove(n)}>
                    ✕
                  </button>
                </legend>
                {PALETTE_FIELDS.map((f) => (
                  <ColorRow key={f.key} label={f.label} value={p[f.key]} onChange={(v) => edit((d) => (d.theme.palettes[n][f.key] = v), `pal:${n}:${f.key}`)} />
                ))}
              </fieldset>
            );
          })}
          <button type="button" className="add" onClick={addPalette}>
            + Add color set
          </button>
        </>
      )}
      <small className="hint">Fonts are built in: Figtree, Gelasio and Cascadia Mono.</small>
    </div>
  );
}

/** Rename input that applies on blur/Enter so keys do not change mid-typing. */
function PaletteName({ name, onCommit }: { name: string; onCommit: (v: string) => void }): React.JSX.Element {
  const [v, setV] = useState(name);
  return (
    <input
      className="palname"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => (v === name ? undefined : onCommit(v))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setV(name);
      }}
    />
  );
}
