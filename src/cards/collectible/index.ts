/**
 * The collectible card: one card that replaces the whole layout, in three kinds (creature, spell,
 * duel), each laid out as the cards of its genre are. Upright, 5:7, in every format. The frames,
 * marks and words are original.
 */
import { luminance } from '../../project/color';
import { clamp01, easeOutCubic } from '../../engine/ease';
import { drawPlaceholder } from '../blocks/image';
import { drawFramed, framingOf } from '../framing';
import { fitText, win } from '../kit';
import { frameOf, loadPicture, type Picture } from '../picture';
import type { CardType, Field, FaceContext } from '../types';
import { alpha, baseColor, BORDER_IDS, borderColor, COLOR_IDS, isDark, mix, modelOf, MODELS, TYPES, type Model } from './colors';
import { badge, type IconKind } from './icons';
import { bevel, down, fill, glare, INK, metal, rounded, shape, stock, write } from './paint';

/** The face in pixels, and the corner radius: a printed card's 5:7. */
export const COLLECTIBLE_SIZE = { w: 1200, h: 1680, radius: 64 };
const { w: W, h: H } = COLLECTIBLE_SIZE;

export interface Attack {
  name: string;
  damage: string;
  cost: number;
  text: string;
}

export interface CollectibleData {
  kicker: string;
  line: string;
  model: string;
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
  weakness: string;
  resistance: string;
  retreat: number;
  flavor: string;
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
}

// ---- motion ---------------------------------------------------------------------------------------
/** When the creature card starts to sway, and for how long: it ends flat. */
const SWAY_AT = 2.1;
const SWAY = 2.5;
const FLIP_AT = 0.5;
const FLIP = 0.6;
const SPELL_BOB = 1.7;
const DURATION: Record<Model, number> = { creature: SWAY_AT + SWAY, spell: 2 * SPELL_BOB, duel: 2.4 };

/** How far into its one sway the creature card is, as an angle; 0 before and after. */
const sway = (t: number): number => (t <= SWAY_AT || t >= SWAY_AT + SWAY ? 0 : (2 * Math.PI * (t - SWAY_AT)) / SWAY);

export function motionOf(model: Model, t: number): { turn: number; rx: number; ry: number; dy: number; s: number } {
  const still = { turn: 0, rx: 0, ry: 0, dy: 0, s: 1 };
  if (model === 'creature') {
    const a = sway(t);
    return { ...still, ry: Math.sin(a) * 0.24, rx: -Math.sin(2 * a) * 0.07 };
  }
  if (model === 'spell') return t <= 0 || t >= DURATION.spell ? still : { ...still, dy: Math.sin((2 * Math.PI * t) / SPELL_BOB) * 0.06 };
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
  t: number;
  /** The card's color and its border's. */
  base: string;
  border: string;
}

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
function title(g: CanvasRenderingContext2D, fc: FaceContext, value: string, x: number, y: number, px: number, room: number, color: string, align: CanvasTextAlign = 'left'): void {
  const fit = fitText(g, value, { maxW: room, maxLines: 1, size: px, minSize: 36, step: 2, font: (s) => fc.type.title(700, s) });
  write(g, fit.lines[0] ?? '', x, y, fc.type.title(700, fit.size), color, align);
}

/** Lines of text from `y` down, smaller when they need more than `maxLines`; returns where they end. */
function lines(
  g: CanvasRenderingContext2D,
  value: string,
  o: { x: number; y: number; maxW: number; maxLines: number; size: number; minSize: number; font: (s: number) => string; color?: string; align?: CanvasTextAlign; leading?: number },
): number {
  if (!value) return o.y;
  const fit = fitText(g, value, { maxW: o.maxW, maxLines: o.maxLines, size: o.size, minSize: o.minSize, step: 2, font: o.font });
  const step = Math.round(fit.size * (o.leading ?? 1.3));
  fit.lines.forEach((line, i) => write(g, line, o.x, o.y + i * step, o.font(fit.size), o.color, o.align));
  return o.y + fit.lines.length * step;
}

const typeOf = (id: string): (typeof TYPES)[number] => TYPES.find((t) => t.id === id) ?? TYPES[1];

function typeBadge(g: CanvasRenderingContext2D, x: number, y: number, r: number, id: string): void {
  const type = typeOf(id);
  badge(g, x, y, r, type.id, type.color, type.ink);
}

