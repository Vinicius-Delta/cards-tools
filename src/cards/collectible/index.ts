/**
 * The collectible card: one card that replaces the whole layout, in five kinds (creature, spell,
 * duel, impact, immersive), each laid out as the cards of its genre are. Upright, 5:7, in every format. The frames,
 * marks and words are original.
 */
import { clamp01, easeOutCubic } from '../../engine/ease';
import { drawPlaceholder } from '../blocks/image';
import { drawFramed, framedRect, framingOf } from '../framing';
import { fitText, win } from '../kit';
import { Animation, frameOf, loadPicture, type Picture } from '../picture';
import type { CardDive, CardType, Field, FaceContext } from '../types';
import { alpha, baseColor, BORDER_IDS, borderColor, COLOR_IDS, isDark, layoutOf, LAYOUTS, mix, modelOf, MODELS, TEMPLATES, TYPES, type Layout, type Model } from './colors';
import { artFrame, cast, contour, field, holo, kept, prism, recess } from './finish';
import { creatureFont, duelFont, footFont, spellFont, textFont } from './fonts';
import { FOIL_V, FOIL_V_SCREEN, foilMark, foilSweep } from './foil-v';
import { cardFan, element, elementOf, energy, levelStar, seal, setMark, type IconKind, type SealKind } from './icons';
import { NOTE_LIMIT } from '../../engine/notes';
import { ENERGIES, ENERGY_IDS } from './energy';
import { COSTS, DIVE_LINGER, DIVE_SECONDS, diveCamera, drawImmersive, paintImmersive, type ImmersiveArt, type ImmersiveData } from './immersive';
import { BACKDROP_BLUR, drawImpact, impactNotes, IMPACT_BODY, IMPACT_LEAN, IMPACT_LOOP, IMPACT_SECONDS, impactMotion, NAME_FONTS, RARITIES, rarityOf } from './impact';
import { bevel, down, edge, fill, glare, inlay, INK, isLight, keylines, rounded, shape, stock, write } from './paint';

/** The face in pixels, and the corner radius: a printed card's 5:7. */
export const COLLECTIBLE_SIZE = { w: 1200, h: 1680, radius: 64 };
const { w: W, h: H } = COLLECTIBLE_SIZE;

export interface Attack {
  name: string;
  damage: string;
  cost: number;
  text: string;
}

export interface CollectibleData extends ImmersiveData {
  kicker: string;
  line: string;
  model: string;
  /** A spell's layout: regular, extended, borderless or borderless-foil. */
  layout: string;
  image: string;
  imageFrame?: unknown;
  name: string;
  color: string;
  border: string;
  artist: string;
  // creature
  stage: string;
  hp: number;
  type: string;
  species: string;
  attack1: Attack;
  attack2: Attack;
  flavor: string;
  finish: string;
  cutout: string;
  // spell
  cost: number;
  typeLine: string;
  rules: string;
  quote: string;
  // duel
  level: number;
  attribute: string;
  tags: string;
  text: string;
  atk: number;
  def: number;
  code: string;
  // impact
  power: number;
  costNote: string;
  powerNote: string;
  /** How out of focus an impact card's art is behind the figure, 0 to 100. */
  backdropBlur: number;
  /** An impact card's word above its effect text; off leaves the text alone. */
  showLabel: boolean;
  rarity: string;
  nameFont: string;
  nameLook: string;
  nameColor1: string;
  nameColor2: string;
  nameOutline: string;
}

// ---- motion ---------------------------------------------------------------------------------------
/** When the creature card starts to sway, and for how long: it ends flat. */
const SWAY_AT = 2.1;
const SWAY = 2.5;
const FLIP_AT = 0.5;
const FLIP = 0.6;
const SPELL_BOB = 1.7;
// an immersive card's face is complete when it lands: what follows is its dive
const DURATION: Record<Model, number> = { creature: SWAY_AT + SWAY, spell: 2 * SPELL_BOB, duel: 2.4, impact: IMPACT_SECONDS, immersive: 1.2 };

/** How far into its one sway the creature card is, as an angle; 0 before and after. */
const sway = (t: number): number => (t <= SWAY_AT || t >= SWAY_AT + SWAY ? 0 : (2 * Math.PI * (t - SWAY_AT)) / SWAY);

/** How long the Borderless Foil spell's entrance takes: the turn, then its one float. */
const VIRADA_SECONDS = 4.2;
const smoother = (k: number): number => k * k * k * (k * (k * 6 - 15) + 10);

/**
 * The Borderless Foil spell comes face down and turns over as it lands, rocks a little, then rises
 * once and settles back, and holds still.
 */
function virada(t: number): { turn: number; rx: number; ry: number; dy: number; s: number } {
  const u = clamp01((t - 0.3) / 0.73);
  const after = t - 1.03;
  const rock = after > 0 && after < 0.55 ? Math.exp(-6 * after) * Math.sin(13 * after) * clamp01((0.55 - after) / 0.2) : 0;
  const up = t - 1.58;
  const float = up < 1 ? smoother(clamp01(up)) : 1 - smoother(clamp01((up - 1) / 1.6));
  return { turn: 1 - (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2), rx: -0.14 * rock, ry: 0, dy: 0.06 * float, s: 1 + 0.1 * Math.sin(Math.PI * clamp01((t - 0.08) / 0.95)) };
}

export function motionOf(model: Model, t: number, foil = false): { turn: number; rx: number; ry: number; dy: number; s: number } {
  const still = { turn: 0, rx: 0, ry: 0, dy: 0, s: 1 };
  if (model === 'spell' && foil) return virada(t);
  if (model === 'creature') {
    const a = sway(t);
    return { ...still, ry: Math.sin(a) * 0.24, rx: -Math.sin(2 * a) * 0.07 };
  }
  if (model === 'spell') return t <= 0 || t >= DURATION.spell ? still : { ...still, dy: Math.sin((2 * Math.PI * t) / SPELL_BOB) * 0.06 };
  if (model === 'impact') return impactMotion(t);
  // the duel card arrives face down and turns over
  const k = easeOutCubic(clamp01((t - FLIP_AT) / FLIP));
  return { ...still, turn: 1 - k, s: 1 + 0.05 * Math.sin(Math.PI * k) };
}

// ---- parts ----------------------------------------------------------------------------------------
interface Ground {
  g: CanvasRenderingContext2D;
  fc: FaceContext;
  d: CollectibleData;
  prep: Picture | null;
  /** The subject alone, to step over the frame; creature only. */
  cut: Picture | null;
  t: number;
  /** The card's color and its border's. */
  base: string;
  border: string;
}
type FontOf = (size: number) => string;

