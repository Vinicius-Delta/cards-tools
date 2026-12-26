/**
 * What the collectible card's form has of its own: the kind, picked from pictures of the card as the
 * motion is, and the swatches for the card's color and its border.
 */
import { createContext, useContext, useEffect, useState } from 'react';
import { BORDERS, MODELS, modelOf, OFFERED, OWN_BORDER, TEMPLATES, TYPES, type Model } from '../cards/collectible/colors';
import type { FaceTheme } from '../engine/types';
import type { Project, ProjectCard } from '../project/schema';
import { FieldContext } from './Fields';
import { Popover, usePopover } from './Popover';
import { cardFace, faceThumb } from './thumbs';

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
      <small className="hint">{picked ? picked.label : !auto ? 'Follows the theme.' : creature ? 'Follows the type.' : 'The border this kind of card comes with.'}</small>
    </>
  );
}

function Face({ project, card, model, urlOf }: { project: Project; card: ProjectCard; model: Model; urlOf: (a: string) => string | undefined }): React.JSX.Element {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let live = true;
    const position = project.cards.findIndex((c) => c.id === card.id);
    const input = cardFace(project, card.id, urlOf, position);
    void faceThumb({ ...input, data: { ...input.data, model } }).then((p) => live && setUrl(p.url));
    return () => {
      live = false;
    };
  }, [project, card, model, urlOf]);
  return url ? <img src={url} alt="" /> : <span className="blank" />;
}

export function KindPicker({ project, card, onPick }: { project: Project; card: ProjectCard; onPick: (m: Model) => void }): React.JSX.Element {
  const pop = usePopover();
  const { urlOf } = useContext(FieldContext);
  const model = modelOf(card.data.model);
  const label = MODELS.find((m) => m.id === model)!.label;
  return (
    <>
      <div className="row">
        <span>Kind</span>
        <button type="button" className="picker themepick kindpick" aria-haspopup="dialog" aria-expanded={pop.open?.id === 'kind'} onClick={(e) => pop.toggle('kind', e)}>
          <Face project={project} card={card} model={model} urlOf={urlOf} />
          {label}
          <i aria-hidden="true">⌄</i>
        </button>
      </div>
      {pop.open ? (
        <Popover anchor={pop.open.anchor} label="Kind" className="themes kinds" focus={pop.open.focus} onClose={pop.close}>
          {MODELS.filter((m) => OFFERED.includes(m.id)).map((m) => (
            <button
              key={m.id}
              type="button"
              aria-label={m.label}
              aria-pressed={m.id === model}
              data-autofocus={m.id === model || undefined}
              onClick={() => {
                pop.close(true);
                onPick(m.id);
              }}
            >
              <Face project={project} card={card} model={m.id} urlOf={urlOf} />
              <span>{m.label}</span>
            </button>
          ))}
        </Popover>
      ) : null}
    </>
  );
}