/** A cost anything pays. */
const anyBadge = (g: CanvasRenderingContext2D, x: number, y: number, r: number): void => badge(g, x, y, r, 'colorless', '#e8e6e1', '#1f1d22');

/** A picked template shows its own type's mark; with the theme's color, the one chosen for it. */
export const creatureType = (d: Pick<CollectibleData, 'color' | 'type'>): string => (TYPES.some((t) => t.id === d.color) ? d.color : d.type);

const num = (v: unknown, least: number, most: number): number => Math.min(most, Math.max(least, Math.round(Number(v) || 0)));

// ---- creature -------------------------------------------------------------------------------------
function creature(c: Ground): void {
  const { g, fc, d, t, base, border } = c;
  const a = sway(t);
  const lx = Math.sin(a);
  fill(g, 0, 0, W, H, metal(g, border, W, H, lx));
  const inner = { x: 46, y: 46, w: W - 92, h: H - 92 };
  fill(g, inner.x, inner.y, inner.w, inner.h, down(g, 46, H, [mix(base, '#ffffff', 0.55), mix(base, '#ffffff', 0.8), mix(base, '#ffffff', 0.65)]), 34);
  stock(g, inner.x, inner.y, inner.w, inner.h, 11, mix(base, '#ffffff', 0.4), 0.09, 90);
  bevel(g, inner.x, inner.y, inner.w, inner.h, 34, 6, false);

  if (d.stage) {
    shape(g, [[62, 62], [262, 62], [236, 108], [62, 108]]);
    g.fillStyle = down(g, 62, 108, ['#ffffff', '#b9bcc2', '#e9ebef']);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.lineWidth = 2;
    g.stroke();
    title(g, fc, d.stage.toUpperCase(), 80, 96, 30, 150, INK);
  }

  const A = { x: 72, y: 214, w: 1056, h: 690 };
  art(c, A);
  g.strokeStyle = metal(g, border, W, H, lx);
  g.lineWidth = 12;
  g.strokeRect(A.x - 6, A.y - 6, A.w + 12, A.h + 12);
  bevel(g, A.x - 12, A.y - 12, A.w + 24, A.h + 24, 4, 3);
  bevel(g, A.x, A.y, A.w, A.h, 2, 4, false);

  title(g, fc, d.name, 72, 184, 80, 620, INK);
  // the life counts up as the card arrives
  const hp = Math.round(num(d.hp, 0, 999) * easeOutCubic(win(t, 0.5, 0.7)));
  const wide = write(g, String(hp), 1018, 184, fc.type.title(700, 82), INK, 'right');
  write(g, 'HP', 1018 - wide - 12, 180, fc.type.body(700, 36), INK, 'right');
  typeBadge(g, 1080, 154, 50, creatureType(d));

  if (d.species) {
    shape(g, [[150, 920], [1050, 920], [1020, 970], [180, 970]]);
    g.fillStyle = down(g, 920, 970, ['#f6f7f9', '#c3c6cc', '#eef0f3']);
    g.fill();
    lines(g, d.species, { x: 600, y: 956, maxW: 820, maxLines: 1, size: 32, minSize: 22, font: (s) => fc.type.body(500, s), color: INK, align: 'center' });
  }

  const attacks = [d.attack1, d.attack2].filter((x) => x?.name);
  attacks.forEach((attack, i) => {
    const y = 1064 + i * 198;
    const k = easeOutCubic(win(t, 1.2 + i * 0.4, 0.45));
    if (k <= 0) return;
    g.save();
    g.globalAlpha = k;
    g.translate((1 - k) * 60, 0);
    const cost = num(attack.cost, 0, 4);
    for (let n = 0; n < cost; n++) {
      // two to a row, so that four leave the name its room
      const x = 112 + n * 58;
      if (n === 0) typeBadge(g, x, y, 30, creatureType(d));
      else anyBadge(g, x, y, 30);
    }
    title(g, fc, attack.name, 620, y + 21, 60, 430, INK, 'center');
    lines(g, String(attack.damage ?? ''), { x: 1108, y: y + 22, maxW: 170, maxLines: 1, size: 66, minSize: 36, font: (s) => fc.type.title(700, s), color: INK, align: 'right' });
    lines(g, attack.text, { x: 600, y: y + 84, maxW: 1000, maxLines: 2, size: 40, minSize: 30, font: (s) => fc.type.body(500, s), color: INK, align: 'center', leading: 1.15 });
    g.restore();
  });
  if (attacks.length > 1) {
    g.fillStyle = 'rgba(30,22,14,0.22)';
    g.fillRect(100, 1198, 1000, 3);
  }

  // weakness, resistance, retreat
  g.fillStyle = 'rgba(30,22,14,0.55)';
  g.fillRect(72, 1400, 1056, 3);
  g.fillRect(392, 1412, 3, 62);
  g.fillRect(790, 1412, 3, 62);
  const label = fc.type.body(700, 32);
  const value = fc.type.title(700, 40);
  write(g, 'weakness', 80, 1455, label);
  typeBadge(g, 276, 1444, 28, d.weakness);
  write(g, '×2', 314, 1458, value);
  write(g, 'resistance', 412, 1455, label);
  typeBadge(g, 648, 1444, 28, d.resistance);
  write(g, '−30', 686, 1458, value);
  write(g, 'retreat', 814, 1455, label);
  for (let n = 0; n < num(d.retreat, 0, 4); n++) anyBadge(g, 962 + n * 50, 1444, 23);

  // illustrator, number, and the flavor box
  lines(g, d.artist ? `Illus. ${d.artist}` : '', { x: 80, y: 1532, maxW: 390, maxLines: 1, size: 28, minSize: 22, font: (s) => fc.type.body(600, s), color: INK });
  write(g, `${fc.index + 1}/${fc.total}`, 80, 1586, fc.type.body(700, 34));
  if (d.flavor) {
    rounded(g, 500, 1498, 628, 108, 16);
    g.strokeStyle = down(g, 1498, 1606, ['#8d9097', '#e8eaee', '#777a81']);
    g.lineWidth = 5;
    g.stroke();
    const fit = fitText(g, d.flavor, { maxW: 590, maxLines: 2, size: 31, minSize: 24, step: 1, font: (s) => fc.type.body(500, s) });
    fit.lines.forEach((line, i) => write(g, line, 814, (fit.lines.length > 1 ? 1544 : 1565) + i * 40, fc.type.body(500, fit.size), INK, 'center'));
  }
  bevel(g, 3, 3, W - 6, H - 6, 62, 6);
  if (a) glare(g, W, H, lx, 0.16 * Math.abs(Math.sin(a / 2)));
}