/** The picture in its window, framed as set; a plain landscape where there is none. */
function art({ g, fc, d, prep, base }: Ground, box: { x: number; y: number; w: number; h: number }): void {
  fc.onPicture?.(box);
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  if (prep) drawFramed(g, frameOf(prep, fc.clock), box, framingOf(d.imageFrame));
  else drawPlaceholder(g, box.x, box.y, box.w, box.h, isDark(base) ? '#ffffff' : '#1b1712', mix(base, isDark(base) ? '#000000' : '#ffffff', 0.45));
  g.restore();
}

/** The name, made smaller until it fits `room`. */
function title(g: CanvasRenderingContext2D, value: string, x: number, y: number, px: number, room: number, font: FontOf, color: string = INK, align: CanvasTextAlign = 'left'): void {
  const fit = fitText(g, value, { maxW: room, maxLines: 1, size: px, minSize: 36, step: 2, font });
  write(g, fit.lines[0] ?? '', x, y, font(fit.size), color, align);
}

/** Lines of text from `y` down, smaller when they need more than `maxLines`; returns where they end. */
function lines(
  g: CanvasRenderingContext2D,
  value: string,
  o: { x: number; y: number; maxW: number; maxLines: number; size: number; minSize: number; font: FontOf; color?: string; align?: CanvasTextAlign; leading?: number },
): number {
  if (!value) return o.y;
  const fit = fitText(g, value, { maxW: o.maxW, maxLines: o.maxLines, size: o.size, minSize: o.minSize, step: 2, font: o.font });
  const step = Math.round(fit.size * (o.leading ?? 1.23));
  fit.lines.forEach((line, i) => write(g, line, o.x, o.y + i * step, o.font(fit.size), o.color, o.align));
  return o.y + fit.lines.length * step;
}

const cabin = (weight: number, italic = false): FontOf => (px) => creatureFont(weight, px, italic);
const alegreya = (px: number): string => spellFont(700, px);
const crimson = (italic = false): FontOf => (px) => textFont(400, px, italic);
const smallCaps = (weight: number): FontOf => (px) => duelFont(weight, px);
const foot = (weight: number, italic = false): FontOf => (px) => footFont(weight, px, italic);

const typeOf = (id: string): IconKind => (TYPES.find((t) => t.id === id) ?? TYPES[1]).id;

/** A picked template shows its own type's mark; with the theme's color, the one chosen for it. */
export const creatureType = (d: Pick<CollectibleData, 'color' | 'type'>): string => (TYPES.some((t) => t.id === d.color) ? d.color : d.type);

const num = (v: unknown, least: number, most: number): number => Math.min(most, Math.max(least, Math.round(Number(v) || 0)));

// ---- creature -------------------------------------------------------------------------------------
/** The art window and the card inside its border. */
const WINDOW = { x: 92, y: 224, w: 1016, h: 748 };
const INSIDE = { x: 48, y: 48, w: W - 96, h: H - 96 };

/** Ink words printed on the field, lifted by a light edge; a white outline too on the foil card. */
function printed(g: CanvasRenderingContext2D, foil: boolean, words: [value: string, x: number, y: number, font: string, align: CanvasTextAlign][]): void {
  g.save();
  g.textBaseline = 'alphabetic';
  if (foil) {
    g.lineJoin = 'round';
    g.lineWidth = 9;
    g.strokeStyle = 'rgba(255,255,255,0.72)';
    for (const [value, x, y, font, align] of words) {
      g.font = font;
      g.textAlign = align;
      g.strokeText(value, x, y);
    }
  }
  g.shadowColor = 'rgba(255,255,255,0.55)';
  g.shadowOffsetY = 3;
  for (const [value, x, y, font, align] of words) write(g, value, x, y, font, INK, align);
  g.restore();
}

/** A mark standing on the field: a white rim round it and a shadow under it. */
function raised(g: CanvasRenderingContext2D, kind: IconKind, x: number, y: number, d: number, strength: number): void {
  const size = d + 80;
  const mark = kept(`mark ${kind} ${d} ${strength}`, size, size, (q) => {
    q.save();
    cast(q, strength * 16, strength * 9);
    q.beginPath();
    q.arc(size / 2, size / 2, d / 2 + 2, 0, Math.PI * 2);
    q.fillStyle = '#ffffff';
    q.fill();
    q.restore();
    energy(q, kind, size / 2, size / 2, d);
  });
  g.drawImage(mark, x - size / 2, y - size / 2);
}

/** A silver plate riding on the card: the stage tab and the line under the art. */
function plate(g: CanvasRenderingContext2D, points: [number, number][], stops: string[]): void {
  const ys = points.map((p) => p[1]);
  g.save();
  cast(g, 16, 9);
  shape(g, points);
  g.fillStyle = down(g, Math.min(...ys), Math.max(...ys), stops);
  g.fill();
  g.restore();
  g.fillStyle = '#ffffff';
  g.fillRect(points[0][0] + 2, points[0][1] + 2, points[1][0] - points[0][0] - 4, 3);
}

/** The cut-out subject, framed as the art is, stepping over the window's frame inside `room`. */
function breakout(g: CanvasRenderingContext2D, { fc, d, cut }: Ground, room: { x: number; y: number; w: number; h: number }, glow: boolean): void {
  if (!cut) return;
  const img = frameOf(cut, fc.clock);
  if (!img.width || !img.height) return;
  const r = framedRect(img.width, img.height, WINDOW, framingOf(d.imageFrame));
  g.save();
  rounded(g, INSIDE.x, INSIDE.y, INSIDE.w, INSIDE.h, 30);
  g.clip();
  g.beginPath();
  g.rect(room.x, room.y, room.w, room.h);
  g.clip();
  if (glow) {
    g.shadowColor = 'rgba(255,214,90,0.95)';
    g.shadowBlur = 46;
    g.drawImage(img, r.x, r.y, r.w, r.h);
  }
  cast(g, glow ? 40 : 30, glow ? 24 : 14, 0.5);
  g.drawImage(img, r.x, r.y, r.w, r.h);
  g.restore();
}

/** The field inside the border, clipped to its rounded corners. */
function inField(g: CanvasRenderingContext2D, paint: () => void): void {
  g.save();
  rounded(g, INSIDE.x, INSIDE.y, INSIDE.w, INSIDE.h, 30);
  g.clip();
  paint();
  g.restore();
}

/** The printed field in its color, with a burst behind the creature on a foil card. */
function creatureGround(g: CanvasRenderingContext2D, tone: string, foil: boolean): void {
  inField(g, () => {
    field(g, INSIDE, tone, foil);
    if (!foil) return;
    g.fillStyle = 'rgba(255,226,90,0.2)';
    for (let k = 0; k < 40; k++) {
      const at = (k / 40) * Math.PI * 2;
      g.beginPath();
      g.moveTo(600, 560);
      g.arc(600, 560, 1300, at, at + 0.05);
      g.closePath();
      g.fill();
    }
  });
}

