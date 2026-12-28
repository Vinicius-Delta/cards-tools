/**
 * Small pictures of the cards and of the two ends of the deck, for the card list and the new-card
 * gallery. Cards are drawn by the same code as the video, fully revealed.
 */
import { useEffect, useState } from 'react';
import { rendererFor } from '../cards';
import { shapeOf } from '../cards/types';
import type { BlockKind } from '../cards/blocks';
import { backSize, drawBackArt } from '../engine/backs';
import { contain } from '../engine/deck';
import { faceSize, makeFaceCanvas } from '../engine/faces';
import { framingOf } from '../cards/framing';
import { frameOf, loadPicture, type Still } from '../cards/picture';
import { loadVideo } from '../cards/video';
import { isVideoName } from '../project/media';
import { Backdrop, ON_DARK, ON_LIGHT } from '../engine/wallpaper';
import { FORMAT_SIZE } from '../engine/types';
import { typeface, type Fonts } from '../engine/fonts';
import { DARK_SHELL, LIGHT_SHELL } from '../engine/overlay';
import { shownClosing } from '../engine/closing';
import { mosaicPick, shownOpening } from '../engine/opening';
import { drawQr, qrModules } from '../engine/qr';
import { comparePanel, MOSAIC_GROW, mosaicBoxes } from '../engine/openingArt';
import type { DeckSpec, FaceTheme, Format } from '../engine/types';
import { cardSpec, shownCards, toDeckSpec, type Project } from '../project/schema';

/** Thumbnail size, for tall and wide videos. */
const SIZES: Record<Format, { w: number; h: number }> = { '9:16': { w: 174, h: 232 }, '16:9': { w: 232, h: 155 }, '4:5': { w: 174, h: 218 } };
const sizeOf = (format: Format | undefined): { w: number; h: number } => SIZES[format ?? '9:16'];

export interface FaceInput {
  type: string;
  blocks?: BlockKind[];
  format: Format;
  data: Record<string, unknown>;
  theme: FaceTheme;
  fonts: Fonts;
  brand: string;
  footer: string;
  index: number;
  total: number;
  /** Width in pixels of the picture (in the card's shape); thumbnail size when absent. */
  width?: number;
  /** A picture to choose by, shown very small (see `FaceContext.icon`). */
  icon?: boolean;
}

interface Picture {
  canvas: HTMLCanvasElement;
  url: string;
  /** A card of its own shape again, by itself: in a wide video it is small on `url`. */
  own?: string;
  /** How much larger than its tile a "Mosaic" draws it: a see-through card. */
  grow?: number;
  /** How much larger `own` is shown for its solid part to be a card's size: a see-through card. */
  zoom?: number;
}

const cache = new Map<string, Promise<Picture>>();
const faces: Partial<Record<Format, ReturnType<typeof makeFaceCanvas>>> = {};