// ---- spell ----------------------------------------------------------------------------------------
const SPELL_MARK: Record<string, IconKind> = { white: 'light', blue: 'water', black: 'darkness', red: 'fire', green: 'grass' };

function spell(c: Ground): void {
  const { g, fc, d, t, base, border } = c;
  fill(g, 0, 0, W, H, metal(g, border, W, H, 0));
  const edge = isDark(border) ? '#f3f0ea' : INK;
  const low = mix(base, '#1c1630', isDark(base) ? 0.45 : 0.22);
  fill(g, 56, 56, 1088, 1508, down(g, 56, 1564, [mix(base, '#ffffff', 0.12), base, low]), 20);
  stock(g, 56, 56, 1088, 1508, 23, base, 0.12, 190);
  bevel(g, 56, 56, 1088, 1508, 20, 6);

  const bar = (y: number, h: number): void => {
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.45)';
    g.shadowBlur = 10;
    g.shadowOffsetX = 5;
    g.shadowOffsetY = 6;
    fill(g, 78, y, 1044, h, down(g, y, y + h, [mix(base, '#ffffff', 0.9), mix(base, '#ffffff', 0.72), mix(base, '#ffffff', 0.58)]), 30);
    g.restore();
    bevel(g, 78, y, 1044, h, 30, 5);
  };
  bar(78, 108);
  title(g, fc, d.name, 112, 157, 68, 720, INK);
  // the cost lights up: a number, and the mark of the card's color
  const lit = win(t, 1.1, 0.4);
  const pop = 1 + 0.25 * Math.sin(Math.PI * lit);
  g.save();
  g.globalAlpha = 0.35 + 0.65 * lit;
  g.beginPath();
  g.arc(984, 132, 36 * pop, 0, Math.PI * 2);
  g.fillStyle = '#d5d1ca';
  g.fill();
  g.strokeStyle = 'rgba(16,14,20,0.75)';
  g.lineWidth = 3;
  g.stroke();
  write(g, String(num(d.cost, 0, 99)), 984, 148, fc.type.title(700, 46), INK, 'center');
  const template = SPELL_MARK[d.color];
  badge(g, 1064, 132, 36 * pop, template ?? 'colorless', template ? base : mix(border, '#ffffff', 0.35), INK);
  g.restore();

  const A = { x: 100, y: 200, w: 1000, h: 730 };
  art(c, A);
  // the mist opens on the picture
  const mist = 1 - easeOutCubic(win(t, 0.2, 0.9));
  if (mist > 0) {
    const veil = g.createRadialGradient(600, 565, 0, 600, 565, 660);
    const inner = 1 - mist;
    veil.addColorStop(Math.min(0.9, inner * 0.9), alpha(mix(base, '#ffffff', 0.4), inner > 0 ? 0 : mist));
    veil.addColorStop(1, alpha(mix(base, '#ffffff', 0.4), mist));
    g.fillStyle = veil;
    g.fillRect(A.x, A.y, A.w, A.h);
  }
  g.strokeStyle = '#141116';
  g.lineWidth = 8;
  g.strokeRect(A.x - 4, A.y - 4, A.w + 8, A.h + 8);
  bevel(g, A.x - 12, A.y - 12, A.w + 24, A.h + 24, 2, 5);
  // then its edges light
  const glow = Math.sin(Math.PI * win(t, 0.8, 1));
  if (glow > 0) {
    g.save();
    g.shadowColor = '#fff6d8';
    g.shadowBlur = 40;
    g.strokeStyle = alpha('#fff6d8', glow);
    g.lineWidth = 10;
    g.strokeRect(A.x - 4, A.y - 4, A.w + 8, A.h + 8);
    g.restore();
  }

  bar(944, 96);
  title(g, fc, d.typeLine, 112, 1009, 48, 960, INK);

  fill(g, 100, 1056, 1000, 486, down(g, 1056, 1542, ['#f6f2ea', '#e8e1d4']), 4);
  stock(g, 100, 1056, 1000, 486, 31, '#8a735c', 0.07, 70);
  g.strokeStyle = '#141116';
  g.lineWidth = 6;
  g.strokeRect(100, 1056, 1000, 486);
  g.save();
  g.globalAlpha = easeOutCubic(win(t, 1.8, 0.6));
  const end = lines(g, d.rules, { x: 142, y: 1146, maxW: 920, maxLines: d.quote ? 4 : 6, size: 56, minSize: 36, font: (s) => fc.type.body(500, s), color: INK });
  g.restore();
  if (d.quote) {
    g.save();
    g.globalAlpha = easeOutCubic(win(t, 2.6, 0.6));
    const y = Math.min(end + 18, 1420);
    g.fillStyle = 'rgba(30,22,14,0.3)';
    g.fillRect(190, y - 34, 820, 3);
    lines(g, `“${d.quote}”`, { x: 142, y: y + 34, maxW: 920, maxLines: 2, size: 44, minSize: 30, font: (s) => `italic ${fc.type.body(500, s)}`, color: INK });
    g.restore();
  }

  write(g, `${fc.index + 1}/${fc.total}`, 80, 1610, fc.type.body(700, 30), edge);
  lines(g, fc.brand, { x: 80, y: 1648, maxW: 480, maxLines: 1, size: 28, minSize: 22, font: (s) => fc.type.body(500, s), color: edge });
  lines(g, d.artist ? `Illus. ${d.artist}` : '', { x: 1120, y: 1610, maxW: 480, maxLines: 1, size: 30, minSize: 22, font: (s) => fc.type.body(600, s), color: edge, align: 'right' });
  lines(g, fc.footer, { x: 1120, y: 1648, maxW: 480, maxLines: 1, size: 28, minSize: 22, font: (s) => fc.type.body(500, s), color: edge, align: 'right' });
}