/** What lies on the field under the art: the light from a corner, the field's edge and the art's frame. */
function creatureFittings(g: CanvasRenderingContext2D, border: string, foil: boolean): void {
  inField(g, () => {
    const sun = g.createRadialGradient(300, 180, 40, 300, 180, 900);
    sun.addColorStop(0, 'rgba(255,255,255,0.28)');
    sun.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sun;
    g.fillRect(INSIDE.x, INSIDE.y, INSIDE.w, INSIDE.h);
    recess(g, INSIDE, 30, 0.4);
  });
  bevel(g, INSIDE.x, INSIDE.y, INSIDE.w, INSIDE.h, 30, 6, false);
  // the art is sunk in a thin metal frame that stands on the field
  artFrame(g, WINDOW, foil, border);
}

/** What lies over the art and holds still: the type's mark, the two silver plates and the foot. */
function creatureChrome(g: CanvasRenderingContext2D, d: CollectibleData, number: string, foil: boolean): void {
  raised(g, typeOf(creatureType(d)), 1080, 136, 108, 1);

  if (d.stage) {
    const tab: [number, number][] = [[32, 104], [240, 104], [212, 162], [32, 162]];
    plate(g, tab, ['#ffffff', '#c9ced6', '#8b919c']);
    shape(g, tab);
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.lineWidth = 2;
    g.stroke();
    title(g, d.stage.toUpperCase(), 58, 145, 34, 156, cabin(700, true));
  }
  if (d.species) {
    plate(g, [[112, 972], [1088, 972], [1070, 1030], [130, 1030]], ['#ffffff', '#dde0e6', '#a9aeb8']);
    lines(g, d.species, { x: 600, y: 1013, maxW: 900, maxLines: 1, size: 35, minSize: 22, font: cabin(500, true), color: INK, align: 'center' });
  }

  // illustrator, number and set mark, and the flavor lines
  g.save();
  g.shadowColor = 'rgba(255,255,255,0.45)';
  g.shadowOffsetY = 2;
  lines(g, d.artist ? `Illus. ${d.artist}` : '', { x: 86, y: 1544, maxW: 380, maxLines: 1, size: 32, minSize: 22, font: cabin(600, true), color: INK });
  g.font = creatureFont(700, 36);
  const count = g.measureText(number).width;
  write(g, number, 86, 1598, creatureFont(700, 36));
  lines(g, d.flavor, { x: 1112, y: 1546, maxW: 620, maxLines: 2, size: 33, minSize: 24, font: cabin(600, true), color: INK, align: 'right', leading: 1.33 });
  g.restore();
  setMark(g, 114 + count, 1586, 24, foil ? 'foil' : 'creature');
}

function creature(c: Ground): void {
  const { g, fc, d, t, base, border } = c;
  const a = sway(t);
  const lx = Math.sin(a);
  const foil = d.finish === 'foil';
  // dark colors are lifted so that the black words stay readable
  const tone = isLight(base) ? base : mix(base, '#ffffff', 0.42);
  // the border's shine slides with the tilt and what is printed inside it does not; at rest the two
  // are one layer, drawn once
  const ground = (q: CanvasRenderingContext2D): void => {
    contour(q, W, H, border, foil, lx);
    q.drawImage(kept(`field ${tone} ${foil}`, W, H, (k) => creatureGround(k, tone, foil)), 0, 0);
    if (foil) {
      // rainbow light on the raised lines
      inField(q, () => {
        q.globalCompositeOperation = 'overlay';
        q.globalAlpha = 0.38;
        q.fillStyle = prism(q, W, H, lx);
        q.fillRect(INSIDE.x, INSIDE.y, INSIDE.w, INSIDE.h);
      });
    }
    q.drawImage(kept(`fittings ${border} ${foil}`, W, H, (k) => creatureFittings(k, border, foil)), 0, 0);
  };
  if (lx) ground(g);
  else g.drawImage(kept(`ground ${border} ${tone} ${foil}`, W, H, ground), 0, 0);
  art(c, WINDOW);
  g.save();
  g.beginPath();
  g.rect(WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h);
  g.clip();
  const far = g.createRadialGradient(600, WINDOW.y + 330, 160, 600, WINDOW.y + 400, 700);
  far.addColorStop(0, 'rgba(255,240,205,0.16)');
  far.addColorStop(0.55, 'rgba(0,0,0,0)');
  far.addColorStop(1, 'rgba(6,10,20,0.4)');
  g.fillStyle = far;
  g.fillRect(WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h);
  if (foil) holo(g, WINDOW, lx, 0.4);
  recess(g, WINDOW, 40, 0.55);
  g.restore();
  // the subject breaks out: over the top edge on a standard card, further on a foil one
  const room = foil ? { x: INSIDE.x, y: INSIDE.y, w: INSIDE.w, h: 1010 - INSIDE.y } : { x: WINDOW.x, y: 100, w: WINDOW.w, h: WINDOW.y + 90 - 100 };
  if (c.cut instanceof Animation) breakout(g, c, room, foil);
  else if (c.cut) g.drawImage(kept(`cut ${d.cutout} ${foil} ${JSON.stringify(framingOf(d.imageFrame))}`, W, H, (q) => breakout(q, c, room, foil)), 0, 0);

  // the life counts up as the card arrives; the name takes the room it leaves
  const hp = Math.round(num(d.hp, 0, 999) * easeOutCubic(win(t, 0.5, 0.7)));
  const nameX = d.stage ? 254 : 80;
  const hpFont = creatureFont(700, 86);
  const hpLabel = creatureFont(700, 38);
  g.font = hpFont;
  const full = g.measureText(String(num(d.hp, 0, 999))).width;
  const wide = g.measureText(String(hp)).width;
  g.font = hpLabel;
  const label = g.measureText('HP').width;
  const name = fitText(g, d.name, { maxW: 994 - full - 10 - label - 28 - nameX, maxLines: 1, size: 80, minSize: 36, step: 2, font: cabin(700) });
  printed(g, foil, [
    [name.lines[0] ?? '', nameX, 166, creatureFont(700, name.size), 'left'],
    [String(hp), 994, 166, hpFont, 'right'],
    ['HP', 994 - wide - 10, 164, hpLabel, 'right'],
  ]);
  const number = fc.bare ? '' : `${fc.index + 1}/${fc.total}`;
  const still = JSON.stringify([foil, d.stage, d.species, d.artist, d.flavor, creatureType(d), number]);
  g.drawImage(
    kept(`chrome ${still}`, W, H, (q) => creatureChrome(q, d, number, foil)),
    0,
    0,
  );

  // attacks sit right on the field; a single one is centered in the free space
  const attacks = [d.attack1, d.attack2].filter((x) => x?.name);
  attacks.forEach((attack, i) => {
    const y = attacks.length === 1 ? 1234 : 1124 + i * 202;
    const k = easeOutCubic(win(t, 1.2 + i * 0.4, 0.45));
    if (k <= 0) return;
    g.save();
    g.globalAlpha = k;
    g.translate((1 - k) * 60, 0);
    const cost = num(attack.cost, 0, 4);
    for (let n = 0; n < cost; n++) raised(g, n === 0 ? typeOf(creatureType(d)) : 'colorless', 132 + n * 86, y, 78, 0.65);
    // the name is centered on the card, and moves over only when the cost's marks need the room
    const from = (cost ? 132 + (cost - 1) * 86 + 39 : 80) + 20;
    const what = fitText(g, attack.name, { maxW: Math.min(460, 920 - from), maxLines: 1, size: 68, minSize: 36, step: 2, font: cabin(700) });
    g.font = creatureFont(700, what.size);
    const middle = Math.max(600, from + g.measureText(what.lines[0] ?? '').width / 2);
    const hurt = fitText(g, String(attack.damage ?? ''), { maxW: 170, maxLines: 1, size: 78, minSize: 36, step: 2, font: cabin(700) });
    printed(g, foil, [
      [what.lines[0] ?? '', middle, y + 24, creatureFont(700, what.size), 'center'],
      [hurt.lines[0] ?? '', 1102, y + 24, creatureFont(700, hurt.size), 'right'],
    ]);
    // one line of text as large as drawn; a longer one, two smaller lines
    g.font = creatureFont(600, 44);
    const short = g.measureText(attack.text ?? '').width <= 1000;
    lines(g, attack.text, { x: 600, y: y + (short ? 92 : 80), maxW: 1000, maxLines: short ? 1 : 2, size: short ? 44 : 36, minSize: 28, font: cabin(600), color: INK, align: 'center', leading: 1.12 });
    g.restore();
  });
  if (attacks.length > 1) {
    g.fillStyle = 'rgba(30,16,8,0.25)';
    g.fillRect(100, 1254, 1000, 3);
    g.fillStyle = 'rgba(255,255,255,0.6)';
    g.fillRect(100, 1257, 1000, 3);
  }

  if (foil) holo(g, { x: INSIDE.x, y: 1040, w: INSIDE.w, h: H - 1088 }, lx, 0.22);
  if (a) glare(g, W, H, lx, 0.2 * Math.abs(Math.sin(a / 2)));
}

