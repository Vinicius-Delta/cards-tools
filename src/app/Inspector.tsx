/** The right panel: what the selected item says (Content), how it looks (Design), and Export. */
import { useSyncExternalStore } from 'react';
import { CARD_TYPES, getCardType } from '../cards';
import { FORMAT_SIZE, type Format } from '../engine/types';
import { applyColors, shownCards, type Project, type ProjectCard } from '../project/schema';
import { Fields, Section } from './Fields';
import { FontPicker } from './FontPicker';
import { ContentIcon, DesignIcon, ExportIcon } from './icons';
import type { Edit, Selection } from './Panels';
import type { Preview } from './preview';
import { letterOf, Swatch, ThemeColors, ThemePicker } from './ThemeColors';

export type Tab = 'content' | 'design' | 'export';

const TABS: { id: Tab; label: string; icon: () => React.JSX.Element }[] = [
  { id: 'content', label: 'Content', icon: ContentIcon },
  { id: 'design', label: 'Design', icon: DesignIcon },
  { id: 'export', label: 'Export', icon: ExportIcon },
];

/** Fields every card type has for the caption under the video. */
const CAPTION_KEYS = ['kicker', 'line'];

export function Tabs({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }): React.JSX.Element {
  return (
    <div className="tabs">
      <div
        role="tablist"
        aria-label="Panel"
        onKeyDown={(e) => {
          const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
          if (!d) return;
          const next = TABS[(TABS.findIndex((t) => t.id === tab) + d + TABS.length) % TABS.length].id;
          onTab(next);
          e.currentTarget.querySelector<HTMLButtonElement>(`[data-tab="${next}"]`)?.focus();
        }}
      >
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" role="tab" data-tab={id} aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => onTab(id)}>
            <Icon />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

interface CardProps {
  project: Project;
  card: ProjectCard;
  index: number;
  edit: Edit;
}

const editCard = (edit: Edit, id: string) => (fn: (c: ProjectCard) => void, key?: string): void =>
  edit((d) => {
    const c = d.cards.find((x) => x.id === id);
    if (c) fn(c);
  }, key && `${id}:${key}`);

// ---- content ------------------------------------------------------------------------------------
export function CardContent({
  project,
  card,
  index,
  edit,
  onDuplicate,
  onDelete,
  onMove,
  onRetype,
}: CardProps & {
  onRetype: (typeId: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (delta: number) => void;
}): React.JSX.Element {
  const type = getCardType(card.type);
  const mut = editCard(edit, card.id);
  const data = { ...(type.defaults as Record<string, unknown>), ...card.data };
  const set = (key: string, v: unknown, k?: string): void => mut((c) => (c.data[key] = v), k);
  const shown = shownCards(project);
  const place = shown.findIndex((c) => c.id === card.id);
  return (
    <div className="inspector-body">
      <div className="cardhead">
        <div>
          <h2>{type.label}</h2>
          <small>
            {place < 0 ? 'Hidden card' : `Card ${place + 1} of ${shown.length}`}
          </small>
        </div>
        <div className="tools">
          <button title="Move earlier" aria-label="Move earlier" disabled={index === 0} onClick={() => onMove(-1)}>
            ↑
          </button>
          <button title="Move later" aria-label="Move later" disabled={index === project.cards.length - 1} onClick={() => onMove(1)}>
            ↓
          </button>
          <button title="Duplicate" aria-label="Duplicate" onClick={onDuplicate}>
            ⧉
          </button>
          <button title="Delete card" aria-label="Delete card" className="danger" onClick={onDelete}>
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

      <Fields fields={type.fields.filter((f) => !CAPTION_KEYS.includes(f.key))} data={data} onChange={set} />
      <Section title="Caption">
        <Fields fields={type.fields.filter((f) => CAPTION_KEYS.includes(f.key))} data={data} onChange={set} />
      </Section>
    </div>
  );
}

function Text({ label, value, onChange, multiline }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean }): React.JSX.Element {
  return (
    <label className="row">
      <span>{label}</span>
      {multiline ? <textarea rows={2} value={value} onChange={(e) => onChange(e.target.value)} /> : <input type="text" value={value} onChange={(e) => onChange(e.target.value)} />}
    </label>
  );
}

export function EndContent({ project, edit, end }: { project: Project; edit: Edit; end: Exclude<Selection['kind'], 'card'> }): React.JSX.Element {
  if (end === 'intro') {
    return (
      <div className="inspector-body">
        <h2>Opening</h2>
        <small>The fanned stack before the first card. Always first.</small>
        <h4 className="sec">Text</h4>
        <Text label="Kicker" value={project.intro.kicker} onChange={(v) => edit((d) => (d.intro.kicker = v), 'ikicker')} />
        <Text label="Headline" multiline value={project.intro.headline} onChange={(v) => edit((d) => (d.intro.headline = v), 'iheadline')} />
      </div>
    );
  }
  return (
    <div className="inspector-body">
      <h2>Closing</h2>
      <small>The grid of all cards after the last one. Always last.</small>
      <h4 className="sec">Text</h4>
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

// ---- design ---------------------------------------------------------------------------------------
function CardDesign({ project, card, index, edit }: CardProps): React.JSX.Element {
  const mut = editCard(edit, card.id);
  return (
    <>
      <div className="scope">This card · {getCardType(card.type).label}</div>
      <div className="row">
        <span>Color</span>
        <span className="pick" role="group" aria-label="Card color">
          {Object.entries(project.theme.palettes).map(([name, p]) => (
            <button key={name} type="button" aria-pressed={card.palette === name} aria-label={`Color ${letterOf(project, name)}`} onClick={() => mut((c) => (c.palette = name))}>
              <Swatch palette={p} letter={letterOf(project, name)} />
            </button>
          ))}
        </span>
      </div>
      <Section title="Motion and card back">
        <label className="row">
          <span>Arrives by</span>
          <select value={card.transition} onChange={(e) => mut((c) => (c.transition = e.target.value as ProjectCard['transition']))}>
            <option value="swipe">swipe (slide in)</option>
            <option value="flip">flip (turn over)</option>
          </select>
        </label>
        {shownCards(project)[0]?.id === card.id ? (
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
        <small className="hint">Minimum rest after landing. The card's own animation always finishes.</small>
        <Text label="Back label" value={card.back.label} onChange={(v) => mut((c) => (c.back.label = v), 'backlabel')} />
        <label className="row">
          <span>Back pattern</span>
          <select value={card.back.pattern} onChange={(e) => mut((c) => (c.back.pattern = e.target.value as 'grid' | 'circles'))}>
            <option value="grid">grid</option>
            <option value="circles">circles</option>
          </select>
        </label>
      </Section>
    </>
  );
}

const FORMATS: { id: Format; use: string }[] = [
  { id: '9:16', use: 'Reels' },
  { id: '16:9', use: 'Slides' },
];

export function Design({ project, card, index, edit }: { project: Project; card: ProjectCard | null; index: number; edit: Edit }): React.JSX.Element {
  return (
    <div className="inspector-body">
      {card ? <CardDesign key={card.id} project={project} card={card} index={index} edit={edit} /> : null}
      <div className={`scope ${card ? 'later' : ''}`}>Whole deck</div>
      <div className="formats">
        <span>Format</span>
        <div role="group" aria-label="Format">
          {FORMATS.map((f) => (
            <button key={f.id} type="button" aria-pressed={project.format === f.id} onClick={() => edit((d) => (d.format = f.id))}>
              <i className={f.id === '9:16' ? 'tall' : 'wide'} aria-hidden="true" />
              <b>{f.id}</b>
              <small>{f.use}</small>
            </button>
          ))}
        </div>
      </div>
      <h4 className="sec">Theme</h4>
      <ThemePicker project={project} onPick={(colors) => edit((d) => applyColors(d, colors))} />
      <h4 className="sec">Colors</h4>
      <ThemeColors project={project} onChange={(i, v) => edit((d) => applyColors(d, d.theme.colors.map((c, j) => (j === i ? v : c))), `color:${i}`)} />
      <Section title="Fonts">
        <FontPicker fonts={project.fonts} onChange={(fonts) => edit((d) => (d.fonts = fonts))} />
      </Section>
    </div>
  );
}

// ---- export ---------------------------------------------------------------------------------------
export function ExportPanel({ project, preview, canExport, onExport }: { project: Project; preview: Preview; canExport: boolean; onExport: () => void }): React.JSX.Element {
  useSyncExternalStore(preview.subscribe, () => preview.snapshot);
  const { width, height } = FORMAT_SIZE[project.format];
  const count = shownCards(project).length;
  return (
    <div className="inspector-body">
      <div className="exportbox">
        <h4>Video (MP4)</h4>
        <small>
          {project.format} · {width} × {height} · 30 fps{count ? ` · ${preview.duration.toFixed(1)} s` : ''}
        </small>
        <button type="button" className="primary" disabled={!canExport} title={canExport ? 'Render to MP4' : 'Needs the desktop app and at least one card'} onClick={onExport}>
          Export MP4
        </button>
      </div>
      <div className="exportbox off">
        <h4>Images (PNG)</h4>
        <small>One per card, with opening and closing. Not available yet.</small>
      </div>
      <div className="exportbox off">
        <h4>Web page (HTML)</h4>
        <small>A single file you can open in a browser. Not available yet.</small>
      </div>
      <small className="hint">Format is set in Design.</small>
    </div>
  );
}
