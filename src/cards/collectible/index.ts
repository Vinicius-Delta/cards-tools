/**
 * The collectible card: one card that replaces the whole layout, in three kinds (creature, spell,
 * duel), each laid out as the cards of its genre are. Upright, 5:7, in every format. The frames,
 * marks and words are original.
 */
import { clamp01, easeOutCubic } from '../../engine/ease';
import { drawPlaceholder } from '../blocks/image';
import { drawFramed, framingOf } from '../framing';
import { fitText, win } from '../kit';
import { frameOf, loadPicture, type Picture } from '../picture';
import type { CardType, Field, FaceContext } from '../types';
import { alpha, baseColor, BORDER_IDS, borderColor, COLOR_IDS, isDark, mix, modelOf, MODELS, TEMPLATES, TYPES, type Model } from './colors';
import { creatureFont, duelFont, footFont, spellFont, textFont } from './fonts';
import { energy, levelStar, seal, setMark, type IconKind, type SealKind } from './icons';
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
function creature(c: Ground): void {
  const { g, fc, d, t, base, border } = c;
  const a = sway(t);
  const lx = Math.sin(a);
  edge(g, W, H, border);
  fill(g, 48, 48, W - 96, H - 96, down(g, 48, H, [mix(base, '#ffffff', 0.5), mix(base, '#ffffff', 0.78), mix(base, '#ffffff', 0.62)]), 34);
  stock(g, 48, 48, W - 96, H - 96, 11, alpha(mix(base, '#000000', 0.2), 0.08), 'rgba(255,255,255,0.2)', 0);
  keylines(g, W, H, 48, 34, border, COLLECTIBLE_SIZE.radius);

  // the stage tab, over the border
  let nameX = 76;
  if (d.stage) {
    shape(g, [[40, 104], [238, 104], [212, 156], [40, 156]]);
    g.fillStyle = down(g, 104, 156, ['#ffffff', '#b9bcc2', '#e9ebef']);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.45)';
    g.lineWidth = 2;
    g.stroke();
    title(g, d.stage.toUpperCase(), 62, 142, 34, 156, cabin(700, true));
    nameX = 254;
  }

  const A = { x: 72, y: 242, w: 1056, h: 662 };
  art(c, A);
  inlay(g, A, 10, mix(border, '#ffffff', 0.45));

  // the life counts up as the card arrives; the name takes the room it leaves
  const hp = Math.round(num(d.hp, 0, 999) * easeOutCubic(win(t, 0.5, 0.7)));
  g.font = creatureFont(700, 86);
  const full = g.measureText(String(num(d.hp, 0, 999))).width;
  const wide = write(g, String(hp), 994, 162, creatureFont(700, 86), INK, 'right');
  const label = write(g, 'HP', 994 - wide - 10, 160, creatureFont(700, 38), INK, 'right');
  title(g, d.name, nameX, 162, 80, 994 - full - 10 - label - 28 - nameX, cabin(700));
  energy(g, typeOf(creatureType(d)), 1082, 132, 104);

  if (d.species) {
    shape(g, [[150, 920], [1050, 920], [1020, 970], [180, 970]]);
    g.fillStyle = down(g, 920, 970, ['#f6f7f9', '#c3c6cc', '#eef0f3']);
    g.fill();
    lines(g, d.species, { x: 600, y: 956, maxW: 820, maxLines: 1, size: 34, minSize: 22, font: cabin(500, true), color: INK, align: 'center' });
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
    for (let n = 0; n < cost; n++) energy(g, n === 0 ? typeOf(creatureType(d)) : 'colorless', 116 + n * 82, y, 78);
    // the name stays centered, between the cost's marks and the damage
    const right = cost ? 116 + (cost - 1) * 82 + 39 : 80;
    title(g, attack.name, 600, y + 22, 64, Math.min(520, 2 * (600 - right - 20)), cabin(700), INK, 'center');
    lines(g, String(attack.damage ?? ''), { x: 1108, y: y + 22, maxW: 170, maxLines: 1, size: 70, minSize: 36, font: cabin(600), color: INK, align: 'right' });
    lines(g, attack.text, { x: 600, y: y + 82, maxW: 1000, maxLines: 2, size: 42, minSize: 30, font: cabin(500), color: INK, align: 'center', leading: 1.1 });
    g.restore();
  });
  if (attacks.length > 1) {
    g.fillStyle = 'rgba(30,22,14,0.22)';
    g.fillRect(100, 1188, 1000, 3);
  }

  // weakness, resistance, retreat
  g.fillStyle = 'rgba(30,22,14,0.55)';
  g.fillRect(72, 1400, 1056, 3);
  g.fillRect(392, 1412, 3, 62);
  g.fillRect(790, 1412, 3, 62);
  const small = creatureFont(700, 36);
  const value = creatureFont(700, 45);
  // each mark sits after its word
  const weak = Math.max(270, 80 + write(g, 'weakness', 80, 1456, small) + 46);
  energy(g, typeOf(d.weakness), weak, 1444, 68);
  write(g, '×2', weak + 42, 1458, value);
  const resist = Math.max(648, 412 + write(g, 'resistance', 412, 1456, small) + 46);
  energy(g, typeOf(d.resistance), resist, 1444, 68);
  write(g, '−30', resist + 42, 1458, value);
  const retreat = Math.max(964, 814 + write(g, 'retreat', 814, 1456, small) + 46);
  const marks = num(d.retreat, 0, 4);
  const room = marks > 1 ? Math.min(76, (1092 - retreat) / (marks - 1)) : 0;
  for (let n = 0; n < marks; n++) energy(g, 'colorless', retreat + n * room, 1444, marks > 2 ? 52 : 66);

  // illustrator, number and set mark, and the flavor box
  lines(g, d.artist ? `Illus. ${d.artist}` : '', { x: 80, y: 1530, maxW: 390, maxLines: 1, size: 30, minSize: 22, font: cabin(600, true), color: INK });
  const count = write(g, `${fc.index + 1}/${fc.total}`, 80, 1586, creatureFont(700, 36));
  setMark(g, 108 + count, 1574, 24, 'creature');
  if (d.flavor) {
    rounded(g, 500, 1498, 628, 108, 16);
    g.strokeStyle = down(g, 1498, 1606, ['#8d9097', '#e8eaee', '#777a81']);
    g.lineWidth = 5;
    g.stroke();
    const fit = fitText(g, d.flavor, { maxW: 590, maxLines: 2, size: 33, minSize: 24, step: 1, font: cabin(500, true) });
    fit.lines.forEach((line, i) => write(g, line, 814, (fit.lines.length > 1 ? 1544 : 1565) + i * 42, creatureFont(500, fit.size, true), INK, 'center'));
  }
  if (a) glare(g, W, H, lx, 0.16 * Math.abs(Math.sin(a / 2)));
}