// ---- spell ----------------------------------------------------------------------------------------
const SPELL_ART = { x: 100, y: 200, w: 1000, h: 730 };
/** The extended art: the whole inner width, from under the name down behind the type line. */
const SPELL_EXTENDED = { x: 48, y: 132, w: 1104, h: 880 };
const SPELL_FULL = { x: 0, y: 0, w: W, h: H };
const PALE = '#f7f4ff';

const isFoil = (d: CollectibleData): boolean => layoutOf(d.layout) === 'borderless-foil';

/** A name or type bar in light printed stock. */
function spellBar(g: CanvasRenderingContext2D, base: string, y: number, h: number): void {
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.5)';
  g.shadowBlur = 10;
  g.shadowOffsetX = 5;
  g.shadowOffsetY = 6;
  fill(g, 78, y, 1044, h, down(g, y, y + h, [mix(base, '#ffffff', 0.86), mix(base, '#ffffff', 0.56), mix(base, '#ffffff', 0.36)]), 30);
  g.restore();
  stock(g, 88, y + 6, 1024, h - 12, y, 'rgba(60,50,90,0.08)', 'rgba(255,255,255,0.3)', 24);
  bevel(g, 78, y, 1044, h, 30, 5);
}

/**
 * All of the framed spell card that neither moves nor changes with its words: the solid black
 * border, the field in the card's color, the text box and, where the art keeps to its window, the
 * two bars. Its grain and shadows are slow to draw, so it is drawn once and kept.
 */
function spellGround(g: CanvasRenderingContext2D, base: string, border: string, dim: number, bars: boolean): void {
  fill(g, 0, 0, W, H, border);
  fill(g, 48, 48, 1104, 1516, down(g, 48, 1564, [mix(base, '#ffffff', 0.12), mix(base, '#1c1630', 0.38 * dim), mix(base, '#1c1630', 0.55 * dim)]), 20);
  stock(g, 48, 48, 1104, 1516, 23, 'rgba(12,8,30,0.22)', 'rgba(220,210,255,0.14)', 190);
  if (bars) {
    spellBar(g, base, 78, 108);
    spellBar(g, base, 944, 96);
  }
  fill(g, 100, 1056, 1000, 486, down(g, 1056, 1542, ['#f3eee4', '#e6dfd2']), 4);
  stock(g, 100, 1056, 1000, 486, 31, 'rgba(110,90,70,0.07)', 'rgba(255,255,255,0.45)', 70);
  g.strokeStyle = '#141116';
  g.lineWidth = 6;
  g.strokeRect(100, 1056, 1000, 486);
  // a faint star in the card's color behind the words
  g.save();
  g.globalAlpha = 0.09;
  g.fillStyle = base;
  g.beginPath();
  g.moveTo(600, 1090);
  g.quadraticCurveTo(628, 1272, 810, 1300);
  g.quadraticCurveTo(628, 1328, 600, 1510);
  g.quadraticCurveTo(572, 1328, 390, 1300);
  g.quadraticCurveTo(572, 1272, 600, 1090);
  g.fill();
  g.restore();
}

/** What lies over the extended art and holds still: black above it, shade at its foot, the name bar. */
function spellExtendedTop(g: CanvasRenderingContext2D, base: string, border: string): void {
  fill(g, 48, 40, 1104, 92, border);
  g.fillStyle = down(g, 900, 1012, ['rgba(17,16,20,0)', 'rgba(17,16,20,0.55)']);
  g.fillRect(48, 900, 1104, 112);
  spellBar(g, base, 78, 108);
}

/** How much smaller than the card the blurred picture behind the glass is drawn. */
const SOFT = 4;

/**
 * Dark glass over the art: the type line of the extended card, and on the borderless one the two
 * bars, the text box, the shade under the small print and the card's cut edge. The picture behind
 * the glass is blurred at a quarter of the size, which looks the same and is quick.
 */
