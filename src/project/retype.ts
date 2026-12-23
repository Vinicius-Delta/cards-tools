/**
 * Changing a card's type without losing what was written.
 *
 * Nothing is ever removed from `card.data`: fields the new type does not show just stay there
 * (and are saved), so switching back brings them back. Text that means the same thing in two
 * types (the paragraph, the list) is carried over, and `card.carried` remembers which types
 * already hold the latest version so an untouched round trip restores the original exactly.
 */
import { getCardType } from '../cards';
import type { Field } from '../cards/types';
import { sanitizeData, type Carried, type ProjectCard } from './schema';

interface ListSlot {
  key: string;
  /** Most items the type shows. */
  max?: number;
  read(v: unknown): string[];
  /** `previous` is what the type stored last time, so extras (chip counts) can be kept. */
  write(items: string[], previous: unknown): unknown;
}

const BOARD_SEP = ' · ';
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});

const strings = (key: string, max?: number): ListSlot => ({
  key,
  max,
  read: (v) => arr(v).map(str),
  write: (items) => items.slice(0, max),
});

/** The paragraph-like field of each type. */
const BODY: Record<string, string> = { statement: 'body', cover: 'tagline', badge: 'sub' };

/** The list-like field of each type. */
const LIST: Record<string, ListSlot> = {
  cover: strings('items', 4),
  chips: {
    key: 'chips',
    read: (v) => arr(v).map((c) => str(obj(c).label)),
    write(items, previous) {
      const old = arr(previous).map(obj);
      return items.map((label, i) => {
        // same label keeps its count; a renamed chip keeps the count at its position
        const match = old.find((c) => c.label === label) ?? (items.length === old.length ? old[i] : undefined);
        return { label, count: typeof match?.count === 'number' ? match.count : -1 };
      });
    },
  },
  board: {
    key: 'rows',
    max: 6,
    read: (v) =>
      arr(v).map((r) => {
        const { left, right } = obj(r);
        return str(right) ? `${str(left)}${BOARD_SEP}${str(right)}` : str(left);
      }),
    write: (items) =>
      items.slice(0, 6).map((s) => {
        const [left, ...rest] = s.split(BOARD_SEP);
        return { left, right: rest.join(BOARD_SEP) };
      }),
  },
};

export interface Retype {
  card: ProjectCard;
  /** What the card has now and will stop showing, in words for the confirmation window. */
  hidden: string[];
  /** Fields of the new type that start with the type's example content. */
  examples: string[];
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** True when the user put something there (not empty and not just the type's example). */
function written(v: unknown, def: unknown): boolean {
  if (same(v, def)) return false;
  if (typeof v === 'string') return v.trim() !== '';
  if (Array.isArray(v)) return v.some((x) => written(x, undefined));
  if (typeof v === 'object' && v !== null) return Object.values(v).some((x) => written(x, undefined));
  return typeof v === 'number';
}

const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`;

export function retype(card: ProjectCard, toId: string): Retype {
  if (card.type === toId) return { card, hidden: [], examples: [] };
  const from = getCardType(card.type);
  const to = getCardType(toId);
  const fromDefaults = from.defaults as Record<string, unknown>;
  const toDefaults = to.defaults as Record<string, unknown>;
  const current: Record<string, unknown> = { ...fromDefaults, ...card.data };
  const data: Record<string, unknown> = { ...card.data };
  const carried: Carried = structuredClone(card.carried ?? {});
  /** Field keys of the old type whose content shows up in the new one. */
  const moved = new Set<string>();
  const hidden: string[] = [];

  // ---- paragraph -----------------------------------------------------------------------------
  const fromBody = BODY[card.type];
  if (fromBody) {
    const value = str(current[fromBody]);
    if (!carried.body || carried.body.value !== value) carried.body = { value, seen: [card.type] };
  }
  const toBody = BODY[toId];
  if (toBody && carried.body) {
    if (!carried.body.seen.includes(toId) || !(toBody in data)) {
      data[toBody] = carried.body.value;
      carried.body.seen.push(toId);
    }
    if (fromBody) moved.add(fromBody);
  }

  // ---- list ----------------------------------------------------------------------------------
  const fromList = LIST[card.type];
  if (fromList) {
    const shown = fromList.read(current[fromList.key]);
    const known = carried.list?.value;
    // compare as this type would show the known value, so a cap or a format is not read as an edit
    const asShown = known && fromList.read(fromList.write(known, current[fromList.key]));
    if (!asShown || !same(asShown, shown)) {
      const tail = known && fromList.max !== undefined ? known.slice(fromList.max) : [];
      carried.list = { value: [...shown, ...tail], seen: [card.type] };
    }
  }
  const toList = LIST[toId];
  if (toList && carried.list) {
    const items = carried.list.value;
    if (!carried.list.seen.includes(toId) || !(toList.key in data)) {
      data[toList.key] = toList.write(items, data[toList.key]);
      carried.list.seen.push(toId);
    }
    if (fromList) {
      moved.add(fromList.key);
      const cut = toList.max === undefined ? 0 : items.length - toList.max;
      if (cut > 0) hidden.push(`${plural(cut, 'list item')} (${to.label} shows ${toList.max})`);
      const counted = arr(current[fromList.key]).some((c) => typeof obj(c).count === 'number' && (obj(c).count as number) >= 0);
      if (card.type === 'chips' && counted) hidden.push('Chip counts');
    }
  }

  // ---- everything the new type has no field for ----------------------------------------------
  const toKeys = new Set(to.fields.map((f) => f.key));
  for (const f of from.fields) {
    if (toKeys.has(f.key) || moved.has(f.key)) continue;
    if (f.kind === 'color' || f.kind === 'select') {
      if (!same(current[f.key], fromDefaults[f.key])) hidden.push(f.label);
    } else if (written(current[f.key], fromDefaults[f.key])) {
      hidden.push(describe(f, current[f.key]));
    }
  }

  if (toId === 'board') {
    const rows = arr(data.rows).map(obj);
    if (rows.some((r) => str(r.left).length > 10 || str(r.right).length > 12)) hidden.push('Text longer than the board fits (cut off on screen)');
  }

  const examples = to.fields
    .filter((f) => !(f.key in data) && f.kind !== 'color' && f.kind !== 'select' && written(toDefaults[f.key], undefined) && (f.showIf?.({ ...toDefaults, ...data }) ?? true))
    .map((f) => f.label);

  return {
    card: {
      ...card,
      type: toId,
      data: sanitizeData(to, data),
      // the back label follows the type unless the user wrote their own
      back: { ...card.back, label: card.back.label === from.label ? to.label : card.back.label },
      carried: carried.body || carried.list ? carried : undefined,
    },
    hidden,
    examples,
  };
}

function describe(f: Field, v: unknown): string {
  if (f.kind === 'list') {
    const n = arr(v).filter((x) => written(x, undefined)).length;
    return `${f.label.replace(/ \(.*\)$/, '')} (${n})`;
  }
  return f.label.replace(/ \(.*\)$/, '');
}
