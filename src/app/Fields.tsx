import { createContext, useContext, useRef } from 'react';
import type { Field } from '../cards/types';
import { defaultFor } from '../project/schema';

/** What the form needs from the app: image storage. */
export interface FieldContextValue {
  urlOf(asset: string): string | undefined;
  /** Stores a picked file in the project and returns its asset name. */
  addImage(file: File): Promise<string>;
}
export const FieldContext = createContext<FieldContextValue>({ urlOf: () => undefined, addImage: async () => '' });

/** `key` lets the store merge consecutive edits to the same input into one undo step. */
export type OnChange = (value: unknown, coalesceKey?: string) => void;

interface Props {
  field: Field;
  value: unknown;
  onChange: OnChange;
  path: string;
}

export function FieldEditor({ field, value, onChange, path }: Props): React.JSX.Element {
  switch (field.kind) {
    case 'text':
      return (
        <label className="row">
          <span>{field.label}</span>
          <input type="text" value={str(value)} onChange={(e) => onChange(e.target.value, path)} />
        </label>
      );
    case 'multiline':
      return (
        <label className="row">
          <span>{field.label}</span>
          <textarea rows={3} value={str(value)} onChange={(e) => onChange(e.target.value, path)} />
        </label>
      );
    case 'number':
      return (
        <label className="row">
          <span>{field.label}</span>
          <input
            type="number"
            value={typeof value === 'number' && Number.isFinite(value) ? value : ''}
            min={field.min}
            max={field.max}
            step={field.step ?? 'any'}
            onChange={(e) => {
              const n = e.target.valueAsNumber;
              if (Number.isFinite(n)) onChange(n, path);
            }}
          />
        </label>
      );
    case 'select':
      return (
        <label className="row">
          <span>{field.label}</span>
          <select value={str(value)} onChange={(e) => onChange(e.target.value)}>
            {field.options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
      );
    case 'color':
      return <ColorRow label={field.label} value={str(value)} onChange={(v) => onChange(v, path)} />;
    case 'image':
      return <ImageRow label={field.label} value={str(value)} onChange={(v) => onChange(v)} />;
    case 'group': {
      const obj = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
      return (
        <fieldset className="group">
          <legend>{field.label}</legend>
          {field.fields.map((f) => (
            <FieldEditor
              key={f.key}
              field={f}
              value={obj[f.key]}
              path={`${path}.${f.key}`}
              onChange={(v, k) => onChange({ ...obj, [f.key]: v }, k)}
            />
          ))}
        </fieldset>
      );
    }
    case 'list':
      return <ListEditor field={field} value={value} onChange={onChange} path={path} />;
  }
}

const str = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v));

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }): React.JSX.Element {
  const valid = /^#[0-9a-f]{6}$/i.test(value);
  return (
    <label className="row">
      <span>{label}</span>
      <span className="color">
        <input type="color" value={valid ? value : '#888888'} onChange={(e) => onChange(e.target.value)} />
        <input type="text" value={value} spellCheck={false} onChange={(e) => onChange(e.target.value)} />
      </span>
    </label>
  );
}
export { ColorRow };

function ImageRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }): React.JSX.Element {
  const ctx = useContext(FieldContext);
  const input = useRef<HTMLInputElement>(null);
  const url = value ? ctx.urlOf(value) : undefined;
  return (
    <div className="row image">
      <span>{label}</span>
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
        {value ? (
          <button type="button" onClick={() => onChange('')} title="Remove image">
            ✕
          </button>
        ) : null}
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
    </div>
  );
}

function ListEditor({ field, value, onChange, path }: Props & { field: Extract<Field, { kind: 'list' }> }): React.JSX.Element {
  const items = Array.isArray(value) ? (value as unknown[]) : [];
  const set = (next: unknown[], k?: string): void => onChange(next, k);
  const move = (i: number, d: number): void => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    set(next);
  };
  const full = field.max !== undefined && items.length >= field.max;
  return (
    <fieldset className="list">
      <legend>
        {field.label} <small>{items.length}</small>
      </legend>
      {items.map((item, i) => (
        <div className="item" key={i}>
          <div className="itemfield">
            <FieldEditor
              field={{ ...field.item, label: `${field.itemLabel ?? 'Item'} ${i + 1}` }}
              value={item}
              path={`${path}[${i}]`}
              onChange={(v, k) => set(items.map((x, j) => (j === i ? v : x)), k)}
            />
          </div>
          <div className="itemtools">
            <button type="button" title="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
              ↑
            </button>
            <button type="button" title="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}>
              ↓
            </button>
            <button type="button" title="Remove" onClick={() => set(items.filter((_, j) => j !== i))}>
              ✕
            </button>
          </div>
        </div>
      ))}
      <button type="button" className="add" disabled={full} onClick={() => set([...items, defaultFor(field.item)])}>
        + Add {(field.itemLabel ?? 'item').toLowerCase()}
      </button>
    </fieldset>
  );
}
