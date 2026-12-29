/**
 * Text to cards, by rules only: the words are split, never rewritten. A short line or `# Title`
 * starts a card, list lines become a checklist, a line that starts with a measure becomes a big
 * number, a short comma list becomes chips, `---` forces a new card and the rest is body text.
 */
import { MAX_BLOCKS, type BlockKind } from '../cards/blocks';
import type { Format } from '../engine/types';
import { uid, type ProjectCard } from './schema';

export type ListStyle = 'plain' | 'numbered' | 'checkbox';

export interface DraftCard {
  /** The template the card is filed under. */
  type: 'statement' | 'chips' | 'checklist';
  blocks: BlockKind[];
  data: Record<string, unknown>;
  /** Set when a long list or paragraph runs over several cards: [this one, how many]. */
  part?: [number, number];
}

export type Token =
  | { kind: 'break' }
  | { kind: 'title'; text: string }
  | { kind: 'list'; style: ListStyle; start: number; items: string[] }
  | { kind: 'stat'; value: number; suffix: string; label: string }
  | { kind: 'chips'; labels: string[] }
  | { kind: 'text'; body: string };

/** As many as a checklist shows. */
const LIST_MAX = 5;
const CHIPS_MAX = 12;
/** About what can be read while a card is on screen. */
const TEXT_MAX = 240;
const TITLE_MAX = 48;

/** How much fits under a headline, in rows of about one list item, and how long a row of text is. */
const ROOM: Record<Format, { rows: number; chars: number; chips: number }> = {
  '9:16': { rows: 12, chars: 45, chips: 3 },
  '16:9': { rows: 7, chars: 80, chips: 6 },
  '4:5': { rows: 6, chars: 60, chips: 6 },
};

/** The rows a block of content takes; the headline is not counted. */
function rows(kind: BlockKind, data: Record<string, unknown>, format: Format): number {
  const room = ROOM[format];
  if (kind === 'text') return Math.ceil((data.body as string).length / room.chars);
  if (kind === 'checklist') return (data.checks as string[]).length;
  if (kind === 'chips') return Math.ceil((data.chips as unknown[]).length / room.chips) * 1.5;
  return kind === 'stat' ? 2 : 0;
}

const BREAK = /^(-{3,}|\*{3,}|_{3,})$/;
const HEADING = /^#{1,6}\s+(.*?)\s*#*$/;
const BOX = /^(?:[-*•‣–]\s*)?\[[ xX]?\]\s*(.+)$/;
const BULLET = /^[-*•‣–]\s+(.+)$/;
const NUMBER = /^(\d{1,3})[.)]\s+(.+)$/;
const STAT = /^(\d{1,6}(?:[.,]\d{1,2})?)(\s?%|x|×|\+|k|K|M|B|ms|s|h|min)(?:\s+(.{1,36}))?$/;

function listItem(line: string): { style: ListStyle; text: string; n: number } | null {
  let m = BOX.exec(line);
  if (m) return { style: 'checkbox', text: m[1], n: 1 };
  m = BULLET.exec(line);
  if (m) return { style: 'plain', text: m[1], n: 1 };
  m = NUMBER.exec(line);
  if (m) return { style: 'numbered', text: m[2], n: Number(m[1]) };
  return null;
}

function statLine(line: string): Token | null {
  const m = STAT.exec(line);
  if (!m) return null;
  const value = Number(m[1].replace(',', '.'));
  const suffix = m[2].trim();
  // "1990s" is a decade, not a number of seconds
  if (suffix === 's' && value >= 1000) return null;
  return { kind: 'stat', value, suffix, label: (m[3] ?? '').replace(/\.$/, '') };
}

function chipsLine(line: string): Token | null {
  if (/[.;:!?]$/.test(line)) return null;
  const labels = line.split(',').map((s) => s.trim());
  if (labels.length < 3 || labels.some((s) => !s || s.length > 22 || s.split(/\s+/).length > 3)) return null;
  return { kind: 'chips', labels };
}

const looksLikeTitle = (line: string): boolean => line.length <= TITLE_MAX && line.split(/\s+/).length <= 8 && !/[.,;]$/.test(line);