// ---- duel -----------------------------------------------------------------------------------------
const ATTRIBUTES: Record<string, { ground: string; ink: string }> = {
  light: { ground: '#f4d54a', ink: '#231c05' },
  darkness: { ground: '#4a2f68', ink: '#ffffff' },
  earth: { ground: '#8a6a43', ink: '#ffffff' },
  water: { ground: '#2f86cf', ink: '#ffffff' },
  fire: { ground: '#d9472f', ink: '#ffffff' },
  wind: { ground: '#3f9a63', ink: '#ffffff' },
};
export const ATTRIBUTE_IDS = Object.keys(ATTRIBUTES);

function duel(c: Ground): void {
  const { g, fc, d, t, base, border } = c;
  const ink = luminance(base) < 0.18 ? '#f6f2ea' : INK;
  fill(g, 0, 0, W, H, metal(g, border, W, H, 0));
  fill(g, 30, 30, W - 60, H - 60, down(g, 30, H, [mix(base, '#ffffff', 0.18), base, mix(base, '#000000', 0.16)]), 34);
  stock(g, 30, 30, W - 60, H - 60, 47, base, 0.13, 170);
  bevel(g, 30, 30, W - 60, H - 60, 34, 9);

  // the name plate, with the attribute
  bevel(g, 64, 64, 1072, 134, 4, 9);
  bevel(g, 74, 74, 1052, 114, 2, 3, false);
  title(g, fc, d.name.toUpperCase(), 100, 156, 66, 860, ink);
  const attribute = ATTRIBUTES[d.attribute] ? d.attribute : 'earth';
  badge(g, 1062, 131, 52, attribute as IconKind, ATTRIBUTES[attribute].ground, ATTRIBUTES[attribute].ink);

  // the level lights one star at a time
  const level = num(d.level, 0, 8);
  for (let i = 0; i < level; i++) {
    const k = win(t, 1.1 + (i * 0.6) / Math.max(1, level), 0.2);
    if (k <= 0) continue;
    g.save();
    g.globalAlpha = k;
    badge(g, 1094 - i * 78, 250, 34 * (1 + 0.3 * Math.sin(Math.PI * k)), 'colorless', '#c8361c', '#ffe27a');
    g.restore();
  }

  const A = { x: 138, y: 308, w: 924, h: 924 };
  art(c, A);
  g.strokeStyle = down(g, 290, 1250, ['#f7efe0', '#8a7a68', '#e9ddc6', '#5f5246']);
  g.lineWidth = 22;
  g.strokeRect(A.x - 11, A.y - 11, A.w + 22, A.h + 22);
  bevel(g, A.x - 22, A.y - 22, A.w + 44, A.h + 44, 2, 5);
  bevel(g, A.x, A.y, A.w, A.h, 1, 5, false);

  lines(g, d.code, { x: 1062, y: 1280, maxW: 600, maxLines: 1, size: 28, minSize: 20, font: (s) => fc.type.body(600, s), color: ink, align: 'right' });

  fill(g, 74, 1298, 1052, 290, down(g, 1298, 1588, ['#f7ead2', '#efdcba']), 3);
  stock(g, 74, 1298, 1052, 290, 61, '#8a5a2c', 0.08, 40);
  g.strokeStyle = mix(base, '#000000', 0.45);
  g.lineWidth = 8;
  g.strokeRect(74, 1298, 1052, 290);
  lines(g, d.tags, { x: 100, y: 1348, maxW: 1000, maxLines: 1, size: 36, minSize: 24, font: (s) => fc.type.body(700, s), color: INK });
  lines(g, d.text, { x: 100, y: 1400, maxW: 1000, maxLines: 2, size: 40, minSize: 28, font: (s) => fc.type.body(500, s), color: INK });
  g.fillStyle = INK;
  g.fillRect(100, 1514, 1000, 3);
  const count = easeOutCubic(win(t, 1.2, 1));
  write(g, `ATK/${Math.round(num(d.atk, 0, 9999) * count)}   DEF/${Math.round(num(d.def, 0, 9999) * count)}`, 1098, 1566, fc.type.title(700, 46), INK, 'right');
  // the foot sits on the card's color
  lines(g, `${fc.index + 1}/${fc.total}  ${fc.brand}`, { x: 80, y: 1634, maxW: 700, maxLines: 1, size: 28, minSize: 20, font: (s) => fc.type.body(600, s), color: ink });
  lines(g, d.artist ? `Illus. ${d.artist}` : '', { x: 1120, y: 1634, maxW: 380, maxLines: 1, size: 28, minSize: 20, font: (s) => fc.type.body(600, s), color: ink, align: 'right' });
}

