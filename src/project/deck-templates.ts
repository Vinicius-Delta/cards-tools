/**
 * "New from template": five outlines to fill in, each an opening, four cards and a closing, in its own
 * theme. Every text is a stand-in; the export screen says when one is still there.
 */
import type { BlockKind } from '../cards/blocks';
import { applyColors, blankProject, newCard, type Project } from './schema';
import { THEME_PRESETS } from './theme';

export interface SampleCard {
  type: string;
  blocks?: BlockKind[];
  data: Record<string, unknown>;
}

export interface DeckTemplate {
  name: string;
  about: string;
  /** A name among THEME_PRESETS. */
  theme: string;
  footer: string;
  kicker: string;
  opening: string;
  closing: string;
  cards: SampleCard[];
}

const statement = (title: string, body: string): SampleCard => ({ type: 'statement', data: { title, body } });
const list = (title: string, listStyle: 'plain' | 'numbered', checks: string[]): SampleCard => ({ type: 'checklist', data: { title, listStyle, checks } });
const chart = (title: string, data: Record<string, unknown>): SampleCard => ({ type: 'chart', data: { title, ...data } });

export const DECK_TEMPLATES: DeckTemplate[] = [
  {
    name: 'Case study',
    about: 'Problem, process, result and what you learned',
    theme: 'Editorial',
    footer: 'case study',
    kicker: 'Case study',
    opening: 'My project, in four cards.',
    closing: 'See the whole project',
    cards: [
      { type: 'statement', blocks: ['stat'], data: { stat: { value: 37, suffix: '%', label: 'gave up before paying' } } },
      list('The process', 'numbered', ['Research', 'Sketches', 'Prototype', 'Test']),
      chart('The result', { chartView: 'towers', towerBefore: 12, towerAfter: 48, towerUnit: 'signups a week' }),
      statement('What I learned', 'The one thing you would do differently.'),
    ],
  },
  {
    name: 'Retrospective',
    about: 'The period, what worked, what did not and what comes next',
    theme: 'Terracotta',
    footer: 'retrospective',
    kicker: 'Retrospective',
    opening: 'The year, in four cards.',
    closing: 'On to the next one',
    cards: [
      { type: 'cover', data: { name: String(new Date().getFullYear()), title: 'The year in review', tagline: '', items: ['12 releases', '30 interviews', '9 of 12 goals'] } },
      list('What worked', 'plain', ['Weekly demos', 'Smaller releases', 'Talking to users']),
      list('What did not', 'plain', ['Late handoffs', 'Too many priorities']),
      list('Next', 'numbered', ['Ship monthly', 'Test with five users', 'Write it down']),
    ],
  },
  {
    name: 'Redesign: before and after',
    about: 'Before, after, what changed and the effect',
    theme: 'Swiss',
    footer: 'redesign',
    kicker: 'Redesign',
    opening: 'One redesign, before and after.',
    closing: 'See the new version',
    cards: [
      { type: 'full-image', data: { title: 'Before', body: '7 steps to finish a purchase' } },
      { type: 'full-image', data: { title: 'After', body: '3 steps to finish a purchase' } },
      list('What changed', 'numbered', ['One page checkout', 'Clearer prices', 'Guest access']),
      chart('Less waiting', { chartView: 'race', race: { before: 48, now: 20, unit: 's', label: 'to finish a purchase' } }),
    ],
  },
  {
    name: 'Launch',
    about: 'Introduce a product or a feature',
    theme: 'Midnight',
    footer: 'launch',
    kicker: 'Launch',
    opening: 'Something new is here.',
    closing: 'Try it today',
    cards: [
      statement('Why we built it', 'The pain this removes, in one sentence.'),
      { type: 'device-mock', data: { title: 'Meet the product', stat: { value: 30, suffix: 's', label: 'to get started' } } },
      list('What is inside', 'plain', ['Offline mode', 'Instant sync', 'Keyboard shortcuts']),
      { type: 'cover', data: { name: 'PRODUCT', title: 'Out now', tagline: 'Available for everyone.', items: ['Web', 'Desktop'] } },
    ],
  },
  {
    name: 'Roadmap or status',
    about: 'Where the project stands and what comes next',
    theme: 'Blueprint',
    footer: 'roadmap',
    kicker: 'Status',
    opening: 'Where the project stands.',
    closing: 'Follow the progress',
    cards: [
      statement('On track', 'What is done, and what is at risk.'),
      {
        type: 'board',
        data: { title: 'Timeline', rows: [{ left: 'Research', right: 'Done' }, { left: 'Design', right: 'Done' }, { left: 'Beta', right: 'Jan' }, { left: 'Launch', right: 'Mar' }] },
      },
      chart('How far along', { chartView: 'dots', dotsValue: 62, dotsTotal: 100, dotsLabel: 'of the plan is done' }),
      list('Up next', 'numbered', ['Finish onboarding', 'Invite testers', 'Fix the top bugs']),
    ],
  },
];

export function fromTemplate(t: DeckTemplate): Project {
  const p = blankProject();
  const theme = THEME_PRESETS.find((x) => x.name === t.theme)!;
  p.cards = [];
  applyColors(p, theme.colors, theme.back);
  p.fonts = { ...p.fonts, ...theme.fonts };
  p.header.footer = t.footer;
  p.intro = { ...p.intro, kicker: t.kicker, headline: t.opening };
  p.outro = { ...p.outro, headline: t.opening, lead: t.closing };
  for (const sample of t.cards) {
    const card = newCard(p, sample.type);
    if (sample.blocks) card.blocks = sample.blocks.slice();
    card.data = { ...card.data, kicker: '', line: '', ...structuredClone(sample.data) };
    p.cards.push(card);
  }
  return p;
}
