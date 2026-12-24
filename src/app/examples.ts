/** What a new project, a template or a new chart comes with and would go out as it is. */
import { BLOCKS } from '../cards/blocks';
import { templateBlocks } from '../cards';
import { DECK_TEMPLATES, type SampleCard } from '../project/deck-templates';
import { blankProject, shownCards, type Project, type ProjectCard } from '../project/schema';
import type { Selection } from './Panels';

export interface Example {
  /** Where it is edited. */
  where: Selection | 'brand';
  text: string;
}

/** The entries that hold each chart view's numbers. */
const CHART_DATA: Record<string, string[]> = {
  dots: ['dotsValue', 'dotsTotal'],
  towers: ['towerBefore', 'towerAfter'],
  calendar: ['daysBefore', 'daysNow'],
  funnel: ['funnelStages'],
  receipt: ['receiptItems'],
  race: ['race'],
  shrink: ['shrink'],
  curve: ['curvePoints'],
};

/** The same content, whatever order the keys were written in. */
const written = (v: unknown): string =>
  JSON.stringify(v, (_key, x: unknown) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

/** For a race and a shrink the numbers are the two sides, not the words around them. */
const numbers = (v: unknown): unknown => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
  const { before, now, after } = v as Record<string, unknown>;
  return { before, now, after };
};

const SAMPLES: SampleCard[] = DECK_TEMPLATES.flatMap((t) => t.cards);

function hasExampleData(card: ProjectCard): boolean {
  if (!(card.blocks ?? templateBlocks(card.type))?.includes('chart')) return false;
  const data: Record<string, unknown> = { ...BLOCKS.chart.defaults, ...card.data };
  const keys = CHART_DATA[String(data.chartView)] ?? CHART_DATA.dots;
  // the numbers a new chart has, or those a template's chart of this view has
  const usual = [BLOCKS.chart.defaults, ...SAMPLES.filter((s) => s.type === 'chart' && s.data.chartView === data.chartView).map((s) => ({ ...BLOCKS.chart.defaults, ...s.data }))] as Record<string, unknown>[];
  return usual.some((u) => keys.every((k) => written(numbers(data[k])) === written(numbers(u[k]))));
}

/** Headings such as "Next" or "Timeline" are fine to keep: what a template wrote under them is not. */
const HEADINGS = ['title', 'name', 'listStyle'];

function hasSampleText(card: ProjectCard): boolean {
  return SAMPLES.some(
    (s) =>
      s.type === card.type &&
      s.type !== 'chart' &&
      // a before and after has no other words than its headline, so that one counts
      Object.entries(s.data).some(([k, v]) => (!HEADINGS.includes(k) || !!s.blocks?.includes('compare')) && v !== '' && written(card.data[k]) === written(v)),
  );
}

/**
 * `ends`: what is exported shows the opening and the closing. `cards`: positions, among the cards
 * shown in the video, of those it takes; all of them when absent.
 */
export function examplesLeft(p: Project, ends: boolean, cards?: number[]): Example[] {
  const blank = blankProject();
  const found: Example[] = [];
  const check = (where: Example['where'], label: string, value: string, ...examples: string[]): void => {
    if (examples.includes(value.trim())) found.push({ where, text: `${label}: “${value.trim()}”` });
  };
  const openings = [blank.intro.headline, ...DECK_TEMPLATES.map((t) => t.opening)];
  check('brand', 'Header name', p.header.brand, blank.header.brand);
  if (ends && !p.intro.hidden) check({ kind: 'intro' }, 'Opening', p.intro.headline, ...openings);
  // the charts share a line, however many there are
  const charts = shownCards(p).flatMap((c, i) => ((!cards || cards.includes(i)) && hasExampleData(c) ? [{ id: c.id, number: i + 1 }] : []));
  if (charts.length) {
    const at = charts.map((c) => c.number).join(', ');
    found.push({ where: { kind: 'card', id: charts[0].id }, text: charts.length === 1 ? `Card ${at}: chart with example data` : `Charts with example data: cards ${at}` });
  }
  const sampled = shownCards(p).flatMap((c, i) => ((!cards || cards.includes(i)) && hasSampleText(c) ? [{ id: c.id, number: i + 1 }] : []));
  if (sampled.length) {
    const at = sampled.map((c) => c.number).join(', ');
    found.push({ where: { kind: 'card', id: sampled[0].id }, text: sampled.length === 1 ? `Card ${at}: template example text` : `Template example text: cards ${at}` });
  }
  // a before and after still on its stand-in screens
  const screens = shownCards(p).flatMap((c, i) => ((!cards || cards.includes(i)) && c.blocks?.includes('compare') && !(c.data.compareBefore && c.data.compareAfter) ? [{ id: c.id, number: i + 1 }] : []));
  for (const c of screens) found.push({ where: { kind: 'card', id: c.id }, text: `Card ${c.number}: before and after with sample pictures` });
  if (ends && !p.outro.hidden) {
    check({ kind: 'outro' }, 'Closing', p.outro.headline, ...openings);
    check({ kind: 'outro' }, 'Closing line', p.outro.lead, blank.outro.lead, ...DECK_TEMPLATES.map((t) => t.closing));
    check({ kind: 'outro' }, 'Closing link', p.outro.url, blank.outro.url);
  }
  return found;
}
