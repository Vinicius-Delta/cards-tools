import { getCardType } from '../cards';
import { DEFAULT_FONTS } from '../engine/fonts';
import { EDITORIAL_THEME, toDeckSpec, type Project, type ProjectCard } from '../project/schema';

const card = (
  id: string,
  type: string,
  data: ProjectCard['data'],
  palette: string,
  back: ProjectCard['back'],
  caption: ProjectCard['caption'],
  transition: ProjectCard['transition'],
): ProjectCard => ({ id, type, data: { ...(getCardType(type).defaults as object), ...data }, palette, back, caption, transition });

/**
 * M2 demo deck: one card of every family (statement, chips, phone + browser device mocks, peel
 * badge, split-flap board) with the cover as the closing hero card.
 */
export const DEMO_PROJECT: Project = {
  version: 1,
  name: 'Orbit (demo)',
  format: '9:16',
  theme: EDITORIAL_THEME,
  fonts: DEFAULT_FONTS,
  header: { brand: 'cards.demo', suffix: '2026' },
  intro: { kicker: 'Case study', headline: 'Orbit, a year of shipping, in 7 cards.' },
  cards: [
    card(
      'd1', 'statement',
      { title: '2 of 5', body: 'of the screens in Orbit were designed straight in code.' },
      'color 1',
      { label: 'The problem', pattern: 'grid' },
      { kicker: 'The problem', line: 'Handoff cost more than the design.' },
      'flip',
    ),
    card(
      'd2', 'chips',
      {
        title: 'Four tools replaced eleven',
        chips: [
          { label: 'React', count: 42 },
          { label: 'TypeScript', count: 38 },
          { label: 'Three.js', count: 12 },
          { label: 'Electron', count: 6 },
          { label: 'ffmpeg', count: 3 },
          { label: 'Vite', count: 9 },
        ],
        slotsLabel: 'Retired',
        slots: ['Figma', 'Notion', 'Zeplin', 'Jira'],
      },
      'color 2',
      { label: 'The stack', pattern: 'circles' },
      { kicker: 'The stack', line: 'Four tools replaced eleven.' },
      'swipe',
    ),
    card(
      'd3', 'device-mock',
      {
        title: 'First launch to first value',
        device: 'phone',
        stat: { value: 58, suffix: 's', label: 'to first value' },
      },
      'color 3',
      { label: 'The idea', pattern: 'grid' },
      { kicker: 'The idea', line: 'Work anywhere, sync later.' },
      'swipe',
    ),
    card(
      'd4', 'badge',
      {
        title: 'One in sixteen teams ships this fast',
        label: 'RARE',
        ring: 'ONE IN SIXTEEN',
        sub: 'Top 6% of the testers',
      },
      'color 4',
      { label: 'The proof', pattern: 'circles' },
      { kicker: 'The proof', line: 'Retention beat the target.' },
      'flip',
    ),
    card(
      'd5', 'board',
      {
        title: 'Six weeks, start to beta',
        rows: [
          { left: 'WEEK 1', right: 'SKETCH' },
          { left: 'WEEK 2', right: 'PROTOTYPE' },
          { left: 'WEEK 4', right: 'PRIVATE BETA' },
          { left: 'WEEK 6', right: 'PUBLIC BETA' },
        ],
      },
      'color 5',
      { label: 'The timeline', pattern: 'grid' },
      { kicker: 'The timeline', line: 'Six weeks, start to beta.' },
      'swipe',
    ),
    card(
      'd6', 'device-mock',
      {
        title: 'Built to be used and shown',
        device: 'browser',
        url: 'orbit.example.com/app',
        stat: { value: 3, suffix: 'x', label: 'faster than the old flow' },
      },
      'color 1',
      { label: 'The edge', pattern: 'circles' },
      { kicker: 'The edge', line: 'Small team, loud results.' },
      'flip',
    ),
    card(
      'd7', 'cover',
      {
        name: 'ORBIT',
        title: 'The Experimenter, rising.',
        tagline: 'Built to be used and shown.',
        items: ['Product design', 'Prototyping', 'Front-end'],
        accent: '#d8668a',
      },
      'color 4',
      { label: 'The result', pattern: 'grid' },
      { kicker: 'The result', line: 'You can try it today.' },
      'swipe',
    ),
  ],
  outro: {
    headline: 'Orbit, in seven cards.',
    lead: 'See the whole project, and try it yourself',
    url: 'orbit.example.com',
    hold: 2.6,
  },
};

/** Engine-ready deck for the scripts (clip check, stills, export). */
export const DEMO_DECK = toDeckSpec(DEMO_PROJECT);