function tokens(source: string): Token[] {
  const lines = source.split(/\r?\n/).map((l) => l.trim());
  const out: Token[] = [];
  /** Lines of the paragraph being read. */
  let para: string[] = [];
  let atStart = true;
  const endPara = (): void => {
    if (para.length) out.push({ kind: 'text', body: para.join(' ') });
    para = [];
  };

  lines.forEach((line, i) => {
    if (!line) {
      endPara();
      atStart = true;
      return;
    }
    const startsBlock = atStart;
    atStart = false;
    if (BREAK.test(line)) {
      endPara();
      out.push({ kind: 'break' });
      atStart = true;
      return;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      endPara();
      if (heading[1]) out.push({ kind: 'title', text: heading[1] });
      return;
    }
    const item = listItem(line);
    if (item) {
      endPara();
      const last = out[out.length - 1];
      // a list goes on over blank lines; numbering that starts again is a new one
      if (last?.kind === 'list' && last.style === item.style && !(item.style === 'numbered' && item.n === 1)) last.items.push(item.text);
      else out.push({ kind: 'list', style: item.style, start: item.n, items: [item.text] });
      return;
    }
    // a line inside a paragraph is part of its sentence, whatever it looks like
    if (!para.length) {
      const found = statLine(line) ?? chipsLine(line);
      if (found) {
        out.push(found);
        return;
      }
      const next = lines[i + 1] ?? '';
      // a line that goes on in lower case is a wrapped sentence, not a title
      const free = !!next || out[out.length - 1]?.kind !== 'title';
      if (startsBlock && looksLikeTitle(line) && free && !/^\p{Ll}/u.test(next)) {
        out.push({ kind: 'title', text: line.replace(/:$/, '') });
        return;
      }
    }
    para.push(line);
  });
  endPara();
  return out;
}

/** `items` in as few groups of at most `max` as it takes, as even as they can be. */
function split<T>(items: T[], max: number): T[][] {
  const n = Math.ceil(items.length / max);
  const out: T[][] = [];
  let at = 0;
  for (let i = 0; i < n; i++) {
    const size = Math.ceil((items.length - at) / (n - i));
    out.push(items.slice(at, at + size));
    at += size;
  }
  return out;
}

/** A long paragraph, cut between sentences (between words when one sentence is too long). */
function chunks(body: string): string[] {
  if (body.length <= TEXT_MAX) return [body];
  const sentences = body.split(/(?<=[.!?…])\s+/);
  const pieces = sentences.flatMap((s) => (s.length <= TEXT_MAX ? [s] : s.split(/\s+/)));
  const out: string[] = [];
  for (const p of pieces) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + 1 + p.length <= TEXT_MAX) out[out.length - 1] = `${last} ${p}`;
    else out.push(p);
  }
  return out;
}

export function cardsFromText(source: string, format: Format = '9:16'): DraftCard[] {
  return draftsOf(tokens(source), format);
}

/** The cards that titles, lists and paragraphs make, split so that each fits. */
export function draftsOf(parts: Token[], format: Format): DraftCard[] {
  const cards: DraftCard[] = [];
  let cur: DraftCard | null = null;
  /** The last title, repeated on the cards its content runs over to. */
  let section = '';

  const open = (title: string): DraftCard => {
    const card: DraftCard = { type: 'statement', blocks: title ? ['title'] : [], data: title ? { title } : {} };
    cards.push(card);
    cur = card;
    return card;
  };

  const full = (card: DraftCard, kind: BlockKind, data: Record<string, unknown>): boolean => {
    if (card.blocks.includes(kind) || card.blocks.length >= MAX_BLOCKS) return true;
    const used = card.blocks.reduce((sum, k) => sum + rows(k, card.data, format), 0);
    return used > 0 && used + rows(kind, data, format) > ROOM[format].rows;
  };

  const add = (kind: BlockKind, data: Record<string, unknown>, fresh = false): DraftCard => {
    const card = !cur || fresh || full(cur, kind, data) ? open(section) : cur;
    card.blocks.push(kind);
    Object.assign(card.data, data);
    if (kind === 'checklist') card.type = 'checklist';
    else if (kind === 'chips' && card.type === 'statement') card.type = 'chips';
    return card;
  };

  const spread = <T>(groups: T[], put: (group: T, fresh: boolean) => DraftCard): void => {
    groups.forEach((g, i) => {
      const card = put(g, i > 0);
      if (groups.length > 1) card.part = [i + 1, groups.length];
    });
  };

  for (const t of parts) {
    switch (t.kind) {
      case 'break':
        cur = null;
        section = '';
        break;
      case 'title':
        section = t.text;
        open(section);
        break;
      case 'list': {
        let at = t.start;
        spread(split(t.items, LIST_MAX), (items, fresh) => {
          const data: Record<string, unknown> = { listStyle: t.style, checks: items };
          if (t.style === 'numbered' && at !== 1) data.checkStart = at;
          at += items.length;
          return add('checklist', data, fresh);
        });
        break;
      }
      case 'stat':
        add('stat', { stat: { value: t.value, suffix: t.suffix, label: t.label } });
        break;
      case 'chips':
        spread(split(t.labels, CHIPS_MAX), (labels, fresh) =>
          add('chips', { chips: labels.map((label) => ({ label, count: -1 })), slotsLabel: '', slots: [] }, fresh),
        );
        break;
      case 'text':
        spread(chunks(t.body), (body, fresh) => add('text', { body }, fresh));
        break;
    }
  }
  return cards;
}

/** The draft as a project card; `position` picks its color, in the deck's rotation. */
export function draftCard(draft: DraftCard, palettes: string[], position: number): ProjectCard {
  return {
    id: uid(),
    type: draft.type,
    blocks: draft.blocks,
    data: { kicker: '', line: '', ...draft.data },
    palette: palettes[position % palettes.length],
  };
}