function small(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

async function render(i: FaceInput): Promise<Picture> {
  const type = rendererFor(i);
  const data = { ...(type.defaults as Record<string, unknown>), ...i.data };
  const size = faceSize(i.format);
  const prepared = type.prepare ? await type.prepare(data, i.theme) : null;
  // no await from here on: the full-size canvas is shared by every thumbnail
  const shape = shapeOf(type, data);
  const face = shape ? makeFaceCanvas(i.format, shape) : (faces[i.format] ??= makeFaceCanvas(i.format));
  face.ctx.reset();
  const drawn = shape ?? size;
  type.draw({ ctx: face.ctx, w: drawn.w, h: drawn.h, theme: i.theme, type: typeface(i.fonts), brand: i.brand, footer: i.footer, index: i.index, total: i.total, icon: i.icon }, data, prepared, type.duration(data));
  // the peeling sticker is a separate object in the video: it is not on the picture
  const w = i.width ?? sizeOf(i.format).w;
  const h = Math.round((w * size.h) / size.w);
  const out = small(w, h);
  // a card of its own shape stands whole in the picture, the rest of it see-through
  if (shape) contain(out.ctx, face.canvas, shape.radius, 1);
  else out.ctx.drawImage(face.canvas, 0, 0, w, h);
  let own: string | undefined;
  if (shape) {
    const tall = SIZES['9:16'].h;
    const whole = small(Math.round((tall * shape.w) / shape.h), tall);
    contain(whole.ctx, face.canvas, shape.radius, 1);
    own = whole.canvas.toDataURL();
  }
  return { canvas: out.canvas, url: out.canvas.toDataURL(), own, grow: shape?.body ? MOSAIC_GROW : undefined, zoom: shape?.body ? shape.w / shape.body.w : undefined };
}

export function faceThumb(input: FaceInput): Promise<Picture> {
  const key = JSON.stringify(input);
  let hit = cache.get(key);
  if (!hit) {
    hit = render(input);
    hit.catch(() => cache.delete(key));
    cache.set(key, hit);
    if (cache.size > 120) cache.delete(cache.keys().next().value!);
  }
  return hit;
}

/** Page text colors, by the same rule the deck uses (see engine/deck.ts). */
function shellOf(spec: DeckSpec, wall?: Backdrop | null) {
  if (wall) return wall.light ? ON_LIGHT : ON_DARK;
  const n = parseInt((spec.background ?? '#e7e4df').slice(1), 16);
  const light = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return spec.shell ?? (light < 0.45 ? DARK_SHELL : LIGHT_SHELL);
}

/** `own`: the color an end has of its own, which covers what the page has. */
function page(spec: DeckSpec, wall?: Backdrop | null, k = 0, own?: FaceTheme): ReturnType<typeof small> {
  const { w, h } = sizeOf(spec.format);
  const out = small(w, h);
  out.ctx.fillStyle = spec.background ?? '#e7e4df';
  out.ctx.fillRect(0, 0, w, h);
  if (wall) {
    wall.paint(k);
    out.ctx.drawImage(wall.canvas, 0, 0, out.canvas.width, out.canvas.height);
  }
  if (own) {
    const fill = out.ctx.createLinearGradient(0, 0, 0, h);
    fill.addColorStop(0, own.top);
    fill.addColorStop(1, own.bottom);
    out.ctx.fillStyle = fill;
    out.ctx.fillRect(0, 0, w, h);
  }
  return out;
}

/** The wallpaper as the two ends show it, if there is one whose picture can be read. */
async function backdropOf(spec: DeckSpec): Promise<Backdrop | null> {
  const wall = spec.wallpaper;
  if (!wall) return null;
  const picture = await loadPicture(wall.image).catch(() => null);
  if (!picture) return null;
  const out = new Backdrop(frameOf(picture), framingOf(wall.frame), wall.blur);
  const { width, height } = FORMAT_SIZE[spec.format ?? '9:16'];
  out.resize(width / 4, height / 4);
  return out;
}

/** The two text lines of an end, as bars: real text would be unreadable at this size. Centred, or from `left`. */
function textBars(ctx: CanvasRenderingContext2D, color: string, y: number, left?: number): void {
  ctx.fillStyle = color;
  const scale = left === undefined ? 1 : 0.75;
  for (const [w, at] of [[120 * scale, y], [84 * scale, y + 18]]) {
    ctx.beginPath();
    ctx.roundRect(left ?? (ctx.canvas.width - w) / 2, at, w, 9, 4.5);
    ctx.fill();
  }
}

/** The pictures of a "Full picture" or a "Before / after" opening, still; for a video, its first frame. */
async function coverOf(spec: DeckSpec): Promise<Still[]> {
  const { template, image, before, after } = shownOpening(spec);
  const urls = template === 'picture' ? [image] : template === 'compare' ? [before, after] : [];
  try {
    return await Promise.all(urls.flatMap((url) => (url ? [url] : [])).map(async (url) => (isVideoName(url) ? (await loadVideo(url, 0, 0, 'opening, off screen')).poster : frameOf(await loadPicture(url)))));
  } catch {
    return [];
  }
}

/**
 * The opening in its template, with the headline as bars. `cards`: the pictures of the cards in the
 * video. `upright`: in a wide video, the four of a "Mosaic" drawn standing.
 */
function openingThumb(spec: DeckSpec, wall: Backdrop | null, covers: Still[], cards: Picture[], upright: Picture[]): string {
  const shown = shownOpening(spec);
  const own = shown.template === 'picture' && shown.image ? undefined : shown.color;
  const { canvas, ctx } = page(spec, wall, 0, own);
  const words = own?.ink ?? shellOf(spec, wall).text;
  const wide = spec.format === '16:9';
  const art = backSize(spec.format);
  const [cw, ch] = wide ? [108, 72] : [84, 112];
  const template = shownOpening(spec).template ?? 'stack';
  const cover = covers[0];
  if (template === 'compare') {
    const box = comparePanel(wide ? { x: 100, y: 22, w: 118, h: 96 } : { x: 14, y: 24, w: 146, h: 140 }, covers);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(box.x, box.y, box.w, box.h, 10);
    ctx.clip();
    // half and half, so that both are seen
    covers.forEach((c, i) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(box.x + (i * box.w) / 2, box.y, box.w / 2, box.h);
      ctx.clip();
      const k = Math.min(box.w / c.width, box.h / c.height);
      ctx.drawImage(c, box.x + (box.w - c.width * k) / 2, box.y + (box.h - c.height * k) / 2, c.width * k, c.height * k);
      ctx.restore();
    });
    ctx.restore();
    textBars(ctx, words, wide ? canvas.height / 2 - 13 : canvas.height - 45, 14);
    return canvas.toDataURL();
  }
  if (template === 'mosaic') {
    const faces = upright.length ? upright : mosaicPick(spec.cards).map((i) => cards[i]);
    const full = FORMAT_SIZE[spec.format ?? '9:16'];
    const k = canvas.width / full.width;
    mosaicBoxes(full.width, full.height, faces[0].canvas.width / faces[0].canvas.height).forEach((b, i) => {
      const grow = faces[i].grow ?? 1;
      ctx.drawImage(faces[i].canvas, (b.x - (b.w * (grow - 1)) / 2) * k, (b.y - (b.h * (grow - 1)) / 2) * k, b.w * grow * k, b.h * grow * k);
    });
    textBars(ctx, words, canvas.height - 34, 10);
    return canvas.toDataURL();
  }
  if (template === 'picture') {
    if (cover) {
      const k = Math.max(canvas.width / cover.width, canvas.height / cover.height);
      ctx.drawImage(cover, (canvas.width - cover.width * k) / 2, (canvas.height - cover.height * k) / 2, cover.width * k, cover.height * k);
      const shade = ctx.createLinearGradient(0, canvas.height * 0.4, 0, canvas.height);
      shade.addColorStop(0, 'rgba(6,5,12,0)');
      shade.addColorStop(1, 'rgba(6,5,12,0.85)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    textBars(ctx, cover ? ON_DARK.text : words, canvas.height - 45, 14);
    return canvas.toDataURL();
  }
  if (template === 'big') {
    ctx.fillStyle = words;
    const top = wide ? 48 : 40;
    [140, 118, 92].forEach((w, i) => {
      ctx.beginPath();
      ctx.roundRect(14, top + i * 22, w, 15, 4);
      ctx.fill();
    });
  } else textBars(ctx, words, wide ? canvas.height / 2 - 13 : 34, wide ? 14 : undefined);
  const places =
    template === 'big'
      ? [[canvas.width - 10, canvas.height - 24, -0.34], [canvas.width - (wide ? 34 : 44), canvas.height - (wide ? 2 : 18), -0.14]]
      : (wide ? [[0, -15, 0.06], [0, 15, -0.02], [0, 4, 0]] : [[-22, 0, -0.16], [22, 0, 0.16], [0, 0, 0]]).map(([dx, dy, angle]) => [
          wide ? canvas.width - cw / 2 - 16 + dx : canvas.width / 2 + dx,
          (wide ? canvas.height / 2 : 145) + dy,
          angle,
        ]);
  for (const [x, y, angle] of places) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    ctx.roundRect(-cw / 2, -ch / 2, cw, ch, 9);
    ctx.fillStyle = spec.back.colors[0];
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.clip();
    ctx.translate(-cw / 2, -ch / 2);
    ctx.scale(cw / art.w, ch / art.h);
    drawBackArt(ctx, spec.back, spec.format);
    ctx.restore();
  }
  return canvas.toDataURL();
}

/** The closing in its look: every card in a grid, a contact card, or the points of a recap. */
function closingThumb(spec: DeckSpec, cards: Picture[], wall: Backdrop | null): string {
  const wide = spec.format === '16:9';
  const outro = shownClosing(spec);
  const { canvas, ctx } = page(spec, wall, 1, outro.color);
  textBars(ctx, outro.color?.ink ?? shellOf(spec, wall).text, wide ? 14 : 22);
  if (outro.template === 'contact') {
    const [w, h] = wide ? [84, 84] : [110, 140];
    const [x, y] = [(canvas.width - w) / 2, wide ? 56 : 64];
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    const modules = outro.qr === false ? null : qrModules(outro.url);
    const size = wide ? 64 : 86;
    if (modules) drawQr(ctx, modules, (canvas.width - size) / 2, y + (wide ? 10 : 12), size, '#1f1e1c');
    if (!wide || !modules) textBars(ctx, '#1f1e1c', y + (modules ? size + 22 : h / 2 - 14), x + 10);
    return canvas.toDataURL();
  }
  if (outro.template === 'recap') {
    const points = outro.points ?? [];
    const gap = 6;
    const top = wide ? 50 : 60;
    const w = wide ? (canvas.width - 20 - gap * (points.length - 1)) / points.length : canvas.width - 24;
    const h = wide ? 76 : 44;
    points.forEach((point, i) => {
      const [x, y] = wide ? [10 + i * (w + gap), top] : [12, top + i * (h + gap)];
      const fill = ctx.createLinearGradient(0, y, 0, y + h);
      fill.addColorStop(0, point.theme.top);
      fill.addColorStop(1, point.theme.bottom);
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 8);
      ctx.fill();
      ctx.fillStyle = point.theme.ink;
      ctx.font = '700 22px sans-serif';
      ctx.fillText(String(i + 1), x + 8, y + 28);
    });
    return canvas.toDataURL();
  }
  const cols = 3;
  const rows = Math.max(1, Math.ceil(cards.length / cols));
  const gap = 6;
  const h = Math.min(wide ? 42 : 62, ((wide ? 96 : 150) - gap * (rows - 1)) / rows);
  const w = wide ? h * 1.5 : h * 0.75;
  cards.forEach((c, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, cards.length - row * cols);
    const x = canvas.width / 2 - (inRow * w + (inRow - 1) * gap) / 2 + (i % cols) * (w + gap);
    ctx.drawImage(c.canvas, x, (wide ? 50 : 62) + row * (h + gap), w, h);
  });
  return canvas.toDataURL();
}

