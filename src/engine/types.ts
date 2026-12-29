import type { Framing } from '../cards/framing';
import type { BlockKind } from '../cards/blocks/types';
import type { CardBack } from './backs';
import type { Fonts } from './fonts';

/** 4:5 is for a post (an Instagram carousel). */
export type Format = '9:16' | '16:9' | '4:5';

export const FORMAT_SIZE: Record<Format, { width: number; height: number }> = {
  '9:16': { width: 1080, height: 1920 },
  '16:9': { width: 1920, height: 1080 },
  '4:5': { width: 1080, height: 1350 },
};

/** The classes of a list of pictures in the video's shape, for the styles that size them. */
export const shapeClass = (format: Format | undefined): 'tall' | 'wide' | 'tall post' => (format === '16:9' ? 'wide' : format === '4:5' ? 'tall post' : 'tall');

/** How a card arrives; one choice for the whole deck. */
export type TransitionKind = 'swipe' | 'flip' | 'deal' | 'rise';

export const TRANSITIONS: readonly TransitionKind[] = ['swipe', 'flip', 'deal', 'rise'];

export interface FaceTheme {
  top: string;
  bottom: string;
  ink: string;
  muted: string;
  /** Derived from the five theme colors: card types keep their own colors readable against it. */
  aa?: boolean;
  /** The holographic badge's color in this theme, and the dark that goes with it. `solid`: little shine. */
  holo?: { color: string; ink: string; solid?: boolean };
}

/** Text drawn on the page itself (header, captions, opening and closing). */
export interface ShellColors {
  /** Brand name in the header. */
  strong: string;
  /** Caption line, headlines, CTA url. */
  text: string;
  /** Header suffix, kickers, CTA lead. */
  muted: string;
}

export interface Caption {
  kicker: string;
  line: string;
}

/** One card in a deck: a card-type id plus that type's data (see `src/cards`). */
export interface CardSpec {
  /** Card type id in the registry, e.g. "device-mock". */
  type: string;
  /** Type-specific data; missing keys fall back to the type's defaults. */
  data: Record<string, unknown>;
  theme: FaceTheme;
  /** The card's blocks when they are not its template's (see `src/cards`). */
  blocks?: BlockKind[];
  /** Overrides the type's default caption. */
  caption?: Caption;
  /** How this card arrives. The first card always flips in from the intro stack. */
  transition: TransitionKind;
  /**
   * Minimum seconds the card rests after it lands. The deck stretches it so the card's own content
   * reveal always finishes (see `CardType.duration`).
   */
  hold?: number;
  /** The number printed on the card, when the deck is only a piece of the video (a GIF of a few cards). */
  number?: { index: number; total: number };
}

/**
 * How the opening looks: the fanned stack under its words, big words with the stack in a corner, a
 * picture or video of its own filling the frame behind them, a before and after, or four of the cards.
 */
export const OPENING_TEMPLATES = [
  { id: 'stack', label: 'Stack' },
  { id: 'big', label: 'Big title' },
  { id: 'picture', label: 'Full picture' },
  { id: 'compare', label: 'Before / after' },
  { id: 'mosaic', label: 'Mosaic' },
] as const;
export type OpeningTemplate = (typeof OPENING_TEMPLATES)[number]['id'];

/** The opening with its text. `hidden` starts the video on the first card. */
export interface Opening {
  kicker: string;
  headline: string;
  /** The fanned stack when absent. */
  template?: OpeningTemplate;
  /** The picture or video behind a "Full picture" opening; kept under the other templates. */
  image?: string;
  /** The two pictures of a "Before / after" opening, and how each is framed. */
  before?: string;
  after?: string;
  beforeFrame?: Framing;
  afterFrame?: Framing;
  hidden?: boolean;
  /** Extra seconds the stack and its words stay before the first card. */
  hold?: number;
  /** A card's colors for the page and its words while the opening shows; the theme's when absent. */
  color?: FaceTheme;
}

/**
 * How the closing looks: the grid of all cards, a card with how to get in touch, or the two or three
 * things to remember.
 */
export const CLOSING_TEMPLATES = [
  { id: 'grid', label: 'Grid' },
  { id: 'contact', label: 'Contact' },
  { id: 'recap', label: 'Recap' },
] as const;
export type ClosingTemplate = (typeof CLOSING_TEMPLATES)[number]['id'];

/** One thing to remember on a "Recap", in the colors of the card it comes from. */
export interface RecapPoint {
  kicker: string;
  text: string;
  theme: FaceTheme;
}

/** The closing with its text. `hidden` ends the video on the last card. */
export interface Closing {
  /** The grid when absent. */
  template?: ClosingTemplate;
  /** Whose contact a "Contact" card shows. */
  name?: string;
  /** False: no QR code on a "Contact" card, which has one for its link otherwise. */
  qr?: boolean;
  /** The points of a "Recap". */
  points?: RecapPoint[];
  headline: string;
  lead: string;
  url: string;
  hold: number;
  hidden?: boolean;
  /** A card's colors for the page and its words while the closing shows; the theme's when absent. */
  color?: FaceTheme;
}

/** A picture behind the video in place of its background color. */
export interface Wallpaper {
  image: string;
  /** How the picture sits in the video (see `cards/framing`). */
  frame?: Framing;
  /** How blurred it gets once the cards come in: 0 not at all, up to 1. */
  blur: number;
}

export interface DeckSpec {
  /** Decides the shape of the cards; 9:16 when absent. */
  format?: Format;
  /** Page background (#rrggbb); the shell text color follows its brightness. */
  background?: string;
  /** Covers `background`; the page's words then take their color from the picture. */
  wallpaper?: Wallpaper;
  /** Page text colors; when absent they follow the background's brightness. */
  shell?: ShellColors;
  /** Title and body fonts and text size; the default set when absent. */
  fonts?: Fonts;
  /** The back shared by every card. */
  back: CardBack;
  header: { brand: string; suffix: string; footer: string };
  intro: Opening;
  cards: CardSpec[];
  outro: Closing;
  /** The video ends by going back to how it began, so that it can play round and round. */
  loop?: boolean;
}

/** What the timeline needs per card, after the card type has been resolved. */
export interface TimelineCard {
  transition: TransitionKind;
  hold?: number;
  /** Seconds of content reveal after the card lands. */
  duration: number;
  caption: Caption;
  /** Seconds of the card's video, which takes the whole screen once the card has landed. */
  video?: number;
  /** Seconds the card's dive and the hold after it take, from when it lands: it rests at least this long. */
  dive?: number;
  /** It rests in the middle of a wide frame: too narrow to be set to one side. */
  middle?: boolean;
}

export interface TimelineSpec {
  header: DeckSpec['header'];
  intro: DeckSpec['intro'];
  cards: TimelineCard[];
  outro: DeckSpec['outro'];
  loop?: boolean;
}

/** A rectangle, in the units of whatever it was measured in. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where one of the deck's header or footer words is in a picture, as fractions of its width and height. */
export interface ChromeSpot extends Box {
  key: 'brand' | 'suffix' | 'footer';
}