function spellGlass(g: CanvasRenderingContext2D, c: Ground, box: { x: number; y: number; w: number; h: number }, bleed: boolean): void {
  const soft = document.createElement('canvas');
  soft.width = W / SOFT;
  soft.height = H / SOFT;
  const q = soft.getContext('2d', { willReadFrequently: true })!;
  q.filter = `blur(${14 / SOFT}px)`;
  q.scale(1 / SOFT, 1 / SOFT);
  // the window is not told of this drawing: the picture's own box is the one it reports
  art({ ...c, g: q, fc: { ...c.fc, onPicture: undefined } }, box);

  const pane = (x: number, y: number, w: number, h: number, r: number, tint: string, line: string, width: number): void => {
    g.save();
    rounded(g, x, y, w, h, r);
    g.clip();
    g.drawImage(soft, x / SOFT, y / SOFT, w / SOFT, h / SOFT, x, y, w, h);
    fill(g, x, y, w, h, tint);
    g.restore();
    rounded(g, x, y, w, h, r);
    g.strokeStyle = line;
    g.lineWidth = width;
    g.stroke();
  };
  // without a border or a field, the card's color is in the glass: deep enough for the pale words
  const barTint = bleed ? alpha(mix(c.base, '#140d24', 0.55), 0.8) : 'rgba(16,11,30,0.66)';
  const barLine = bleed ? alpha(mix(c.base, '#ffffff', 0.45), 0.75) : 'rgba(232,226,255,0.55)';
  if (bleed) {
    g.fillStyle = down(g, 1420, H, ['rgba(8,5,18,0)', 'rgba(8,5,18,0.82)']);
    g.fillRect(0, 1420, W, H - 1420);
    pane(78, 78, 1044, 108, 30, barTint, barLine, 4);
    pane(100, 1056, 1000, 486, 14, alpha(mix(c.base, '#140d24', 0.6), 0.8), alpha(mix(c.base, '#ffffff', 0.45), 0.6), 3);
    rounded(g, 1.5, 1.5, W - 3, H - 3, COLLECTIBLE_SIZE.radius - 2);
    g.strokeStyle = 'rgba(255,255,255,0.28)';
    g.lineWidth = 3;
    g.stroke();
  }
  pane(78, 944, 1044, 96, 30, barTint, barLine, 4);
}

function spell(c: Ground): void {
  const { g, fc, d, t, base, border, prep } = c;
  const layout = layoutOf(d.layout);
  const bleed = layout === 'borderless' || layout === 'borderless-foil';
  const wide = layout === 'extended';
  const onEdge = '#f3f0ea';
  // the theme's color sinks into shade; a template stays pale
  const dim = TEMPLATES.spell.some((x) => x.id === d.color) ? 0.16 : 1;
  const A = bleed ? SPELL_FULL : wide ? SPELL_EXTENDED : SPELL_ART;
  if (!bleed) g.drawImage(kept(`spell ${base} ${border} ${dim} ${!wide}`, W, H, (q) => spellGround(q, base, border, dim, !wide)), 0, 0);
  const still = `${prep ? d.image : ''} ${JSON.stringify(framingOf(d.imageFrame))}`;
  art(c, A);
  if (layout === 'regular') {
    g.strokeStyle = '#141116';
    g.lineWidth = 8;
    g.strokeRect(A.x - 4, A.y - 4, A.w + 8, A.h + 8);
    bevel(g, A.x - 12, A.y - 12, A.w + 24, A.h + 24, 2, 5);
  } else {
    if (wide) g.drawImage(kept(`spell top ${base} ${border}`, W, H, (q) => spellExtendedTop(q, base, border)), 0, 0);
    // a moving picture moves behind the glass too; a still one is blurred once
    if (prep instanceof Animation) spellGlass(g, c, A, bleed);
    else {
      const key = `spell glass ${bleed ? 'borderless' : layout} ${base} ${still}`;
      g.drawImage(kept(key, W, H, (q) => spellGlass(q, c, A, bleed)), 0, 0);
    }
  }

  title(g, d.name, 112, 158, 76, 820, alegreya, bleed ? PALE : INK);
  // the picture is there from the start; the cost lights up and the words follow, all in by 1.2 s
  // a card that arrives face down turns over complete
  const said = isFoil(d) ? VIRADA_SECONDS : t;
  const lit = win(said, 0.2, 0.3);
  const pop = 1 + 0.25 * Math.sin(Math.PI * lit);
  g.save();
  g.globalAlpha = 0.35 + 0.65 * lit;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowOffsetX = -4;
  g.shadowOffsetY = 5;
  g.beginPath();
  g.arc(990, 132, 34 * pop, 0, Math.PI * 2);
  // the number is in the card's color, and the seal is the element that color stands for
  const pip = mix(base, '#ffffff', 0.15);
  g.fillStyle = pip;
  g.fill();
  g.restore();
  write(g, String(num(d.cost, 0, 99)), 990, 149, spellFont(700, 52), isDark(pip) ? PALE : INK, 'center');
  element(g, 1068, 132, 64 * pop, elementOf(d.color), mix(base, '#141016', 0.62), mix(base, '#ffffff', 0.6));
  g.restore();

  title(g, d.typeLine, 112, 1009, 52, 890, alegreya, layout === 'regular' ? INK : PALE);
  cardFan(g, 1062, 992);

  const ink = bleed ? PALE : INK;
  g.save();
  g.globalAlpha = easeOutCubic(win(said, 0.45, 0.4));
  const end = lines(g, d.rules, { x: 142, y: 1146, maxW: 920, maxLines: d.quote ? 4 : 6, size: 62, minSize: 38, font: crimson(), color: ink });
  g.restore();
  if (d.quote) {
    g.save();
    g.globalAlpha = easeOutCubic(win(said, 0.8, 0.4));
    const y = Math.min(end + 20, 1420);
    g.fillStyle = bleed ? 'rgba(240,235,255,0.35)' : 'rgba(30,22,14,0.3)';
    g.fillRect(190, y - 30, 820, 3);
    lines(g, `“${d.quote}”`, { x: 142, y: y + 46, maxW: 920, maxLines: 2, size: 52, minSize: 32, font: crimson(true), color: ink });
    g.restore();
  }

  write(g, fc.bare ? '' : `${fc.index + 1}/${fc.total}`, 80, 1608, footFont(700, 30), onEdge);
  lines(g, fc.named ? fc.brand : '', { x: 80, y: 1646, maxW: 480, maxLines: 1, size: 28, minSize: 22, font: foot(500), color: onEdge });
  lines(g, d.artist ? `Illus. ${d.artist}` : '', { x: 1120, y: 1608, maxW: 480, maxLines: 1, size: 30, minSize: 22, font: foot(600, true), color: onEdge, align: 'right' });
  lines(g, fc.footer, { x: 1120, y: 1646, maxW: 480, maxLines: 1, size: 28, minSize: 22, font: foot(500), color: onEdge, align: 'right' });
  // the V foil lies over the whole card, so it comes last: it sweeps on as the card turns over
  if (isFoil(d)) {
    foilSweep(g, fc.icon ? VIRADA_SECONDS : t, fc.clock ?? FOIL_V.still, !!fc.screen, COLLECTIBLE_SIZE.radius);
    if (fc.icon && !fc.screen) foilMark(g);
    // the side turned away from the light is in shade
    const shade = fc.icon ? 0 : 0.5 * Math.sin(Math.PI * virada(t).turn);
    if (shade > 0.01) {
      rounded(g, 0, 0, W, H, COLLECTIBLE_SIZE.radius);
      g.fillStyle = `rgba(8,5,18,${shade})`;
      g.fill();
    }
  }
}

