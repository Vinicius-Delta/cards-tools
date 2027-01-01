/**
 * Changing a card's type without losing what was written.
 *
 * Nothing is ever removed from `card.data`: fields the new type does not show just stay there
 * (and are saved), so switching back brings them back. Text that means the same thing in two
 * types (the paragraph, the list) is carried over, and `card.carried` remembers which types
 * already hold the latest version so an untouched round trip restores the original exactly.
 */
import { getCardType, rendererFor, sameBlocks, templateBlocks } from '../cards';
import { MAX_CHECKS } from '../cards/blocks/checklist';
import { MAX_ICONS } from '../cards/blocks/icongrid';
import type { BlockKind } from '../cards/blocks';
import type { Field } from '../cards/types';
import { isVideoName } from './media';
import { sanitizeData, type Carried, type ProjectCard } from './schema';

interface ListSlot {
  /** Name kept in `carried.seen`. */
  id: string;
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

const strings = (id: string, key: string, max?: number): ListSlot => ({
  id,
  key,
  max,
  read: (v) => arr(v).map(str),
  write: (items) => items.slice(0, max),
});

const COVER_LIST = strings('cover', 'items', 4);

/** The list-like field of each block that has one. */
const BLOCK_LISTS: Partial<Record<BlockKind, ListSlot>> = {
  chips: {
    id: 'chips',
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
  icongrid: {
    id: 'icongrid',
    key: 'icons',
    max: MAX_ICONS,
    read: (v) => arr(v).map((c) => str(obj(c).label)),
    write(items, previous) {
      const old = arr(previous).map(obj);
      return items.slice(0, MAX_ICONS).map((label, i) => {
        // same label keeps its icon; a renamed item keeps the one at its position
        const match = old.find((c) => c.label === label) ?? (items.length === old.length ? old[i] : undefined);
        return { icon: str(match?.icon), image: str(match?.image), label };
      });
    },
  },
  checklist: strings('checklist', 'checks', MAX_CHECKS),
  board: {
    id: 'board',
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

/** The paragraph a card shows, if any: its field, and the name `carried.seen` knows it by. */
function bodySlot(type: string, blocks: BlockKind[] | undefined): { id: string; key: string } | undefined {
  if (type === 'cover') return { id: 'cover', key: 'tagline' };
  // the same field as a text block, so it is the same stored paragraph
  if (type === 'full-image') return { id: 'statement', key: 'body' };
  if (blocks?.includes('text')) return { id: 'statement', key: 'body' };
  if (blocks?.includes('badge')) return { id: 'badge', key: 'sub' };
  return undefined;
}

/** The list a card shows, if any. */
function listSlot(type: string, blocks: BlockKind[] | undefined): ListSlot | undefined {
  if (type === 'cover') return COVER_LIST;
  const kind = blocks?.find((b) => BLOCK_LISTS[b]);
  return kind && BLOCK_LISTS[kind];
}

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

/** Changes a card to a template (or the cover), keeping what was written. */
export function retype(card: ProjectCard, toId: string): Retype {
  const toBlocks = templateBlocks(toId);
  const fromBlocks = card.blocks ?? templateBlocks(card.type);
  if (card.type === toId && sameBlocks(fromBlocks, toBlocks)) return { card, hidden: [], examples: [] };
  const from = rendererFor(card);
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
  const fromBody = bodySlot(card.type, fromBlocks);
  if (fromBody) {
    const value = str(current[fromBody.key]);
    if (!carried.body || carried.body.value !== value) carried.body = { value, seen: [fromBody.id] };
  }
  const toBody = bodySlot(toId, toBlocks);
  if (toBody && carried.body) {
    if (!carried.body.seen.includes(toBody.id) || !(toBody.key in data)) {
      data[toBody.key] = carried.body.value;
      carried.body.seen.push(toBody.id);
    }
    if (fromBody) moved.add(fromBody.key);
  }

  // ---- list ----------------------------------------------------------------------------------
  const fromList = listSlot(card.type, fromBlocks);
  if (fromList) {
    const shown = fromList.read(current[fromList.key]);
    const known = carried.list?.value;
    // compare as this type would show the known value, so a cap or a format is not read as an edit
    const asShown = known && fromList.read(fromList.write(known, current[fromList.key]));
    if (!asShown || !same(asShown, shown)) {
      const tail = known && fromList.max !== undefined ? known.slice(fromList.max) : [];
      carried.list = { value: [...shown, ...tail], seen: [fromList.id] };
    }
  }
  const toList = listSlot(toId, toBlocks);
  if (toList && carried.list) {
    const items = carried.list.value;
    if (!carried.list.seen.includes(toList.id) || !(toList.key in data)) {
      data[toList.key] = toList.write(items, data[toList.key]);
      carried.list.seen.push(toList.id);
    }
    if (fromList) {
      moved.add(fromList.key);
      const cut = toList.max === undefined ? 0 : items.length - toList.max;
      if (cut > 0) hidden.push(`${plural(cut, 'list item')} (${to.label} shows ${toList.max})`);
      const counted = arr(current[fromList.key]).some((c) => typeof obj(c).count === 'number' && (obj(c).count as number) >= 0);
      if (fromList.id === 'chips' && toList.id !== 'chips' && counted) hidden.push('Chip counts');
      if (fromList.id === 'icongrid' && toList.id !== 'icongrid' && arr(current[fromList.key]).some((c) => obj(c).icon || obj(c).image)) hidden.push('Icons');
    }
  }

  // ---- everything the new type has no field for ----------------------------------------------
  const toKeys = new Set(to.fields.map((f) => f.key));
  // only the full image card plays a video: anywhere else it is kept, but not shown
  if (isVideoName(current.image) && toId !== 'full-image') {
    hidden.push('Video');
    for (const key of ['image', 'videoIn', 'videoOut', 'videoFor']) moved.add(key);
  }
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
      blocks: toBlocks,
      data: sanitizeData(to, data),
      carried: carried.body || carried.list ? carried : undefined,
    },
    hidden: [...new Set(hidden)],
    examples,
  };
}

/** A field as the confirmation window names it. */
const NAMES: Record<string, string> = { image: 'Image', image2: 'Second image', imageLayout: 'Image layout', checks: 'Checklist items', images: 'Screenshots', page: 'Website recording', pageHead: 'Website recording', videoIn: 'Video trim', videoOut: 'Video trim', videoFor: 'Video trim', compareBefore: 'Before picture', compareAfter: 'After picture', compareBeforeLabel: 'Before label', compareAfterLabel: 'After label', rows: 'Board rows', slotsLabel: 'Second group title', slots: 'Second group', icons: 'Icon grid' };

function describe(f: Field, v: unknown): string {
  const name = NAMES[f.key] ?? f.block ?? f.label.replace(/ \(.*\)$/, '');
  if (f.kind === 'list') return `${name} (${arr(v).filter((x) => written(x, undefined)).length})`;
  return name;
}
