import type { Note } from '../engine/notes';
import type { Typeface } from '../engine/fonts';
import type { Caption, FaceTheme } from '../engine/types';

/** Which of a card's texts lose their end. */
export interface Cuts {
  title?: boolean;
  body?: boolean;
  /** A list item, a pill or a label that lost its end. */
  list?: boolean;
  /** The size the headline, or a big number, is set in. */
  size?: number;
  /** How much a list or a row of pills was shrunk to fit: 1 is its usual size. */
  packed?: number;
  /** Lines a list took beyond one per item. */
  wrapped?: number;
}

/** Everything a card face needs to draw itself at local time `t`. */
export interface FaceContext {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  theme: FaceTheme;
  /** The project's fonts and text size. */
  type: Typeface;
  brand: string;
  /** A picture of the card by itself ("Card only"), with no video header around: it says the name. */
  named?: boolean;
  /** The card as a cell of a grid: no number, footer or name around what it holds. */
  bare?: boolean;
  /** What the foot of each card says; empty leaves it bare. */
  footer: string;
  /** Set while measuring: the headline and the text report here that they had to be cut. */
  report?: Cuts;
  /** Where the viewer holds a before and after's divider, 0 to 1; absent: it moves by itself. */
  split?: number;
  /** Where on the card the picture sits reports here: for the image editor and for dragging. */
  onPicture?: (box: { x: number; y: number; w: number; h: number }) => void;
  /** A picture that can be looked at up close, and the file it comes from: for presenting. */
  onZoom?: (box: { x: number; y: number; w: number; h: number }, src: unknown) => void;
  /** 0-based position in the deck and deck size (for default "n/N" labels). */
  index: number;
  total: number;
  /** Seconds since the content started, not stopping at `duration`: animated pictures loop on it. */
  clock?: number;
  /** What the card's blocks loaded, by block: for a small block that draws pictures. */
  assets?: Partial<Record<string, unknown>>;
  /** Set on the editor's screen, which lays the card's `screenFx` over it: the card leaves it out. */
  screen?: boolean;
  /** How the pointer leans the card on the editor's screen, for a type whose layers part with it. */
  lean?: { rx: number; ry: number; lift: number };
  /** True for the small pictures a choice is made from: what would not read at that size is drawn bolder. */
  icon?: boolean;
  /** For a card shown by itself: seconds into its dive, which then happens inside the card. */
  dive?: number;
}

/** A card whose art takes the screen for a while after it lands. */
export interface CardDive {
  /** How long it lasts, from the moment the card lands. */
  seconds: number;
  /** How long the card is then held at rest before the video moves on. */
  linger: number;
  /** How far the card has grown toward the whole screen `t` seconds in, 0 to 1. */
  push(t: number): number;
  /** Draws the card as it is `t` seconds in, filling `box` with corners of `radius`, on `fc.ctx`. */
  paint(fc: FaceContext, box: { x: number; y: number; w: number; h: number }, radius: number, prepared: unknown, t: number): void;
}

/** A card's own way of leaning: how far at its edge, how much it rolls and grows, and its spring. */
export interface LeanFeel {
  angle: number;
  roll: number;
  grow: number;
  /** Whether the face itself changes as it leans, and so is drawn anew. */
  face?: boolean;
  stiff: number;
  /** Damping while the pointer holds it, and once let go. */
  held: number;
  free: number;
}

/**
 * The pointer as the screen's effects take it: at (x, y) on the card, 0 to 1, as far as `lift` says.
 * `drift` is how long the effects have moved on beyond the card's clock.
 */
export interface LiveState {
  drift: number;
  x: number;
  y: number;
  lift: number;
}

/**
 * An effect the screen lays over a card's front with a shader, so the card is not drawn anew for each
 * frame of it. It may move without repeating; a video or a picture takes the card's own drawing.
 */
export interface ScreenFx {
  /** Tells one effect from another. */
  id: string;
  /**
   * GLSL with its uniforms and `vec3 screenFx(vec3 color, vec2 p)`: the color at p, a point of the
   * card at 1200 x 1680 from its top left, in sRGB both ways.
   */
  glsl: string;
  textures: Record<string, () => HTMLCanvasElement>;
  uniforms(clock: number, live: LiveState): Record<string, number | number[]>;
  /** Small pictures the effect reads as a layer of their own, added up on black over the card. */
  sprites?: ScreenSprites;
}

export interface ScreenSprites {
  /** The sampler the effect reads the layer from. */
  uniform: string;
  /** The pictures, in a grid of `columns` x `rows`. */
  atlas: () => HTMLCanvasElement;
  columns: number;
  rows: number;
  /** The most there are at once. */
  count: number;
  /**
   * For one card: each call fills `out` with `x, y, side, column, row, alpha` for each picture in
   * sight (card pixels, of its middle), and returns how many there are.
   */
  make(): (clock: number, live: LiveState, out: Float32Array) => number;
}

/**
 * Form-field description; the editor generates its UI from this.
 * `list` items are described by one field (a primitive, or a `group` for object items), so the data is
 * `string[]`, `number[]` or `{...}[]` accordingly. `group` is a single nested object.
 */
