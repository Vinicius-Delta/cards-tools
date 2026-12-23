/**
 * Small pictures of the cards and of the two ends of the deck, for the card list and the new-card
 * gallery. Cards are drawn by the same code as the video, fully revealed.
 */
import { useEffect, useState } from 'react';
import { getCardType } from '../cards';
import { BACK_H, BACK_W, drawBackArt } from '../engine/backs';
import { FACE_H, FACE_W, makeFaceCanvas } from '../engine/faces';
import { typeface, type Fonts } from '../engine/fonts';
import { DARK_SHELL, LIGHT_SHELL } from '../engine/overlay';
import type { DeckSpec, FaceTheme } from '../engine/types';
import { cardSpec, shownCards, toDeckSpec, type Project } from '../project/schema';

const W = 174;
const H = 232;

export interface FaceInput {
  type: string;
  data: Record<string, unknown>;
  theme: FaceTheme;
  fonts: Fonts;
  brand: string;
  index: number;
  total: number;
  /** Width in pixels of the picture (3:4); thumbnail size when absent. */
  width?: number;
}

interface Picture {
  canvas: HTMLCanvasElement;
  url: string;
}

const cache = new Map<string, Promise<Picture>>();
let face: ReturnType<typeof makeFaceCanvas> | null = null;

function small(width = W, height = H): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

async function render(i: FaceInput): Promise<Picture> {
  const type = getCardType(i.type);
  const data = { ...(type.defaults as Record<string, unknown>), ...i.data };
  const prepared = type.prepare ? await type.prepare(data, i.theme) : null;
  // no await from here on: the full-size canvas is shared by every thumbnail
  face ??= makeFaceCanvas();
  face.ctx.reset();
  type.draw({ ctx: face.ctx, w: FACE_W, h: FACE_H, theme: i.theme, type: typeface(i.fonts), brand: i.brand, index: i.index, total: i.total }, data, prepared, type.duration(data));
  const w = i.width ?? W;
  const h = Math.round((w * FACE_H) / FACE_W);
  const out = small(w, h);
  out.ctx.drawImage(face.canvas, 0, 0, w, h);
  return { canvas: out.canvas, url: out.canvas.toDataURL() };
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
function shellOf(spec: DeckSpec) {
  const n = parseInt((spec.background ?? '#e7e4df').slice(1), 16);
  const light = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  return spec.shell ?? (light < 0.45 ? DARK_SHELL : LIGHT_SHELL);
}

function page(spec: DeckSpec): ReturnType<typeof small> {
  const out = small();
  out.ctx.fillStyle = spec.background ?? '#e7e4df';
  out.ctx.fillRect(0, 0, W, H);
  return out;
}

/** The two text lines of an end, as bars: real text would be unreadable at this size. */
function textBars(ctx: CanvasRenderingContext2D, color: string, y: number): void {
  ctx.fillStyle = color;
  for (const [w, at] of [[120, y], [84, y + 18]]) {
    ctx.beginPath();
    ctx.roundRect((W - w) / 2, at, w, 9, 4.5);
    ctx.fill();
  }
}

/** The fanned stack with the headline above it. */
function openingThumb(spec: DeckSpec): string {
  const { canvas, ctx } = page(spec);
  textBars(ctx, shellOf(spec).text, 34);
  for (const [dx, angle] of [[-22, -0.16], [22, 0.16], [0, 0]]) {
    ctx.save();
    ctx.translate(W / 2 + dx, 145);
    ctx.rotate(angle);
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 4;
    ctx.beginPath();
    ctx.roundRect(-42, -56, 84, 112, 9);
    ctx.fillStyle = spec.back.colors[0];
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.clip();
    ctx.translate(-42, -56);
    ctx.scale(84 / BACK_W, 112 / BACK_H);
    drawBackArt(ctx, spec.back);
    ctx.restore();
  }
  return canvas.toDataURL();
}

/** Every card in a grid under the headline. */
function closingThumb(spec: DeckSpec, cards: Picture[]): string {
  const { canvas, ctx } = page(spec);
  textBars(ctx, shellOf(spec).text, 22);
  const cols = 3;
  const rows = Math.max(1, Math.ceil(cards.length / cols));
  const gap = 6;
  const h = Math.min(62, (150 - gap * (rows - 1)) / rows);
  const w = h * 0.75;
  cards.forEach((c, i) => {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, cards.length - row * cols);
    const x = W / 2 - (inRow * w + (inRow - 1) * gap) / 2 + (i % cols) * (w + gap);
    ctx.drawImage(c.canvas, x, 62 + row * (h + gap), w, h);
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
    data: spec.data,
    theme: spec.theme,
    fonts: project.fonts,
    brand: project.header.brand,
    index: at < 0 ? position : at,
    total: at < 0 ? project.cards.length : shown.length,
  };
}

export interface DeckThumbs {
  cards: Record<string, string>;
  opening?: string;
  closing?: string;
}

/** Thumbnails for the card list, refreshed shortly after the project stops changing. */
export function useDeckThumbs(project: Project, urlOf: (asset: string) => string | undefined): DeckThumbs {
  const [thumbs, setThumbs] = useState<DeckThumbs>({ cards: {} });
  useEffect(() => {
    let live = true;
    const handle = window.setTimeout(() => {
      const spec = toDeckSpec(project, urlOf);
      const shown = shownCards(project);
      void Promise.all(project.cards.map((c, i) => faceThumb(cardFace(project, c.id, urlOf, i)))).then((pics) => {
        if (!live) return;
        setThumbs({
          cards: Object.fromEntries(project.cards.map((c, i) => [c.id, pics[i].url])),
          opening: openingThumb(spec),
          closing: closingThumb(spec, pics.filter((_, i) => shown.includes(project.cards[i]))),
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
