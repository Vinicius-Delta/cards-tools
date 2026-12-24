/** What a new project or a new chart comes with and would go out as it is. */
import { BLOCKS } from '../cards/blocks';
import { templateBlocks } from '../cards';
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

function hasExampleData(card: ProjectCard): boolean {
  if (!(card.blocks ?? templateBlocks(card.type))?.includes('chart')) return false;
  const usual = BLOCKS.chart.defaults;
  const data = { ...usual, ...card.data };
  const keys = CHART_DATA[String(data.chartView)] ?? CHART_DATA.dots;
  return keys.every((k) => written(numbers(data[k])) === written(numbers(usual[k])));
}

/**
 * `ends`: what is exported shows the opening and the closing. `cards`: positions, among the cards
 * shown in the video, of those it takes; all of them when absent.
 */
export function examplesLeft(p: Project, ends: boolean, cards?: number[]): Example[] {
  const blank = blankProject();
  const found: Example[] = [];
  const check = (where: Example['where'], label: string, value: string, example: string): void => {
    if (value.trim() === example) found.push({ where, text: `${label}: “${example}”` });
  };
  check('brand', 'Header name', p.header.brand, blank.header.brand);
  if (ends && !p.intro.hidden) check({ kind: 'intro' }, 'Opening', p.intro.headline, blank.intro.headline);
  // the charts share a line, however many there are
  const charts = shownCards(p).flatMap((c, i) => ((!cards || cards.includes(i)) && hasExampleData(c) ? [{ id: c.id, number: i + 1 }] : []));
  if (charts.length) {
    const at = charts.map((c) => c.number).join(', ');
    found.push({ where: { kind: 'card', id: charts[0].id }, text: charts.length === 1 ? `Card ${at}: chart with example data` : `Charts with example data: cards ${at}` });
  }
  if (ends && !p.outro.hidden) {
    check({ kind: 'outro' }, 'Closing', p.outro.headline, blank.outro.headline);
    check({ kind: 'outro' }, 'Closing line', p.outro.lead, blank.outro.lead);
    check({ kind: 'outro' }, 'Closing link', p.outro.url, blank.outro.url);
  }
  return found;
}