const DRAW: Record<Model, (c: Ground) => void> = { creature, spell, duel };

// ---- the card type --------------------------------------------------------------------------------
const of = (model: Model) => (d: Record<string, unknown>): boolean => modelOf(d.model) === model;
const [isCreature, isSpell, isDuel] = [of('creature'), of('spell'), of('duel')];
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
  fields: [
    // picked with pictures, above the form
    { key: 'model', label: 'Kind', kind: 'select', options: MODELS.map((m) => m.id), optionLabels: MODELS.map((m) => m.label), hint: 'Each kind reads its own fields. Creature: type, stage, hp, species, attack1, attack2, weakness, resistance, retreat, flavor. Spell: cost, typeLine, rules, quote. Duel: attribute, level, tags, text, atk, def, code.', showIf: () => false },
    { key: 'image', label: 'Art', kind: 'image' },
    { key: 'name', label: 'Name', kind: 'text' },
    { key: 'color', label: 'Card color', kind: 'select', options: COLOR_IDS, swatches: 'card' },
    { key: 'border', label: 'Border', kind: 'select', options: BORDER_IDS, swatches: 'border' },

    { ...typeSelect('type', 'Type', (d) => isCreature(d) && !TYPES.some((x) => x.id === d.color)) },
    { key: 'stage', label: 'Stage tab', kind: 'text', showIf: isCreature },
    { key: 'hp', label: 'HP', kind: 'number', min: 0, max: 999, showIf: isCreature },
    { key: 'species', label: 'Line under the art', kind: 'text', showIf: isCreature },
    attackFields('attack1', 'First attack'),
    attackFields('attack2', 'Second attack'),
    typeSelect('weakness', 'Weakness', isCreature),
    typeSelect('resistance', 'Resistance', isCreature),
    { key: 'retreat', label: 'Retreat cost', kind: 'number', min: 0, max: 4, showIf: isCreature },
    { key: 'flavor', label: 'Flavor note', kind: 'multiline', showIf: isCreature },

    { key: 'cost', label: 'Cost', kind: 'number', min: 0, max: 99, showIf: isSpell },
    { key: 'typeLine', label: 'Type line', kind: 'text', showIf: isSpell },
    { key: 'rules', label: 'Effect', kind: 'multiline', showIf: isSpell },
    { key: 'quote', label: 'Quote', kind: 'multiline', showIf: isSpell },

    { key: 'attribute', label: 'Attribute', kind: 'select', options: ATTRIBUTE_IDS, optionLabels: ['Light', 'Dark', 'Earth', 'Water', 'Fire', 'Wind'], showIf: isDuel },
    { key: 'level', label: 'Level', kind: 'number', min: 0, max: 8, showIf: isDuel },
    { key: 'tags', label: 'Tags', kind: 'text', showIf: isDuel },
    { key: 'text', label: 'Description', kind: 'multiline', showIf: isDuel },
    { key: 'atk', label: 'Attack', kind: 'number', min: 0, max: 9999, showIf: isDuel },
    { key: 'def', label: 'Defense', kind: 'number', min: 0, max: 9999, showIf: isDuel },
    { key: 'code', label: 'Set code', kind: 'text', showIf: isDuel },

    { key: 'artist', label: 'Illustrator', kind: 'text' },
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: {
    kicker: '',
    line: '',
    model: 'creature',
    image: '',
    name: 'Render Fox',
    color: 'theme',
    border: 'theme',
    artist: '',
    type: 'fire',
    stage: 'Basic',
    hp: 90,
    species: 'No. 001  ·  Tool  ·  0.4 m  ·  6 KB',
    attack1: { name: 'Batch export', damage: '40', cost: 2, text: 'Renders every format at once.' },
    attack2: { name: '4:5 crop', damage: '60', cost: 3, text: 'Frames the subject by itself.' },
    weakness: 'water',
    resistance: 'grass',
    retreat: 2,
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
  },
  duration: (d) => DURATION[modelOf(d.model)],
  motion: (d, t) => motionOf(modelOf(d.model), t),
  caption: (d) => ({ kicker: d.kicker || MODELS.find((m) => m.id === modelOf(d.model))!.label, line: d.line || d.name }),
  async prepare(d): Promise<Picture | null> {
    return d.image ? loadPicture(d.image).catch(() => null) : null;
  },
  draw(fc, d, prep, t) {
    const model = modelOf(d.model);
    const theme = fc.theme;
    const g = fc.ctx;
    g.save();
    // laid out at its own size, whatever canvas it is drawn on
    g.scale(fc.w / W, fc.h / H);
    DRAW[model]({ g, fc, d, prep: prep as Picture | null, t, base: baseColor(model, d.color, theme), border: borderColor(d.border, theme) });
    g.restore();
  },
};
