/**
 * What the collectible card's form has of its own: the kind, picked from pictures of the card as the
 * motion is, and the swatches for the card's color and its border.
 */
import { createContext, useContext, useEffect, useState } from 'react';
import { BORDERS, LAYOUTS, layoutOf, MODELS, modelOf, OFFERED, OWN_BORDER, TEMPLATES, TYPES, type Layout, type Model } from '../cards/collectible/colors';
import { RARITIES, rarityOf } from '../cards/collectible/impact';
import type { FaceTheme } from '../engine/types';
import type { Project, ProjectCard } from '../project/schema';
import { FieldContext } from './Fields';
import { Popover, usePopover } from './Popover';
import { breathe } from './breathe';
import { cardFace, faceThumb } from './thumbs';
import { warmImpact } from '../cards/collectible/impact';

/** The kind of the card being edited, its theme colors and, for a creature, its type. */
export const CollectibleContext = createContext<{ model: Model; theme: FaceTheme | null; type?: string }>({ model: 'creature', theme: null });

export function Swatches({ label, which, value, onChange }: { label: string; which: 'card' | 'border'; value: string; onChange: (v: string) => void }): React.JSX.Element {
  const { model, theme, type } = useContext(CollectibleContext);
  const list = which === 'card' ? TEMPLATES[model] : BORDERS;
  const picked = list.find((t) => t.id === value);
  // a border has only its own look and the presets; a creature's color also has its type's, and a
  // template of another kind of card shows as whichever of those is drawn
  const creature = which === 'card' && model === 'creature';
  const auto = which === 'border' ? !picked : creature && !picked && value !== 'theme';
  const themed = !picked && !auto;
  const standard = which === 'border' ? OWN_BORDER[model] : (TYPES.find((t) => t.id === type)?.color ?? TYPES[0].color);
  return (
    <>
      <div className="row swatchrow">
        <span>{label}</span>
        <div className="swatchset" role="group" aria-label={label}>
          {which === 'border' || creature ? (
            <button type="button" className="mid theme" title={creature ? "The type's color" : "The card's own border"} aria-label="Default" aria-pressed={auto} onClick={() => onChange('auto')}>
              <i style={{ background: standard }} />
              Default
            </button>
          ) : null}
          {which === 'card' ? (
            <button type="button" className="mid theme" title="Follow the theme" aria-label="Theme" aria-pressed={themed} onClick={() => onChange('theme')}>
              <i style={{ background: theme?.top }} />
              Theme
            </button>
          ) : null}
          {list.map((t) => (
            <button key={t.id} type="button" className="mid" title={t.label} aria-label={t.label} aria-pressed={picked?.id === t.id} style={{ background: t.color }} onClick={() => onChange(t.id)} />
          ))}
        </div>
      </div>
      {/* a card's color goes without a caption: each swatch gives its name on hover */}
      {which === 'border' ? <small className="hint">{picked ? picked.label : 'The border this kind of card comes with.'}</small> : null}
    </>
  );
}

function Face({ project, card, change, urlOf }: { project: Project; card: ProjectCard; change: Record<string, unknown>; urlOf: (a: string) => string | undefined }): React.JSX.Element {
  const [url, setUrl] = useState('');
  const what = JSON.stringify(change);
  useEffect(() => {
    let live = true;
    const position = project.cards.findIndex((c) => c.id === card.id);
    const input = cardFace(project, card.id, urlOf, position);
    void faceThumb({ ...input, icon: true, data: { ...input.data, ...(JSON.parse(what) as Record<string, unknown>) } }).then((p) => live && setUrl(p.own ?? p.url));
    return () => {
      live = false;
    };
  }, [project, card, what, urlOf]);
  return url ? <img src={url} alt="" /> : <span className="blank" />;
}

/** A choice made from pictures of the card itself, as each option would draw it. */
function CardPicker<T extends string>({ label, field, value, options, project, card, onPick }: { label: string; field: string; value: T; options: { id: T; label: string }[]; project: Project; card: ProjectCard; onPick: (id: T) => void }): React.JSX.Element {
  const pop = usePopover();
  const { urlOf } = useContext(FieldContext);
  // a card made as a kind that is no longer offered still says what it is
  const name = options.find((o) => o.id === value)?.label ?? MODELS.find((m) => m.id === value)?.label ?? value;
  // with the kinds in sight one of them is about to be picked: the Impact card's badges are slow to
  // paint the first time, so they are painted now
  const choosing = field === 'model' && !!pop.open && options.some((o) => o.id === 'impact');
  useEffect(() => {
    if (!choosing) return;
    let live = true;
    void (async () => {
      for (const _ of warmImpact()) {
        await breathe();
        if (!live) return;
      }
    })();
    return () => {
      live = false;
    };
  }, [choosing]);
  return (
    <>
      <div className="row">
        <span>{label}</span>
        <button type="button" className="picker themepick kindpick" data-field={field} aria-haspopup="dialog" aria-expanded={pop.open?.id === field} onClick={(e) => pop.toggle(field, e)}>
          <Face project={project} card={card} change={{ [field]: value }} urlOf={urlOf} />
          {name}
          <i aria-hidden="true">⌄</i>
        </button>
      </div>
      {pop.open ? (
        <Popover anchor={pop.open.anchor} label={label} className={`themes kinds ${field}s`} focus={pop.open.focus} onClose={pop.close}>
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-label={o.label}
              aria-pressed={o.id === value}
              data-autofocus={o.id === value || undefined}
              onClick={() => {
                pop.close(true);
                onPick(o.id);
              }}
            >
              <Face project={project} card={card} change={{ [field]: o.id }} urlOf={urlOf} />
              <span>{o.label}</span>
            </button>
          ))}
        </Popover>
      ) : null}
    </>
  );
}

export function KindPicker({ project, card, onPick }: { project: Project; card: ProjectCard; onPick: (m: Model) => void }): React.JSX.Element {
  return <CardPicker label="Kind" field="model" value={modelOf(card.data.model)} options={MODELS.filter((m) => OFFERED.includes(m.id))} project={project} card={card} onPick={onPick} />;
}

export function LayoutPicker({ project, card, onPick }: { project: Project; card: ProjectCard; onPick: (l: Layout) => void }): React.JSX.Element {
  return <CardPicker label="Layout" field="layout" value={layoutOf(card.data.layout)} options={LAYOUTS} project={project} card={card} onPick={onPick} />;
}

export function RarityPicker({ project, card, onPick }: { project: Project; card: ProjectCard; onPick: (rarity: string) => void }): React.JSX.Element {
  return <CardPicker label="Rarity" field="rarity" value={String(rarityOf(card.data.rarity))} options={RARITIES} project={project} card={card} onPick={onPick} />;
}
