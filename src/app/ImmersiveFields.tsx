/**
 * The form of an immersive card: its art in three layers with the dive's button, then what is laid
 * over the art, each part with a switch that takes it off the card and keeps what was typed.
 */
import { useContext, useId, useMemo } from 'react';
import { ENERGIES, energySeal, isEnergy, type EnergyId } from '../cards/collectible/energy';
import { costLabel, COSTS, type ImmersiveAttack, type ImmersiveData } from '../cards/collectible/immersive';
import { useFileDrop } from './DropZone';
import { FieldContext, ImageEditContext } from './Fields';
import { Popover, usePopover } from './Popover';

type Data = ImmersiveData & Record<string, unknown>;
type Set = (key: string, value: unknown, coalesceKey?: string) => void;

const LAYERS = [
  { field: 'cutout', title: 'Character', about: 'Closest to the camera, transparent PNG' },
  { field: 'front', title: 'Props', about: 'Behind the character' },
  { field: 'image', title: 'Background', about: 'Bigger than the card' },
] as const;

function Layer({ layer, value, only, onChange }: { layer: (typeof LAYERS)[number]; value: string; only: boolean; onChange: (v: string) => void }): React.JSX.Element {
  const ctx = useContext(FieldContext);
  const edit = useContext(ImageEditContext);
  const add = (files: File[]): void => void ctx.addImage(files[0]).then(onChange, () => undefined);
  const { over, wrong, take, handlers } = useFileDrop(add);
  const input = useId();
  const url = value ? ctx.urlOf(value) : undefined;
  const fileName = value.slice('assets/'.length).replace(/-[0-9a-f]{8}(?=\.\w+$)/, '');
  const about = value ? (!url ? `Missing: ${value}` : only ? 'The only image so far' : layer.about) : layer.field === 'image' ? 'Fills the whole card' : 'Optional, adds depth';
  const choose = (): void => document.getElementById(input)?.click();
  return (
    <div className={`layer ${over ? 'over' : ''}`} data-layer={layer.field} {...handlers}>
      <span className="shot">{url ? <img src={url} alt="" /> : <span aria-hidden="true">+</span>}</span>
      <div className="what">
        <div className="name">
          <b>{layer.title}</b>
          {value ? <small title={fileName}>{fileName}</small> : null}
        </div>
        <small>{wrong ? 'That file is not a picture.' : about}</small>
        <div className="acts">
          {value ? (
            <>
              {url && edit ? (
                <button type="button" aria-label={`Edit the ${layer.title.toLowerCase()} image`} onClick={(e) => edit(e.currentTarget.getBoundingClientRect(), undefined, layer.field)}>
                  Edit…
                </button>
              ) : null}
              <button type="button" aria-label={`Replace the ${layer.title.toLowerCase()} image`} onClick={choose}>
                Replace…
              </button>
              <button type="button" aria-label={`Remove the ${layer.title.toLowerCase()} image`} onClick={() => onChange('')}>
                Remove
              </button>
            </>
          ) : (
            <button type="button" aria-label={`Add the ${layer.title.toLowerCase()} image`} onClick={choose}>
              Add image…
            </button>
          )}
        </div>
      </div>
      <input
        id={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          if (e.target.files) take(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}

const icons = new Map<EnergyId, string>();
function iconOf(id: EnergyId): string {
  let url = icons.get(id);
  if (!url) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    energySeal(c.getContext('2d')!, 32, 32, 46, id);
    url = c.toDataURL();
    icons.set(id, url);
  }
  return url;
}

function TypeIcon({ id }: { id: string }): React.JSX.Element {
  return isEnergy(id) ? <img src={iconOf(id)} alt="" /> : <span className="none" aria-hidden="true" />;
}

/** One of the twelve types, or none, each with its seal. */
function TypePicker({ label, field, value, onPick }: { label: string; field: string; value: string; onPick: (v: string) => void }): React.JSX.Element {
  const pop = usePopover();
  const options = useMemo(() => [{ id: 'none', label: 'No type' }, ...ENERGIES], []);
  const current = options.find((o) => o.id === value) ?? options[0];
  return (
    <>
      <div className="row">
        <span>{label}</span>
        <button type="button" className="picker typepick" data-field={field} aria-label={`${label}: ${current.label}`} aria-haspopup="dialog" aria-expanded={pop.open?.id === field} onClick={(e) => pop.toggle(field, e)}>
          <span>
            <TypeIcon id={current.id} />
            {current.label}
          </span>
          <i aria-hidden="true">⌄</i>
        </button>
      </div>
      {pop.open ? (
        <Popover anchor={pop.open.anchor} label={label} className="typelist" focus={pop.open.focus} onClose={pop.close}>
          <div>
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                aria-pressed={o.id === current.id}
                data-autofocus={o.id === current.id || undefined}
                onClick={() => {
                  pop.close(true);
                  onPick(o.id);
                }}
              >
                <TypeIcon id={o.id} />
                {o.label}
              </button>
            ))}
          </div>
        </Popover>
      ) : null}
    </>
  );
}

