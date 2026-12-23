import { PAD, easeOutCubic, fitText, mixHex, roundRect, textOnCircle, win, withAlpha } from '../kit';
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

export const badgeSticker = {
  radius: 76,
  start: 0.5,
  duration: 1.7,
  draw(ctx: CanvasRenderingContext2D, side: number, _h: number, d: any, theme: FaceTheme, type: Typeface): void {
    const w = STICKER;
    const h = STICKER;
    ctx.scale(side / STICKER, side / STICKER);
      // Paper stays light whatever the card theme (a dark card still gets a white sticker);
      // only a hint of the theme tints it.
      const paper = mixHex('#f6f3ec', theme.bottom, 0.1);
      const edge = mixHex('#e6e1d6', theme.bottom, 0.14);
      const inkColor = '#2b2a27';
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, paper);
      g.addColorStop(1, edge);
      roundRect(ctx, 0, 0, w, h, 76);
      ctx.fillStyle = g;
      ctx.fill();
      // die-cut line and a soft inner edge
      ctx.setLineDash([16, 12]);
      ctx.lineWidth = 4;
      ctx.strokeStyle = withAlpha(inkColor, 0.28);
      roundRect(ctx, 34, 34, w - 68, h - 68, 52);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = withAlpha(inkColor, 0.82);
      ctx.textAlign = 'center';
      ctx.font = type.display(300, 360);
      ctx.fillText(d.peelGlyph, w / 2, h / 2 + 130);
      ctx.font = type.body(600, 34);
      ctx.letterSpacing = '8px';
      ctx.fillStyle = withAlpha(inkColor, 0.6);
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
  duration: () => 2.7,
  top: (_d, landscape) => (landscape ? 170 : 588),
  draw(fc, d, _prep, t, box) {
    const { ctx, theme } = fc;
    // The badge settles slightly as the sticker comes off it.
    const settle = easeOutCubic(win(t, 0.5, 1.4));
    const sc = 0.94 + 0.06 * settle;
    const spin = 0.55 * easeOutCubic(win(t, 1.4, 1.3));
    const at = place(box);
    ctx.save();
    ctx.textBaseline = 'alphabetic';
    ctx.translate(at.cx, at.cy);
    ctx.scale(sc * at.s, sc * at.s);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 50;
    ctx.shadowOffsetY = 24;
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fillStyle = theme.ink;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(0, 0, R - 78, 0, Math.PI * 2);
    ctx.fillStyle = theme.top;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = withAlpha(theme.top, 0.45);
    ctx.beginPath();
    ctx.arc(0, 0, R - 18, 0, Math.PI * 2);
    ctx.stroke();

    // rim text, spread to fill the circle exactly
    ctx.fillStyle = theme.top;
    const rr = R - 50;
    const circ = 2 * Math.PI * rr;
    ctx.letterSpacing = '0px';
    // one repeat of the rim text (plus separator) must fit the circle: shrink the font, then trim
    let ringSize = 50;
    let ringText = d.ring.toUpperCase();
    const unitOf = (): number => {
      ctx.font = fc.type.body(600, ringSize);
      const unit = `${ringText}  ✦  `;
      return ctx.measureText(unit).width + 6 * [...unit].length;
    };
    while (unitOf() > circ && ringSize > 30) ringSize -= 2;
    while (unitOf() > circ && [...ringText].length > 1) ringText = [...ringText].slice(0, -1).join('');
    const unit = `${ringText}  ✦  `;
    const unitW = unitOf();
    const reps = Math.max(1, Math.floor(circ / unitW));
    const text = unit.repeat(reps);
    const natural = [...text].reduce((a, c) => a + ctx.measureText(c).width, 0);
    const tracking = (circ - natural) / [...text].length;
    textOnCircle(ctx, text, 0, 0, rr, -Math.PI / 2 + spin, tracking);

    // center word, fitted to the inner disc
    ctx.fillStyle = theme.ink;
    ctx.textAlign = 'center';
    let size = 230;
    ctx.font = fc.type.display(400, size);
    const maxW = (R - 78) * 1.5;
    while (ctx.measureText(d.label).width > maxW && size > 60) {
      size -= 8;
      ctx.font = fc.type.display(400, size);
    }
    ctx.fillText(d.label, 0, size * 0.3);
    ctx.restore();

    const sa = easeOutCubic(win(t, 1.9, 0.6));
    if (d.sub && sa > 0) {
      ctx.save();
      ctx.globalAlpha = sa;
      ctx.fillStyle = theme.muted;
      const sub = fitText(ctx, d.sub, { maxW: box.w, maxLines: 1, size: 44 * fc.type.k, minSize: 28, font: (s) => fc.type.body(500, s) });
      ctx.textAlign = 'center';
      ctx.fillText(sub.lines[0] ?? '', at.cx, Math.min(fc.h - 90, at.cy + R * at.s + 130) + (1 - sa) * 16);
      ctx.restore();
    }
  },
};
