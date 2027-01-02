/** The right panel: what the selected item says (Content), how it looks (Design), and Export. */
import { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { rendererFor, templateBlocks } from '../cards';
import { modelOf } from '../cards/collectible/colors';
import { CollectibleContext, KindPicker, LayoutPicker, RarityPicker } from './CollectibleFields';
import { VIDEO_LEAD } from '../engine/timeline';
import type { Field } from '../cards/types';
import type { DeckSpec, Format } from '../engine/types';
import { isVideoName } from '../project/media';
import { applyColors, shownCards, type Project, type ProjectCard } from '../project/schema';
import { BlockEditor } from './BlockEditor';
import { capacity, countedFields, cutNow } from './limits';
import { ImageField, FieldContext, Fields, ImageEditContext, LineInput, Section, type Meters, type PictureField } from './Fields';
import { PictureCardContext } from './PictureLayout';
import { cardFace } from './thumbs';
import { OpeningPictures } from './OpeningPictures';
import { ClosingFields, RecapFields } from './ClosingFields';
import { EndPicker } from './EndTemplates';
import { shownOpening } from '../engine/opening';
import { switchSlide } from '../project/from-slides';
import { framingOf, isUnframed, sideFraming, UNFRAMED, type Side } from '../cards/framing';
import { cardSurface, frameKey, ImageEditor, type Target } from './ImageEditor';
import { ImmersiveFields } from './ImmersiveFields';
import { GridFields } from './GridFields';
import { PosterFields } from './PosterFields';
import { PaletteFromPicture } from './PaletteFromPicture';
import type { ThemeLibrary } from './useThemes';
import { WallpaperSection } from './Wallpaper';
import { FontPicker } from './FontPicker';
import { HeaderFooter } from './HeaderFooter';
import { ContentIcon, DesignIcon, ExportIcon } from './icons';
import { MotionPicker } from './MotionPicker';
import type { Edit, Selection } from './Panels';
import type { Preview } from './preview';
import { EndColors, CardColors, ThemeColors, ThemePicker } from './ThemeColors';
import { TileThemeContext } from './ChartPicker';
import { CardColorContext } from './MiddleColorField';

export type Tab = 'content' | 'design' | 'export';

const TABS: { id: Tab; label: string; icon: () => React.JSX.Element }[] = [
  { id: 'content', label: 'Content', icon: ContentIcon },
  { id: 'design', label: 'Design', icon: DesignIcon },
  { id: 'export', label: 'Export', icon: ExportIcon },
];

/** Fields every card type has for the caption under the video. */
const CAPTION_KEYS = ['kicker', 'line'];

/**
 * An impact card's fields: the word above its effect text is one of them, beside the effect, instead
 * of the caption's kicker.
 */
function withLabel(fields: Field[]): Field[] {
  const kicker = fields.find((f) => f.key === 'kicker')!;
  const label: Field = { ...kicker, key: 'kicker', label: 'Label', kind: 'text', placeholder: 'Impact', showIf: (d) => d.showLabel !== false };
  return fields.filter((f) => !CAPTION_KEYS.includes(f.key)).flatMap((f) => (f.key === 'showLabel' ? [{ ...f, hint: undefined }, label] : [f]));
}

export function Tabs({ tab, onTab, off }: { tab: Tab; onTab: (t: Tab) => void; /** A tab that cannot be picked for now. */ off?: Tab }): React.JSX.Element {
  const bar = useRef<HTMLDivElement>(null);
  const was = useRef(tab);
  // what the panel shows fades in on a change of tab only: picking another card does not
  useLayoutEffect(() => {
    if (was.current === tab) return;
    was.current = tab;
    for (const el of bar.current?.nextElementSibling?.children ?? []) el.animate({ opacity: [0, 1] }, { duration: 180, easing: 'ease-out' });
  }, [tab]);
  return (
    <div className="tabs" ref={bar}>
      <div
        role="tablist"
        aria-label="Panel"
        onKeyDown={(e) => {
          const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
          if (!d) return;
          const next = TABS[(TABS.findIndex((t) => t.id === tab) + d + TABS.length) % TABS.length].id;
          if (next === off) return;
          onTab(next);
          e.currentTarget.querySelector<HTMLButtonElement>(`[data-tab="${next}"]`)?.focus();
        }}
      >
        {/* the grey highlight, which slides to the tab picked */}
        <span className="thumb" aria-hidden="true" style={{ transform: `translateX(calc(${TABS.findIndex((t) => t.id === tab)} * (100% + 4px)))` }} />
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" role="tab" data-tab={id} aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} disabled={id === off} onClick={() => onTab(id)}>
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
/** The counters of the card's headline and text. */
function useMeters(project: Project, card: ProjectCard): Meters {
  // text is measured with the card's fonts, so it is measured again once they arrive
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    const again = (): void => setEpoch((n) => n + 1);
    document.fonts.addEventListener('loadingdone', again);
    return () => document.fonts.removeEventListener('loadingdone', again);
  }, []);
  const keys = countedFields(card);
  // where the card cuts takes many layouts: it is worked out in a pause of the typing
  const [limits, setLimits] = useState<Record<string, number>>({});
  useEffect(() => {
    let stops: (() => void)[] = [];
    const timer = window.setTimeout(() => {
      stops = keys.map((k) => capacity(project, card, k, epoch, (length) => setLimits((all) => ({ ...all, [k]: length }))));
    }, 500);
    return () => {
      window.clearTimeout(timer);
      stops.forEach((stop) => stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.format, project.fonts, card, epoch]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cut = useMemo(() => keys.map((k) => cutNow(project, card, k)), [project.format, project.fonts, project.theme, project.header, card, epoch]);
  return Object.fromEntries(keys.map((k, i) => [k, { limit: limits[k], cut: cut[i] }]));
}

export function CardContent({
  project,
  card,
  index,
  edit,
  onDuplicate,
  onDelete,
  onMove,
  preview,
  onDive,
  onOpen,
}: CardProps & {
  /** Shows another card in the panel: one that a grid card shows. */
  onOpen: (id: string) => void;
  preview: Preview | null;
  /** Plays the card's dive on the preview. */
  onDive: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (delta: number) => void;
}): React.JSX.Element {
  const type = rendererFor(card);
  const mut = editCard(edit, card.id);
  const data = { ...(type.defaults as Record<string, unknown>), ...card.data };
  const impact = card.type === 'collectible' && modelOf(data.model) === 'impact';
  const immersive = card.type === 'collectible' && modelOf(data.model) === 'immersive';
  const set = (key: string, v: unknown, k?: string): void => mut((c) => (c.data[key] = v), k);
  const shown = shownCards(project);
  const place = shown.findIndex((c) => c.id === card.id);
  const meters = useMeters(project, card);
  // how long the card rests when nothing is typed, as the video has it
  const video = card.type === 'full-image' && isVideoName(data.image);
  const rest = useSyncExternalStore(
    (fn) => preview?.subscribe(fn) ?? (() => {}),
    () => {
      const cards = preview?.parts?.cards;
      const part = cards && cards.length === shown.length ? cards[place] : undefined;
      return part ? Math.round((part.auto - part.lead) * 10) / 10 : 0;
    },
  );
  const auto = video ? VIDEO_LEAD : rest;
  const fields = useContext(FieldContext);
  // the image editor, and the button it was opened from
  const [editing, setEditing] = useState<{ card: string; from: DOMRect; back: Element | null; side?: Side; field?: PictureField } | null>(null);
  const openEditor = useCallback((from: DOMRect, side?: Side, field?: PictureField) => setEditing({ card: card.id, from, back: document.activeElement, side, field }), [card.id]);
  const framed = editing?.field ?? 'image';
  // the pictures the editor is on: the card's own, or whichever screens its before and after has
  // two pictures share the image block: the window holds both
  const paired = (framed === 'image' || framed === 'image2') && !!data.image2 && !!(card.blocks ?? templateBlocks(card.type))?.includes('image');
  const targets: Target[] = editing?.side
    ? (['Before', 'After'] as const).filter((side) => data[`compare${side}`]).map((side) => ({ side, asset: String(data[`compare${side}`]) }))
    : paired
      ? (['image', 'image2'] as const).map((field, i) => ({ field, name: `Image ${i + 1}`, asset: String(data[field] ?? '') })).filter((t) => t.asset)
      : data[framed]
        ? [{ asset: String(data[framed]), field: framed }]
        : [];
  const closeEditor = (): void => {
    const back = editing?.back;
    setEditing(null);
    if (back instanceof HTMLElement) requestAnimationFrame(() => back.focus());
  };
  return (
    <div className="inspector-body">
      <div className="cardhead">
        <h2>{place < 0 ? 'Hidden card' : `Card ${place + 1} of ${shown.length}`}</h2>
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
      {card.slide ? (
        <p className="fromslide">
          From {card.slide.kind === 'pdf' ? 'page' : 'slide'} {card.slide.n} of {card.slide.file}
        </p>
      ) : null}

      <ImageEditContext.Provider value={openEditor}>
      <PictureCardContext.Provider value={data.image2 ? cardFace(project, card.id, fields.urlOf, index) : null}>
      {card.type === 'grid' ? (
        <GridFields project={project} card={card} mut={mut} onOpen={onOpen} />
      ) : card.type === 'poster' ? (
        <PosterFields project={project} card={card} fields={type.fields} data={data} meters={meters} mut={mut} />
      ) : !templateBlocks(card.type) ? (
        <section className="block">
          <h4>{type.label}</h4>
          {card.type === 'collectible' ? <KindPicker project={project} card={card} onPick={(model) => set('model', model)} /> : null}
          {card.type === 'collectible' && modelOf(data.model) === 'spell' ? <LayoutPicker project={project} card={card} onPick={(layout) => set('layout', layout)} /> : null}
          {card.type === 'collectible' && modelOf(data.model) === 'impact' ? <RarityPicker project={project} card={card} onPick={(rarity) => set('rarity', rarity)} /> : null}
          {immersive ? null : (
            <>
          <CardColorContext.Provider value={{ colors: project.theme.colors, card: Math.max(0, Object.keys(project.theme.palettes).indexOf(card.palette)) }}>
            <CollectibleContext.Provider value={{ model: modelOf(data.model), theme: project.theme.palettes[card.palette] ?? null, type: String(data.type ?? '') }}>
              <Fields fields={impact ? withLabel(type.fields) : type.fields.filter((f) => !CAPTION_KEYS.includes(f.key))} data={data} onChange={set} meters={meters} />
            </CollectibleContext.Provider>
          </CardColorContext.Provider>
          <small className="hint">{type.label} has a fixed layout, without blocks.</small>
            </>
          )}
        </section>
      ) : (
        <TileThemeContext.Provider value={project.theme.palettes[card.palette]}>
          <BlockEditor card={card} data={data} mut={mut} meters={meters} />
        </TileThemeContext.Provider>
      )}
      {immersive ? <ImmersiveFields data={data as never} onChange={set} number={place + 1} total={shown.length} post={project.format === '4:5'} onDive={project.format === '4:5' || place < 0 ? undefined : onDive} /> : null}
      </PictureCardContext.Provider>
      </ImageEditContext.Provider>
      {card.slide?.other ? (
        <div className="swapslide">
          <button type="button" onClick={() => mut(switchSlide)}>
            {card.slide.mode === 'card' ? `Use the ${card.slide.kind === 'pdf' ? 'page' : 'slide'} picture instead` : 'Use as an editable card instead'}
          </button>
          {card.slide.mode === 'picture' && card.slide.note ? <small className="hint">{card.slide.note}</small> : null}
        </div>
      ) : null}
      {editing?.card === card.id && targets.length > 0 && (
        <ImageEditor
          targets={targets}
          initial={targets.map((target) => {
            const { asset, side } = target;
            // a framing left from another picture is not this one's
            const saved = side ? sideFraming(card.data, side) : (card.data[frameKey(target)] as { of?: unknown } | undefined);
            return saved && (side || saved.of === asset) ? framingOf(saved) : UNFRAMED;
          })}
          load={(first) => cardSurface(project, card.id, targets, fields.urlOf, first)}
          start={Math.max(0, targets.findIndex((t) => (editing.side ? t.side === editing.side : t.field === framed)))}
          origin={editing.from}
          onCancel={closeEditor}
          onDone={(frames) => {
            mut((c) => {
              targets.forEach((target, i) => {
                const { side, asset } = target;
                const key = frameKey(target);
                // a screen keeps its entry even when unframed, or the other's could be taken for it
                if (!side && isUnframed(frames[i])) delete c.data[key];
                else c.data[key] = { ...frames[i], of: asset };
              });
              if (editing.side) delete c.data.compareFrame;
            });
            closeEditor();
          }}
        />
      )}
      <Section title="Caption">
        <Fields fields={type.fields.filter((f) => CAPTION_KEYS.includes(f.key) && !(impact && f.key === 'kicker'))} data={data} onChange={set} />
      </Section>
      <Section title="Timing">
        <label className="row">
          <span>Hold (s)</span>
          <input
            type="number"
            min={0}
            step={0.1}
            placeholder={auto ? `auto · ${auto.toFixed(1)} s` : 'auto'}
            value={card.hold ?? ''}
            onChange={(e) => mut((c) => (c.hold = e.target.value === '' ? undefined : Math.max(0, e.target.valueAsNumber || 0)), 'hold')}
          />
        </label>
        <small className="hint">Rest after landing. The card always finishes its animation.</small>
      </Section>
      {/* a grid card takes the colors of its cards, and a poster has its two above */}
      {card.type === 'grid' || card.type === 'poster' ? null : (
        <Section title="Color">
          <CardColors project={project} chosen={card.palette} onPick={(name) => mut((c) => (c.palette = name))} />
        </Section>
      )}
    </div>
  );
}

export function Text({ label, value, onChange, multiline }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean }): React.JSX.Element {
  return (
    <label className="row">
      <span>{label}</span>
      {multiline ? <textarea rows={2} className="para" value={value} onChange={(e) => onChange(e.target.value)} /> : <LineInput value={value} onChange={onChange} />}
    </label>
  );
}

export function EndContent({ project, edit, end }: { project: Project; edit: Edit; end: Exclude<Selection['kind'], 'card'> }): React.JSX.Element {
  if (end === 'intro') {
    // a picture that fills the frame leaves no page for a color to show on
    const shown = shownOpening({ intro: project.intro, cards: [] } as unknown as DeckSpec);
    const covered = shown.template === 'picture' && !!shown.image;
    return (
      <div className="inspector-body">
        <h2>Opening</h2>
        <small>What plays before the first card. Always first.</small>
        <h4 className="sec">Template</h4>
        <EndPicker project={project} end="intro" onPick={(change) => edit(change)} />
        {project.intro.template === 'compare' && (
          <>
            <h4 className="sec">Pictures</h4>
            <OpeningPictures project={project} edit={edit} />
          </>
        )}
        {project.intro.template === 'mosaic' && <small>Four cards of the deck, the ones with pictures first. With fewer than four, the stack shows.</small>}
        {project.intro.template === 'picture' && (
          <>
            <h4 className="sec">Picture or video</h4>
            <ImageField value={project.intro.image ?? ''} video onChange={(v) => edit((d) => (d.intro.image = v || undefined))} />
            <small>Only the opening. A video keeps its sound, except in a GIF. It stays if you switch templates.</small>
          </>
        )}
        <h4 className="sec">Text</h4>
        <Text label="Kicker" value={project.intro.kicker} onChange={(v) => edit((d) => (d.intro.kicker = v), 'ikicker')} />
        <Text label="Headline" multiline value={project.intro.headline} onChange={(v) => edit((d) => (d.intro.headline = v), 'iheadline')} />
        <Section title="Color">
          <EndColors project={project} end="opening" off={covered ? 'The picture covers the screen, so a color would not show.' : undefined} onPick={(name) => edit((d) => (d.intro.palette = name))} />
        </Section>
      </div>
    );
  }
  return (
    <div className="inspector-body">
      <h2>Closing</h2>
      <small>What plays after the last card. Always last.</small>
      <h4 className="sec">Template</h4>
      <EndPicker project={project} end="outro" onPick={(change) => edit(change)} />
      {project.outro.template === 'recap' && (
        <>
          <h4 className="sec">Points</h4>
          <RecapFields project={project} edit={edit} />
        </>
      )}
      <h4 className="sec">Text</h4>
      <ClosingFields project={project} edit={edit} />
      <Section title="Color">
        <EndColors project={project} end="closing" onPick={(name) => edit((d) => (d.outro.palette = name))} />
      </Section>
    </div>
  );
}

// ---- design ---------------------------------------------------------------------------------------
const FORMATS: { id: Format; use: string }[] = [
  { id: '9:16', use: 'Reels' },
  { id: '16:9', use: 'Slides' },
  { id: '4:5', use: 'Carousel' },
];
/** The little rectangle beside each, in its shape. */
const ICON: Record<Format, string> = { '9:16': 'tall', '16:9': 'wide', '4:5': 'post' };

/** Video format on one line, for Design. */
function FormatRow({ project, edit }: { project: Project; edit: Edit }): React.JSX.Element {
  return (
    <div className="row formatrow">
      <span>Format</span>
      <div className="seg" role="group" aria-label="Format">
        {FORMATS.map((f) => (
          <button key={f.id} type="button" title={f.use} aria-pressed={project.format === f.id} onClick={() => edit((d) => (d.format = f.id))}>
            <i className={ICON[f.id]} aria-hidden="true" />
            {f.id}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Video format, as two buttons in the shape of the video. At the top of Export. */
export function FormatPicker({ project, edit }: { project: Project; edit: Edit }): React.JSX.Element {
  return (
    <div className="formats">
      <span>Format</span>
      <div role="group" aria-label="Format">
        {FORMATS.map((f) => (
          <button key={f.id} type="button" aria-pressed={project.format === f.id} onClick={() => edit((d) => (d.format = f.id))}>
            <i className={ICON[f.id]} aria-hidden="true" />
            <b>{f.id}</b>
            <small>{f.use}</small>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Design({
  project,
  card,
  edit,
  library,
  header,
}: {
  project: Project;
  card: ProjectCard | null;
  edit: Edit;
  library: ThemeLibrary;
  header: Omit<React.ComponentProps<typeof HeaderFooter>, 'project' | 'edit'>;
}): React.JSX.Element {
  return (
    <div className="inspector-body design">
      <FormatRow project={project} edit={edit} />
      <HeaderFooter project={project} edit={edit} {...header} />
      <Section title="Theme">
        <ThemePicker project={project} edit={edit} library={library} />
      </Section>
      <Section title="Colors">
        <ThemeColors project={project} onChange={(i, v) => edit((d) => applyColors(d, d.theme.colors.map((c, j) => (j === i ? v : c))), `color:${i}`)} />
        <PaletteFromPicture project={project} card={card} edit={edit} />
      </Section>
      <WallpaperSection project={project} edit={edit} />
      <Section title="Fonts">
        <FontPicker fonts={project.fonts} onChange={(fonts) => edit((d) => (d.fonts = fonts))} />
      </Section>
      <Section title="Motion">
        <MotionPicker project={project} card={card} onPick={(m) => edit((d) => (d.transition = m))} />
      </Section>
    </div>
  );
}