function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }): React.JSX.Element {
  return <input type="checkbox" role="switch" className="switch" aria-label={`${label} on the card`} checked={on} onChange={(e) => onChange(e.target.checked)} />;
}

/** A part of the card that can be left off it: its heading holds the switch. */
function Part({ title, on, onSwitch, children }: { title: string; on: boolean; onSwitch: (on: boolean) => void; children: React.ReactNode }): React.JSX.Element {
  return (
    <section className="block">
      <h4 className="switched">
        {title}
        <Switch label={title} on={on} onChange={onSwitch} />
      </h4>
      {on ? children : <small className="hint">Off the card. What you typed is kept.</small>}
    </section>
  );
}

function Row({ label, children, onSwitch, on }: { label: string; children: React.ReactNode; on?: boolean; onSwitch?: (on: boolean) => void }): React.JSX.Element {
  return (
    <div className={`row ${onSwitch ? 'withswitch' : ''}`}>
      <span>{label}</span>
      {children}
      {onSwitch ? <Switch label={label} on={on !== false} onChange={onSwitch} /> : null}
    </div>
  );
}

export function ImmersiveFields({ data, onChange, number, total, post, onDive }: { data: Data; onChange: Set; number: number; total: number; /** A 4:5 post has no dive. */ post: boolean; onDive?: () => void }): React.JSX.Element {
  const filled = LAYERS.filter((l) => data[l.field]).length;
  const attack: ImmersiveAttack = { ...{ name: '', damage: '', cost: '1+0', text: '' }, ...(data.attack as Partial<ImmersiveAttack> | undefined) };
  const strike = (key: keyof ImmersiveAttack, value: string): void => onChange('attack', { ...attack, [key]: value }, `attack.${key}`);
  const type = ENERGIES.find((e) => e.id === data.energy)?.label ?? 'type';
  const text = (key: keyof ImmersiveData & string, label: string, rows?: number, limit?: number): React.JSX.Element => (
    <Row label={label}>
      {rows ? (
        <textarea aria-label={label} rows={rows} value={String(data[key] ?? '')} onChange={(e) => onChange(key, e.target.value, key)} />
      ) : (
        <input type="text" aria-label={label} maxLength={limit} value={String(data[key] ?? '')} onChange={(e) => onChange(key, e.target.value, key)} />
      )}
    </Row>
  );
  return (
    <>
      <section className="block">
        <h4 className="switched">
          Art layers <small>front at the top</small>
        </h4>
        {LAYERS.map((l) => (
          <Layer key={l.field} layer={l} value={String(data[l.field] ?? '')} only={filled === 1} onChange={(v) => onChange(l.field, v)} />
        ))}
        <button type="button" className="dive" disabled={!onDive} onClick={onDive}>
          ▶ Play dive
        </button>
        <small className="hint">
          {post
            ? 'A 4:5 post has no dive: the card stays still.'
            : filled > 1
              ? 'Each layer moves at its own speed.'
              : filled === 1
                ? 'With one image the camera only zooms in. Add a character or props layer for depth.'
                : 'Add an image for the camera to dive into.'}
        </small>
      </section>

      <section className="block">
        <h4>Card</h4>
        {text('name', 'Name')}
        <Row label="HP">
          <input
            type="number"
            aria-label="HP"
            min={0}
            max={999}
            placeholder="Empty: no HP on the card"
            value={typeof data.hp === 'number' && data.hp >= 0 ? data.hp : ''}
            onChange={(e) => {
              const n = e.target.valueAsNumber;
              if (Number.isFinite(n)) onChange('hp', Math.min(999, Math.max(0, Math.round(n))), 'hp');
              else if (e.target.value === '') onChange('hp', -1, 'hp');
            }}
          />
        </Row>
        <TypePicker label="Type" field="energy" value={data.energy} onPick={(v) => onChange('energy', v)} />
        {text('quote', 'Quote', 2)}
      </section>

      <Part title="Attack" on={data.showAttack !== false} onSwitch={(on) => onChange('showAttack', on)}>
        <Row label="Name">
          <input type="text" aria-label="Attack name" value={attack.name} onChange={(e) => strike('name', e.target.value)} />
        </Row>
        <Row label="Damage">
          <input type="text" aria-label="Damage" value={attack.damage} onChange={(e) => strike('damage', e.target.value)} />
        </Row>
        <Row label="Cost">
          <select aria-label="Cost" value={COSTS.includes(attack.cost) ? attack.cost : '1+0'} onChange={(e) => strike('cost', e.target.value)}>
            {COSTS.map((c) => (
              <option key={c} value={c}>
                {costLabel(c, type)}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Text">
          <textarea aria-label="Attack text" rows={3} value={attack.text} onChange={(e) => strike('text', e.target.value)} />
        </Row>
      </Part>

      <Part title="Stats" on={data.showStats !== false} onSwitch={(on) => onChange('showStats', on)}>
        <TypePicker label="Weakness" field="weakness" value={data.weakness} onPick={(v) => onChange('weakness', v)} />
        {text('weaknessAmount', 'Amount', undefined, 6)}
        <Row label="Retreat">
          <input
            type="number"
            aria-label="Retreat"
            min={0}
            max={4}
            value={data.retreat ?? 0}
            onChange={(e) => {
              const n = e.target.valueAsNumber;
              onChange('retreat', Number.isFinite(n) ? Math.min(4, Math.max(0, Math.round(n))) : 0, 'retreat');
            }}
          />
        </Row>
      </Part>

      <Part title="Rule band" on={data.showRule !== false} onSwitch={(on) => onChange('showRule', on)}>
        {text('ruleTitle', 'Title')}
        {text('ruleText', 'Text', 3)}
      </Part>

      <section className="block">
        <h4>Footer</h4>
        <Row label="Rarity" on={data.showStars !== false} onSwitch={(on) => onChange('showStars', on)}>
          <select aria-label="Rarity" value={data.stars} onChange={(e) => onChange('stars', e.target.value)}>
            {['1', '2', '3'].map((n) => (
              <option key={n} value={n}>
                {'★'.repeat(Number(n))}
              </option>
            ))}
          </select>
        </Row>
        <Row label="Number" on={data.showNumber !== false} onSwitch={(on) => onChange('showNumber', on)}>
          <input type="text" aria-label="Number" readOnly value={number > 0 ? `${number} of ${total}, deck order` : 'Hidden card'} />
        </Row>
        <Row label="Illustrator" on={data.showCredit !== false} onSwitch={(on) => onChange('showCredit', on)}>
          <input type="text" aria-label="Illustrator" value={String(data.artist ?? '')} onChange={(e) => onChange('artist', e.target.value, 'artist')} />
        </Row>
        <small className="hint">No music of its own.</small>
      </section>
    </>
  );
}
