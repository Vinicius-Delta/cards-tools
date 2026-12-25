import { fromOklch, toOklch } from '../../project/color';
import { PAD, easeOutCubic, fitText, roundRect, textOnCircle, win } from '../kit';
import type { Typeface } from '../../engine/fonts';
import type { FaceTheme } from '../../engine/types';
import type { Box, LargeBlock } from './types';

const R = 340;
/** Side of the sticker that covers the badge. */
const STICKER = 744;

/** Center and scale of the badge in its area: full size wherever it fits. */
function place(box: Box): { cx: number; cy: number; s: number } {
  const s = Math.min(1, box.w / STICKER, box.h / STICKER);
  // in a column of its own it sits in the middle; below the text it hangs from the top of its area
  const cy = box.x > PAD ? box.y + box.h / 2 : box.y + (STICKER / 2) * s;
  return { cx: box.x + box.w / 2, cy, s };
}

export function badgeStickerRect(box: Box): { x: number; y: number; w: number; h: number } {
  const { cx, cy, s } = place(box);
  const side = Math.round(STICKER * s);
  return { x: Math.round(cx - side / 2), y: Math.round(cy - side / 2), w: side, h: side };
}


/** The hologram's colors: the theme's own color, a tone right next to it and silver. */
function holo(theme: FaceTheme): { stops: string[]; ink: string } {
  const own = theme.holo ?? { color: theme.bottom, ink: '#1f1b33' };
  const color = toOklch(own.color);
  const dark = toOklch(theme.top).l < 0.5;
  const chroma = Math.min(color.c, 0.13);
  const main = fromOklch(dark ? 0.74 : 0.77, chroma, color.h);
  const near = fromOklch(dark ? 0.83 : 0.86, chroma * 0.75, color.h + (10 * Math.PI) / 180);
  const silver = fromOklch(0.94, 0.02, color.h);
  // a solid color (Swiss red) keeps its strength, with only a little shine
  const stops = own.solid
    ? [0.64, 0.8, 0.68, 0.64, 0.8, 0.68, 0.64].map((l) => fromOklch(l, l > 0.75 ? 0.11 : 0.2, color.h))
    : [main, silver, near, main, silver, near, main];
  return { stops, ink: own.ink };
}

/** Iridescent colors around a point, turned by `phase`. */
function foil(ctx: CanvasRenderingContext2D, x: number, y: number, phase: number, stops: string[]): CanvasGradient {
  const g = ctx.createConicGradient(phase, x, y);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}

/** A band of light crossing a disc of radius r; k runs 0..1 from one side to the other. */
function sweep(ctx: CanvasRenderingContext2D, r: number, k: number, strength: number): void {
  const at = -r * 2 + k * r * 4;
  const g = ctx.createLinearGradient(at - 150, at - 150, at + 150, at + 150);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, `rgba(255,255,255,${strength})`);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-r, -r, r * 2, r * 2);
}

function sealPath(ctx: CanvasRenderingContext2D, r: number, teeth: number): void {
  ctx.beginPath();
  for (let i = 0; i <= teeth * 8; i++) {
    const a = (i / (teeth * 8)) * Math.PI * 2;
    const rr = r + Math.cos(a * teeth) * 9;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}

function spark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

export const badgeSticker = {
  radius: 76,
  start: 0.5,
  duration: 1.7,
  draw(ctx: CanvasRenderingContext2D, side: number, _h: number, d: any, theme: FaceTheme, type: Typeface): void {
    const w = STICKER;
    const h = STICKER;
    ctx.scale(side / STICKER, side / STICKER);
    const { stops, ink } = holo(theme);
    ctx.save();
    roundRect(ctx, 0, 0, w, h, 76);
    ctx.clip();
    ctx.fillStyle = foil(ctx, w * 0.3, h * 0.25, 0.6, stops);
    ctx.fillRect(0, 0, w, h);
    // brushed silver over the colors, then fine diagonal lines
    ctx.fillStyle = 'rgba(236,238,242,0.22)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 3;
    for (let x = -h; x < w; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + h, 0);
      ctx.stroke();
    }
    const band = ctx.createLinearGradient(0, 0, w, h);
    band.addColorStop(0.3, 'rgba(255,255,255,0)');
    band.addColorStop(0.44, 'rgba(255,255,255,0.75)');
    band.addColorStop(0.55, 'rgba(255,255,255,0)');
    ctx.fillStyle = band;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
    ctx.lineWidth = 6;
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    roundRect(ctx, 24, 24, w - 48, h - 48, 58);
    ctx.stroke();
    ctx.fillStyle = ink;
    ctx.textAlign = 'center';
    ctx.font = type.display(400, 360);
    ctx.fillText(d.peelGlyph, w / 2, h / 2 + 120);
    spark(ctx, w * 0.2, h * 0.22, 40, 'rgba(255,255,255,0.95)');
    spark(ctx, w * 0.8, h * 0.68, 28, 'rgba(255,255,255,0.95)');
    ctx.fillStyle = ink;
    ctx.font = type.body(700, 34);
    ctx.letterSpacing = '8px';
    ctx.fillText(d.peelHint.toUpperCase(), w / 2, h - 92);
  },
};

/**
 * A circular badge hidden under a paper sticker. The sticker is a real 3D mesh (see
 * `engine/sticker.ts`) that curls away corner-first; this draws the face beneath it.
 */