// ---- duel -----------------------------------------------------------------------------------------
export const ATTRIBUTE_IDS: SealKind[] = ['light', 'darkness', 'earth', 'water', 'fire', 'wind'];
/** The duel card's corners are tighter than the others'. */
const DUEL_RADIUS = 28;

function duel(c: Ground): void {
  const { g, fc, d, t, base, border } = c;
  edge(g, W, H, border);
  const ink = isLight(base) ? INK : '#fbf7ee';
  fill(g, 40, 40, W - 80, H - 80, down(g, 40, H, [mix(base, '#ffffff', 0.09), base, mix(base, '#000000', 0.05)]), 14);
  stock(g, 40, 40, W - 80, H - 80, 47, 'rgba(70,30,8,0.1)', 'rgba(255,226,180,0.14)', 0);
  keylines(g, W, H, 40, 14, border, DUEL_RADIUS);

  // the name plate, with the attribute
  const trim = mix(base, '#000000', 0.16);
  inlay(g, { x: 74, y: 74, w: 1052, h: 114 }, 8, trim);
  g.save();
  g.shadowColor = ink === INK ? 'rgba(255,240,210,0.55)' : 'rgba(0,0,0,0.6)';
  g.shadowOffsetY = 3;
  title(g, d.name, 92, 160, 90, 870, smallCaps(500), ink);
  g.restore();
  g.beginPath();
  g.arc(1062, 131, 56, 0, Math.PI * 2);
  g.fillStyle = down(g, 75, 187, ['#ffe9b0', '#c88f2c']);
  g.fill();
  seal(g, 1062, 131, 82, 'gear', ATTRIBUTE_IDS.includes(d.attribute as SealKind) ? (d.attribute as SealKind) : 'earth');

  // the level lights one star at a time
  const level = num(d.level, 0, 8);
  for (let i = 0; i < level; i++) {
    const k = win(t, 1.1 + (i * 0.6) / Math.max(1, level), 0.2);
    if (k <= 0) continue;
    g.save();
    g.globalAlpha = k;
    levelStar(g, 1094 - i * 78, 250, 33 * (1 + 0.3 * Math.sin(Math.PI * k)));
    g.restore();
  }

  const A = { x: 138, y: 308, w: 924, h: 924 };
  art(c, A);
  inlay(g, A, 14, '#b4aea2');

  lines(g, d.code, { x: 1062, y: 1284, maxW: 600, maxLines: 1, size: 30, minSize: 20, font: crimson(), color: ink, align: 'right' });

  fill(g, 74, 1298, 1052, 290, down(g, 1298, 1588, ['#f7ead2', '#efdcba']), 3);
  stock(g, 74, 1298, 1052, 290, 61, 'rgba(120,70,30,0.08)', 'rgba(255,255,255,0.35)', 8);
  inlay(g, { x: 90, y: 1314, w: 1020, h: 260 }, 16, trim);
  lines(g, d.tags, { x: 100, y: 1348, maxW: 1000, maxLines: 1, size: 44, minSize: 26, font: smallCaps(700), color: INK });
  lines(g, d.text, { x: 100, y: 1402, maxW: 1000, maxLines: 2, size: 44, minSize: 30, font: crimson(), color: INK, leading: 1.18 });
  g.fillStyle = INK;
  g.fillRect(100, 1514, 1000, 3);
  const count = easeOutCubic(win(t, 1.2, 1));
  write(g, `ATK/${Math.round(num(d.atk, 0, 9999) * count)}   DEF/${Math.round(num(d.def, 0, 9999) * count)}`, 1098, 1566, duelFont(700, 52), INK, 'right');
  // the foot sits on the card's color
  lines(g, fc.bare ? '' : `${fc.index + 1}/${fc.total}${fc.named ? `  ${fc.brand}` : ''}`, { x: 80, y: 1624, maxW: 640, maxLines: 1, size: 30, minSize: 20, font: crimson(), color: ink });
  lines(g, d.artist ? `Illus. ${d.artist}` : '', { x: 1062, y: 1624, maxW: 340, maxLines: 1, size: 30, minSize: 20, font: crimson(true), color: ink, align: 'right' });
  setMark(g, 1098, 1614, 22, 'duel');
}

const impact = ({ g, fc, d, prep, cut, t }: Ground): void => drawImpact({ g, fc, d, art: prep, figure: cut, t });

const immersive = ({ g, fc, d, prep, cut }: Ground, front: Picture | null): void => drawImmersive(g, fc, d, [prep, cut, front]);

const DRAW: Record<Model, (c: Ground, front: Picture | null) => void> = { creature, spell, duel, impact, immersive };

// ---- the card type --------------------------------------------------------------------------------
const of = (model: Model) => (d: Record<string, unknown>): boolean => modelOf(d.model) === model;
const [isCreature, isSpell, isDuel, isImpact, isImmersive] = [of('creature'), of('spell'), of('duel'), of('impact'), of('immersive')];
const energyField = (key: string, label: string): Field => ({ key, label, kind: 'select', options: ['none', ...ENERGY_IDS], optionLabels: ['No type', ...ENERGIES.map((e) => e.label)], showIf: isImmersive });

const immersiveDive: CardDive['push'] = (t) => diveCamera(t).push;
const typeSelect = (key: string, label: string, showIf: Field['showIf']): Field => ({ key, label, kind: 'select', options: TYPES.map((x) => x.id), optionLabels: TYPES.map((x) => x.label), showIf });

/** One attack: its name, what it does, and the cost in marks. Without a name it leaves the card. */
const attackFields = (key: string, label: string): Field => ({
  key,
  label,
  kind: 'group',
  section: label,
  columns: '2fr 1fr 1fr',
  showIf: of('creature'),
  fields: [
    { key: 'name', label: 'Name', kind: 'text' },
    { key: 'damage', label: 'Damage', kind: 'text' },
    { key: 'cost', label: 'Cost', kind: 'number', min: 0, max: 4 },
    { key: 'text', label: 'Text', kind: 'multiline' },
  ],
});