// ---- spell ----------------------------------------------------------------------------------------
function spell(c: Ground): void {
  const { g, fc, d, t, base, border } = c;
  edge(g, W, H, border);
  const onEdge = isLight(border) ? INK : '#f3f0ea';
  // the theme's color sinks into shade; a template stays pale
  const dim = TEMPLATES.spell.some((x) => x.id === d.color) ? 0.16 : 1;
  fill(g, 48, 48, 1104, 1516, down(g, 48, 1564, [mix(base, '#ffffff', 0.12), mix(base, '#1c1630', 0.38 * dim), mix(base, '#1c1630', 0.55 * dim)]), 20);
  stock(g, 48, 48, 1104, 1516, 23, 'rgba(12,8,30,0.22)', 'rgba(220,210,255,0.14)', 190);
  rounded(g, 48, 48, 1104, 1516, 20);
  g.strokeStyle = isLight(border) ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.22)';
  g.lineWidth = 3;
  g.stroke();
  rounded(g, 1.5, 1.5, W - 3, H - 3, COLLECTIBLE_SIZE.radius - 2);
  g.strokeStyle = 'rgba(0,0,0,0.55)';
  g.lineWidth = 3;
  g.stroke();

  const bar = (y: number, h: number): void => {
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.5)';
    g.shadowBlur = 10;
    g.shadowOffsetX = 5;
    g.shadowOffsetY = 6;
    fill(g, 78, y, 1044, h, down(g, y, y + h, [mix(base, '#ffffff', 0.86), mix(base, '#ffffff', 0.56), mix(base, '#ffffff', 0.36)]), 30);
    g.restore();
    stock(g, 88, y + 6, 1024, h - 12, y, 'rgba(60,50,90,0.08)', 'rgba(255,255,255,0.3)', 24);
    bevel(g, 78, y, 1044, h, 30, 5);
  };
  bar(78, 108);
  title(g, d.name, 112, 158, 76, 820, alegreya);
  // the cost lights up: a number and the spell's seal
  const lit = win(t, 1.1, 0.4);
  const pop = 1 + 0.25 * Math.sin(Math.PI * lit);
  g.save();
  g.globalAlpha = 0.35 + 0.65 * lit;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.45)';
  g.shadowOffsetX = -4;
  g.shadowOffsetY = 5;
  g.beginPath();
  g.arc(990, 132, 34 * pop, 0, Math.PI * 2);
  g.fillStyle = '#c9c4bd';
  g.fill();
  g.restore();
  write(g, String(num(d.cost, 0, 99)), 990, 149, spellFont(700, 52), INK, 'center');
  seal(g, 1068, 132, 66 * pop, 'circle', 'eclipse');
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
  title(g, d.typeLine, 112, 1009, 52, 890, alegreya);
  setMark(g, 1064, 992, 32, 'spell');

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
  g.save();
  g.globalAlpha = easeOutCubic(win(t, 1.8, 0.6));
  const end = lines(g, d.rules, { x: 142, y: 1146, maxW: 920, maxLines: d.quote ? 4 : 6, size: 62, minSize: 38, font: crimson(), color: INK });
  g.restore();
  if (d.quote) {
    g.save();
    g.globalAlpha = easeOutCubic(win(t, 2.6, 0.6));
    const y = Math.min(end + 20, 1420);
    g.fillStyle = 'rgba(30,22,14,0.3)';
    g.fillRect(190, y - 30, 820, 3);
    lines(g, `“${d.quote}”`, { x: 142, y: y + 46, maxW: 920, maxLines: 2, size: 52, minSize: 32, font: crimson(true), color: INK });
    g.restore();
  }

  write(g, `${fc.index + 1}/${fc.total}`, 80, 1608, footFont(700, 30), onEdge);
  lines(g, fc.brand, { x: 80, y: 1646, maxW: 480, maxLines: 1, size: 28, minSize: 22, font: foot(500), color: onEdge });
  lines(g, d.artist ? `Illus. ${d.artist}` : '', { x: 1120, y: 1608, maxW: 480, maxLines: 1, size: 30, minSize: 22, font: foot(600, true), color: onEdge, align: 'right' });
  lines(g, fc.footer, { x: 1120, y: 1646, maxW: 480, maxLines: 1, size: 28, minSize: 22, font: foot(500), color: onEdge, align: 'right' });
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
  lines(g, `${fc.index + 1}/${fc.total}  ${fc.brand}`, { x: 80, y: 1624, maxW: 640, maxLines: 1, size: 30, minSize: 20, font: crimson(), color: ink });
  lines(g, d.artist ? `Illus. ${d.artist}` : '', { x: 1062, y: 1624, maxW: 340, maxLines: 1, size: 30, minSize: 20, font: crimson(true), color: ink, align: 'right' });
  setMark(g, 1098, 1614, 22, 'duel');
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
  corner: (d) => (modelOf(d.model) === 'duel' ? DUEL_RADIUS : COLLECTIBLE_SIZE.radius),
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
    border: 'auto',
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
    DRAW[model]({ g, fc, d, prep: prep as Picture | null, t, base: baseColor(model, d.color, theme), border: borderColor(model, d.border, theme) });
    g.restore();
  },
};