export const badge: LargeBlock = {
  kind: 'badge',
  label: 'Badge',
  large: true,
  fields: [
    { key: 'label', label: 'Big word', kind: 'text' },
    { key: 'ring', label: 'Around it', kind: 'text' },
    { key: 'sub', label: 'Below it', kind: 'text' },
    { key: 'peelGlyph', label: 'Symbol', kind: 'text', section: 'Sticker that peels off' },
    { key: 'peelHint', label: 'Hint', kind: 'text' },
  ],
  defaults: { label: 'RARE', ring: 'ONE IN SIXTEEN', sub: '', peelGlyph: '?', peelHint: 'PEEL ME' },
  // long enough for the sparks and for the light to cross twice
  duration: () => 3.6,
  top: (_d, landscape) => (landscape ? 170 : 588),
  lowest: (_d, card) => card.h - 150 - Math.round(STICKER * Math.min(1, (card.w - PAD * 2) / STICKER)),
  draw(fc, d, _prep, t, box) {
    const { ctx, theme } = fc;
    const settle = easeOutCubic(win(t, 0.5, 1.4));
    const sc = 0.9 + 0.1 * settle;
    const spin = 0.55 * easeOutCubic(win(t, 1.4, 1.3));
    const phase = -1.2 + t * 1.1;
    const at = place(box);
    const { stops, ink } = holo(theme);
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    ctx.translate(at.cx, at.cy);
    ctx.scale(sc * at.s, sc * at.s);

    ctx.save();
    ctx.shadowColor = 'rgba(20,10,50,0.35)';
    ctx.shadowBlur = 60;
    ctx.shadowOffsetY = 28;
    sealPath(ctx, R, 44);
    ctx.fillStyle = foil(ctx, 0, 0, phase, stops);
    ctx.fill();
    ctx.restore();

    ctx.save();
    sealPath(ctx, R, 44);
    ctx.clip();
    sweep(ctx, R + 10, (t * 0.55) % 1.4, 0.9);
    ctx.restore();

    // dark band that carries the rim text, between two bright edges
    ctx.beginPath();
    ctx.arc(0, 0, R - 22, 0, Math.PI * 2);
    ctx.arc(0, 0, R - 92, 0, Math.PI * 2, true);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    for (const r of [R - 22, R - 92]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // center disc: foil turning the other way, with engraved rings
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R - 94, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = foil(ctx, -60, -90, -phase * 1.3, stops);
    ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    for (let r = 14; r < R - 94; r += 14) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    sweep(ctx, R, ((t * 0.55) + 0.25) % 1.4, 0.85);
    ctx.restore();

    ctx.fillStyle = '#ffffff';
    const rr = R - 70;
    const circ = 2 * Math.PI * rr;
    ctx.letterSpacing = '0px';
    let ringSize = 40;
    // one repeat of the rim text (plus separator) must fit the circle: shrink the font, then trim
    let ringText = d.ring.toUpperCase();
    const unitOf = (): number => {
      ctx.font = fc.type.body(700, ringSize);
      const one = `${ringText}  ✦  `;
      return ctx.measureText(one).width + 6 * [...one].length;
    };
    while (unitOf() > circ && ringSize > 26) ringSize -= 2;
    while (unitOf() > circ && [...ringText].length > 1) ringText = [...ringText].slice(0, -1).join('');
    const unit = `${ringText}  ✦  `;
    const reps = Math.max(1, Math.floor(circ / unitOf()));
    const text = unit.repeat(reps);
    const natural = [...text].reduce((a, c) => a + ctx.measureText(c).width, 0);
    textOnCircle(ctx, text, 0, 0, rr, -Math.PI / 2 + spin, (circ - natural) / [...text].length);

    ctx.textAlign = 'center';
    let size = 220;
    ctx.font = fc.type.display(400, size);
    const maxW = (R - 94) * 1.6;
    while (ctx.measureText(d.label).width > maxW && size > 60) {
      size -= 8;
      ctx.font = fc.type.display(400, size);
    }
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(d.label, 3, size * 0.3 + 5);
    ctx.fillStyle = ink;
    ctx.fillText(d.label, 0, size * 0.3);

    // sparks that pop once the sticker is gone
    [[-330, -280, 46, 1.7], [350, -190, 30, 2.0], [300, 300, 40, 2.3], [-360, 210, 24, 2.6]].forEach(([x, y, r, start]) => {
      const p = win(t, start, 0.5);
      if (p <= 0) return;
      const pulse = 1 + 0.18 * Math.sin((t - start) * 4);
      spark(ctx, x, y, r * easeOutCubic(p) * pulse, theme.ink);
    });
    ctx.restore();

    const sa = easeOutCubic(win(t, 1.9, 0.6));
    if (d.sub && sa > 0) {
      ctx.save();
      ctx.globalAlpha = sa;
      ctx.fillStyle = theme.muted;
      const sub = fitText(ctx, d.sub, { maxW: box.w, maxLines: 1, size: 44 * fc.type.k, minSize: 28, font: (s) => fc.type.body(500, s) });
      ctx.textAlign = 'center';
      ctx.fillText(sub.lines[0] ?? '', at.cx, Math.min(fc.h - 134, at.cy + R * at.s + 130) + (1 - sa) * 16);
      ctx.restore();
    }
  },
};