/** What to draw for one card: numbered as in the video, or by list position when it is hidden. */
export function cardFace(project: Project, id: string, urlOf: (asset: string) => string | undefined, position: number): FaceInput {
  const card = project.cards[position];
  const spec = cardSpec(project, card, urlOf);
  const shown = shownCards(project);
  const at = shown.findIndex((c) => c.id === id);
  return {
    type: spec.type,
    blocks: spec.blocks,
    format: project.format,
    data: spec.data,
    theme: spec.theme,
    fonts: project.fonts,
    brand: project.header.brand,
    footer: project.header.footer,
    index: at < 0 ? position : at,
    total: at < 0 ? project.cards.length : shown.length,
  };
}

export interface DeckThumbs {
  cards: Record<string, string>;
  /** The cards of a shape of their own, each by itself. */
  own: Record<string, string>;
  /** Those of them with see-through around, and by how much each is shown larger. */
  zoom: Record<string, number>;
  opening?: string;
  closing?: string;
}

/** Thumbnails for the card list, refreshed shortly after the project stops changing. */
export function useDeckThumbs(project: Project, urlOf: (asset: string) => string | undefined): DeckThumbs {
  const [thumbs, setThumbs] = useState<DeckThumbs>({ cards: {}, own: {}, zoom: {} });
  useEffect(() => {
    let live = true;
    const handle = window.setTimeout(() => {
      const spec = toDeckSpec(project, urlOf);
      const shown = shownCards(project);
      // a "Mosaic" shows its four cards standing, so a wide video needs those drawn that way too
      const standing = project.format === '16:9' && shownOpening(spec).template === 'mosaic' ? mosaicPick(spec.cards).map((i) => faceThumb({ ...cardFace(project, shown[i].id, urlOf, project.cards.indexOf(shown[i])), format: '9:16' })) : [];
      void Promise.all([backdropOf(spec), coverOf(spec), Promise.all(standing), ...project.cards.map((c, i) => faceThumb(cardFace(project, c.id, urlOf, i)))]).then((all) => {
        const wall = all[0] as Backdrop | null;
        const covers = all[1] as Still[];
        const upright = all[2] as Picture[];
        const pics = all.slice(3) as Picture[];
        if (!live) return;
        setThumbs({
          cards: Object.fromEntries(project.cards.map((c, i) => [c.id, pics[i].url])),
          own: Object.fromEntries(project.cards.flatMap((c, i) => (pics[i].own ? [[c.id, pics[i].own!]] : []))),
          zoom: Object.fromEntries(project.cards.flatMap((c, i) => (pics[i].zoom ? [[c.id, pics[i].zoom!]] : []))),
          opening: openingThumb(spec, wall, covers, pics.filter((_, i) => shown.includes(project.cards[i])), upright),
          closing: closingThumb(spec, pics.filter((_, i) => shown.includes(project.cards[i])), wall),
        });
      });
    }, 200);
    return () => {
      live = false;
      window.clearTimeout(handle);
    };
  }, [project, urlOf]);
  return thumbs;
}