export type Field = FieldLayout &
  (
    /** `limit`: the most characters a text takes. */
    | { key: string; label: string; kind: 'text' | 'multiline'; placeholder?: string; limit?: number }
    /** A checkbox; `on`: a new one starts ticked. */
    | { key: string; label: string; kind: 'check'; on?: boolean }
    /** `theme`: one of the theme's five colors, or a hex ('' picks by itself). */
    | { key: string; label: string; kind: 'color'; theme?: boolean }
    /**
     * `video`: a video file may go here too. `site`: it is recorded from a web page, not picked.
     * `withIcon`: a picture that stands for the icon beside it, picked in the same place.
     */
    | { key: string; label: string; kind: 'image'; video?: boolean; site?: boolean; compare?: boolean; pair?: boolean; withIcon?: boolean }
    /** `emptyValue`: the stored number that an empty box stands for. */
    /** `trim`: the strip that sets which part of a video plays. */
    /** `slider`: dragged between `min` and `max`, with the number and `unit` beside it. */
    | { key: string; label: string; kind: 'number'; min?: number; max?: number; step?: number; emptyValue?: number; trim?: boolean; slider?: boolean; unit?: string }
    /**
     * `segmented`: side-by-side buttons instead of a dropdown, labelled with `optionLabels`.
     * `pictures`: a button that opens one small picture per option (the chart's views).
     * `icons`: a button that opens the ready icons, and takes a picture for the `withIcon` field.
     */
    | { key: string; label: string; kind: 'select'; options: string[]; optionLabels?: string[]; segmented?: boolean; pictures?: boolean; swatches?: 'card' | 'border'; icons?: boolean }
    /** `columns`: CSS grid columns that lay the sub-fields out in one row. */
    | { key: string; label: string; kind: 'group'; fields: Field[]; columns?: string }
    /**
     * `columns`: grid columns for the sub-fields of each row (object items). `min`: rows that cannot be
     * removed. `plain`: no list heading, and rows are removed with a trash button. `hideFull`: the add
     * button leaves once the list is full.
     */
    | { key: string; label: string; kind: 'list'; item: Field; itemLabel?: string; min?: number; max?: number; columns?: string; plain?: boolean; hideFull?: boolean }
  );

/** How the editor arranges a field; nothing here changes what the card draws. */
export interface FieldLayout {
  /** Heading shown above this field. */
  section?: string;
  /** Short help shown under the field. */
  hint?: string | ((data: Record<string, unknown>) => string);
  /** Neighbouring fields with the same `block` share one titled block. */
  block?: string;
  showIf?: (data: Record<string, unknown>) => boolean;
}

/** A paper sticker laid over the face that peels away (rect is in face pixels, top-left origin). */
export interface StickerSpec<D> {
  rect(data: D, fc?: FaceContext): { x: number; y: number; w: number; h: number };
  radius: number;
  /** Draw the sticker art into a canvas of the rect's size. */
  draw(ctx: CanvasRenderingContext2D, w: number, h: number, data: D, theme: FaceTheme, type: Typeface): void;
  /** Local time the peel starts, and how long it takes. */
  start: number;
  duration: number;
}

/**
 * A card type: a code module that draws a card face as a pure function of its local time
 * (0 = content starts revealing, `duration` = fully revealed).
 */
/** A rectangle of a face with its corner radius. */
export interface Body {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

export interface CardType<D> {
  id: string;
  label: string;
  fields: Field[];
  defaults: D;
  /**
   * A shape of its own, in face pixels, whatever the video's format: the face is drawn at this size and
   * the card stands as tall as the others.
   */
  shape?: { w: number; h: number; radius: number };
  /** That shape's corner radius where it depends on what the card holds. */
  corner?(data: D): number;
  /**
   * The solid part of a card whose face is see-through around it, in face pixels: the card's
   * thickness and its back cover this part alone.
   */
  body?(data: D): Body | undefined;
  /**
   * How the card itself moves at local time `t` (negative before its content starts): `turn` 1 is face
   * down, `rx`/`ry` lean it, `dy` lifts it, `s` scales it.
   */
  motion?(data: D, t: number): { turn: number; rx: number; ry: number; dy: number; s: number };
  /** Seconds the content reveal takes. */
  duration(data: D): number;
  /**
   * A card whose face keeps moving while it is in view, in a loop `seconds` long that rests outside
   * `from` to `to`; a picture of the card shows the moment `still`. The drawing reads the clock.
   */
  loop?(data: D): { seconds: number; from: number; to: number; still: number } | null;
  /** On the editor's screen the card leans with the pointer in this way, and its face is told how. */
  leans?(data: D): LeanFeel | null;
  /** Words outside the card about points of it, drawn over the picture once the card has landed. */
  notes?(data: D): Note[];
  /** The card bursts as it arrives, in this color: a glow behind it and shards around it. */
  burst?(data: D): string | null;
  /** A dive into the card's art after it lands; null: none. */
  dive?(data: D): CardDive | null;
  /** On the editor's screen the card leans with the pointer, and this effect lies over it. */
  screenFx?(data: D): ScreenFx | null;
  /** What makes this card's video frames slow to draw, by the name the app shows; null when nothing does. */
  slowsExport?(data: D): string | null;
  /** Load images etc. before the first frame is rendered. */
  prepare?(data: D, theme: FaceTheme): Promise<unknown>;
  draw(fc: FaceContext, data: D, prepared: unknown, t: number): void;
  caption(data: D): Caption;
  sticker?: StickerSpec<D>;
  /** What lies over a video's picture, for the moments it grows from the card and back. */
  veil?: {
    shade(ctx: CanvasRenderingContext2D, box: { x: number; y: number; w: number; h: number }, data?: D): void;
    words(fc: FaceContext, data: D): void;
  };
}

/** A card type's own shape, with the corners this card has. */
export const shapeOf = <D>(type: CardType<D>, data: D): (NonNullable<CardType<D>['shape']> & { body?: Body }) | undefined =>
  type.shape && { ...type.shape, radius: type.corner?.(data) ?? type.shape.radius, body: type.body?.(data) };