export const collectible: CardType<CollectibleData> = {
  id: 'collectible',
  label: 'Collectible',
  shape: COLLECTIBLE_SIZE,
  corner: (d) => (modelOf(d.model) === 'duel' ? DUEL_RADIUS : COLLECTIBLE_SIZE.radius),
  body: (d) => (modelOf(d.model) === 'impact' ? IMPACT_BODY : undefined),
  fields: [
    // picked with pictures, above the form
    { key: 'model', label: 'Kind', kind: 'select', options: MODELS.map((m) => m.id), optionLabels: MODELS.map((m) => m.label), hint: 'Spell, impact or immersive; creature and duel cannot be picked for now, and cards already made as one keep their kind and their fields. spell reads cost, typeLine, rules and quote; its color also picks the element beside the cost: white light, blue flow, black eclipse, red ember, green sprout, and a cycle when it follows the theme. impact reads rarity, cost, power, rules (its effect, shown as the caption) and the name fields, with image as the backdrop and cutout as the figure; cost or power -1 leaves its badge off; costNote and powerNote are optional words (up to 16 characters) outside the card, with an arrow from that badge. immersive: the art fills the card in up to three layers, back to front: image the background, front the props, cutout the character, closest to the camera and fitted whole inside the frame (the last two transparent PNGs), and after it lands the camera dives into them for 7.4 seconds on the whole screen and the card is then held 2 more (no dive in 4:5); with one picture it only comes closer. It reads name, hp (-1 leaves it off), energy, quote, showAttack and attack, showStats with weakness, weaknessAmount and retreat, showRule with ruleTitle and ruleText, showStars and stars, showNumber (the number follows the deck), showCredit and artist. It has no sound.', showIf: () => false },
    // picked with pictures, under the kind
    { key: 'layout', label: 'Layout', kind: 'select', options: LAYOUTS.map((l) => l.id), optionLabels: LAYOUTS.map((l) => l.label), hint: 'Spell only. regular: the art in its frame. extended: the art runs to the black border. borderless: the art fills the card, with no border; an upright picture (5:7) suits it best. borderless-foil: borderless with a holographic foil over the whole card (rainbow lines, sparkles, glare) that moves in a 5 second loop; it arrives face down and turns over as the foil sweeps on; in the editor the card also leans with the pointer.', showIf: () => false },
    // picked with pictures, under the kind
    { key: 'rarity', label: 'Rarity', kind: 'select', options: RARITIES.map((r) => r.id), optionLabels: RARITIES.map((r) => r.label), hint: 'Impact only. Each keeps what the one before gained: the figure leaves the frame, depth, moving art, a shining name, a running border and, at the top, an iridescent frame with confetti.', showIf: () => false },
    { key: 'image', label: 'Art', kind: 'image', section: 'Image' },
    { key: 'backdropBlur', label: 'Background blur', kind: 'number', min: 0, max: 100, step: 5, slider: true, unit: '%', showIf: (d) => isImpact(d) && rarityOf(d.rarity) >= 3 && !/\.gif$/i.test(String(d.image)), hint: 'For the art behind the figure, on rare and up with a still picture. 0%, the usual, leaves it sharp.' },
    { key: 'cutout', label: 'Cut-out', kind: 'image', section: 'Cut-out', showIf: (d) => isCreature(d) || isImpact(d) || isImmersive(d), hint: 'Optional: the subject alone, a transparent PNG. It steps over the frame: on a creature it takes the same size as the art; on an impact card it is the figure; on an immersive card it is the character, in front of the other layers and fitted whole inside the frame.' },
    { key: 'front', label: 'Props', kind: 'image', showIf: isImmersive, hint: 'Immersive only: things around the character, drawn behind it; a transparent PNG.' },
    { key: 'name', label: 'Name', kind: 'text', section: 'Card' },
    { key: 'color', label: 'Card color', kind: 'select', options: COLOR_IDS, swatches: 'card', showIf: (d) => !isImpact(d) && !isImmersive(d) },
    // a spell's border is solid black: there is nothing to choose
    { key: 'border', label: 'Border', kind: 'select', options: BORDER_IDS, swatches: 'border', showIf: (d) => !isSpell(d) && !isImpact(d) && !isImmersive(d) && !(isCreature(d) && d.finish === 'foil') },
    { key: 'finish', label: 'Finish', kind: 'select', options: ['standard', 'foil'], optionLabels: ['Standard', 'Foil'], showIf: isCreature },

    { ...typeSelect('type', 'Type', (d) => isCreature(d) && !TYPES.some((x) => x.id === d.color)) },
    { key: 'stage', label: 'Stage tab', kind: 'text', showIf: isCreature },
    { key: 'hp', label: 'HP', kind: 'number', min: 0, max: 999, emptyValue: -1, showIf: (d) => isCreature(d) || isImmersive(d) },
    { key: 'species', label: 'Line under the art', kind: 'text', showIf: isCreature },
    attackFields('attack1', 'First attack'),
    attackFields('attack2', 'Second attack'),
    { key: 'flavor', label: 'Flavor note', kind: 'multiline', showIf: isCreature },

    { key: 'cost', label: 'Cost', kind: 'number', min: 0, max: 99, emptyValue: -1, showIf: (d) => isSpell(d) || isImpact(d) },
    { key: 'power', label: 'Power', kind: 'number', min: 0, max: 99, emptyValue: -1, showIf: isImpact },
    { key: 'costNote', label: 'Cost caption', kind: 'text', limit: NOTE_LIMIT, placeholder: 'none', showIf: isImpact },
    { key: 'powerNote', label: 'Power caption', kind: 'text', limit: NOTE_LIMIT, placeholder: 'none', showIf: isImpact },
    { key: 'typeLine', label: 'Type line', kind: 'text', showIf: isSpell },
    // on an impact card the editor has the word above the effect (kicker) right under this box
    { key: 'showLabel', label: 'Show label', kind: 'check', on: true, showIf: isImpact, hint: 'Impact only: the word above the effect text. It is data.kicker, or "Impact" when that is empty; false hides it.' },
    { key: 'rules', label: 'Effect', kind: 'multiline', showIf: (d) => isSpell(d) || isImpact(d) },
    { key: 'quote', label: 'Quote', kind: 'multiline', showIf: (d) => isSpell(d) || isImmersive(d) },

    energyField('energy', 'Type'),
    { key: 'showAttack', label: 'Attack', kind: 'check', on: true, showIf: isImmersive },
    {
      key: 'attack',
      label: 'Attack',
      kind: 'group',
      showIf: isImmersive,
      fields: [
        { key: 'name', label: 'Name', kind: 'text' },
        { key: 'damage', label: 'Damage', kind: 'text' },
        { key: 'cost', label: 'Cost', kind: 'select', options: COSTS },
        { key: 'text', label: 'Text', kind: 'multiline' },
      ],
    },
    { key: 'showStats', label: 'Stats', kind: 'check', on: true, showIf: isImmersive },
    energyField('weakness', 'Weakness'),
    { key: 'weaknessAmount', label: 'Amount', kind: 'text', limit: 6, showIf: isImmersive },
    { key: 'retreat', label: 'Retreat', kind: 'number', min: 0, max: 4, showIf: isImmersive },
    { key: 'showRule', label: 'Rule band', kind: 'check', on: true, showIf: isImmersive },
    { key: 'ruleTitle', label: 'Title', kind: 'text', showIf: isImmersive },
    { key: 'ruleText', label: 'Text', kind: 'multiline', showIf: isImmersive },
    { key: 'showStars', label: 'Stars shown', kind: 'check', on: true, showIf: isImmersive },
    { key: 'stars', label: 'Rarity', kind: 'select', options: ['1', '2', '3'], optionLabels: ['★', '★★', '★★★'], showIf: isImmersive },
    { key: 'showNumber', label: 'Number', kind: 'check', on: true, showIf: isImmersive },
    { key: 'showCredit', label: 'Illustrator shown', kind: 'check', on: true, showIf: isImmersive },

    { key: 'attribute', label: 'Attribute', kind: 'select', options: ATTRIBUTE_IDS, optionLabels: ['Light', 'Dark', 'Earth', 'Water', 'Fire', 'Wind'], showIf: isDuel },
    { key: 'level', label: 'Level', kind: 'number', min: 0, max: 8, showIf: isDuel },
    { key: 'tags', label: 'Tags', kind: 'text', showIf: isDuel },
    { key: 'text', label: 'Description', kind: 'multiline', showIf: isDuel },
    { key: 'atk', label: 'Attack', kind: 'number', min: 0, max: 9999, showIf: isDuel },
    { key: 'def', label: 'Defense', kind: 'number', min: 0, max: 9999, showIf: isDuel },
    { key: 'code', label: 'Set code', kind: 'text', showIf: isDuel },

    { key: 'nameFont', label: 'Name font', kind: 'select', options: NAME_FONTS, showIf: isImpact },
    { key: 'nameLook', label: 'Name colors', kind: 'select', options: ['rarity', 'custom'], optionLabels: ['Rarity', 'Custom'], segmented: true, showIf: isImpact },
    { key: 'nameColor1', label: 'First line', kind: 'color', showIf: (d) => isImpact(d) && d.nameLook === 'custom' },
    { key: 'nameColor2', label: 'Second line', kind: 'color', showIf: (d) => isImpact(d) && d.nameLook === 'custom' },
    { key: 'nameOutline', label: 'Outline', kind: 'color', showIf: (d) => isImpact(d) && d.nameLook === 'custom' },

    { key: 'artist', label: 'Illustrator', kind: 'text', showIf: (d) => !isImpact(d) },
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: {
    kicker: '',
    line: '',
    model: 'spell',
    layout: 'regular',
    image: '',
    name: 'Render Fox',
    color: 'auto',
    border: 'auto',
    finish: 'standard',
    cutout: '',
    artist: '',
    type: 'fire',
    stage: 'Basic',
    hp: 90,
    species: 'No. 001  ·  Tool  ·  0.4 m  ·  6 KB',
    attack1: { name: 'Batch export', damage: '40', cost: 2, text: 'Renders every format at once.' },
    attack2: { name: '4:5 crop', damage: '60', cost: 3, text: 'Frames the subject by itself.' },
    flavor: 'Crops, exports and asks for a biscuit when the render is done.',
    cost: 2,
    typeLine: 'Spell — Enchantment',
    rules: 'Hides every panel and leaves only the card. Lasts until the next meeting.',
    quote: 'Silence is a resource too.',
    level: 7,
    attribute: 'earth',
    tags: '[Guardian / Forge / Effect]',
    text: 'Lets no type error through. Sleeps when the tests turn green.',
    atk: 2400,
    def: 1800,
    code: 'CD1-EN003',
    power: 7,
    rarity: '5',
    nameFont: 'Erica One',
    nameLook: 'rarity',
    nameColor1: '#ffc94a',
    nameColor2: '#f2603c',
    nameOutline: '#fff1dc',
    costNote: '',
    powerNote: '',
    showLabel: true,
    backdropBlur: BACKDROP_BLUR,
    front: '',
    energy: 'wind',
    showAttack: true,
    attack: { name: 'Tide of Light', damage: '90', cost: '2+1', text: 'Lights every window in the city and brings a card you left behind back to your hand.' },
    showStats: true,
    weakness: 'ember',
    weaknessAmount: '+20',
    retreat: 2,
    showRule: true,
    ruleTitle: 'FULL RULE',
    ruleText: 'When this card shows up, the whole table stops and looks for one turn.',
    showStars: true,
    stars: '3',
    showNumber: true,
    showCredit: true,
  },
  duration: (d) => (modelOf(d.model) === 'spell' && isFoil(d) ? VIRADA_SECONDS : DURATION[modelOf(d.model)]),
  notes: (d) => (modelOf(d.model) === 'impact' ? impactNotes(d) : []),
  screenFx: (d) => (modelOf(d.model) === 'spell' && isFoil(d) ? FOIL_V_SCREEN : null),
  slowsExport: (d) => (modelOf(d.model) === 'spell' && isFoil(d) ? 'Borderless Foil' : null),
  loop: (d) => (modelOf(d.model) === 'spell' && isFoil(d) ? FOIL_V : modelOf(d.model) === 'impact' && rarityOf(d.rarity) >= 4 ? IMPACT_LOOP : null),
  motion: (d, t) => motionOf(modelOf(d.model), t, isFoil(d)),
  // from rare up its layers part, and the face is drawn for how it leans
  leans: (d) => (modelOf(d.model) === 'impact' ? { ...IMPACT_LEAN, face: rarityOf(d.rarity) >= 3 } : null),
  burst: (d) => (modelOf(d.model) === 'impact' ? RARITIES[rarityOf(d.rarity) - 1].color : null),
  dive: (d) =>
    modelOf(d.model) === 'immersive'
      ? {
          seconds: DIVE_SECONDS,
          linger: DIVE_LINGER,
          push: immersiveDive,
          paint: (fc, box, radius, prepared, t) => paintImmersive(fc.ctx, box, radius, d, prepared as ImmersiveArt, fc, diveCamera(t), t),
        }
      : null,
  // an impact card has no words for its effect on it: the page says it
  caption: (d) => ({ kicker: modelOf(d.model) === 'impact' && d.showLabel === false ? '' : d.kicker || MODELS.find((m) => m.id === modelOf(d.model))!.label, line: d.line || (modelOf(d.model) === 'impact' && d.rules) || d.name }),
  async prepare(d): Promise<(Picture | null)[]> {
    const load = async (url: string): Promise<Picture | null> => (url ? loadPicture(url).catch(() => null) : null);
    const model = modelOf(d.model);
    // the layers in order, back to front: only an immersive card has the third
    return Promise.all([load(d.image), ['creature', 'impact', 'immersive'].includes(model) ? load(d.cutout) : null, model === 'immersive' ? load(d.front) : null]);
  },
  draw(fc, d, prep, t) {
    const model = modelOf(d.model);
    const theme = fc.theme;
    const g = fc.ctx;
    g.save();
    // laid out at its own size, whatever canvas it is drawn on
    g.scale(fc.w / W, fc.h / H);
    const [picture, cut, front] = (prep ?? [null, null, null]) as ImmersiveArt;
    DRAW[model]({ g, fc, d, prep: picture, cut, t, base: baseColor(model, d.color, theme, creatureType(d)), border: borderColor(model, d.border) }, front);
    g.restore();
  },
};
