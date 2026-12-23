import type { CardType } from './types';
import {
  FACE_H,
  FACE_W,
  PAD,
  SANS,
  SERIF,
  drawBase,
  drawLines,
  easeOutCubic,
  fitText,
  mixHex,
  roundRect,
  textOnCircle,
  win,
  withAlpha,
} from './kit';

export interface BadgeData {
  kicker: string;
  line: string;
  meta: string;
  title: string;
  /** Big word in the middle of the badge. */
  label: string;
  /** Text running around the rim (repeated to fill the circle). */
  ring: string;
  /** Small line under the badge, fades in after the peel. */
  sub: string;
  /** Big glyph printed on the sticker, and the small hint under it. */
  peelGlyph: string;
  peelHint: string;
}

const CX = FACE_W / 2;
const CY = 960;
const R = 340;
const STICKER = { x: CX - 372, y: CY - 372, w: 744, h: 744 };

/**
 * A circular badge hidden under a paper sticker. The sticker is a real 3D mesh (see
 * `engine/sticker.ts`) that curls away corner-first; this module draws the face beneath it.
 */
export const badge: CardType<BadgeData> = {
  id: 'badge',
  label: 'Badge (peel)',
  fields: [
    { key: 'title', label: 'Headline', kind: 'text' },
    { key: 'label', label: 'Big word', kind: 'text', section: 'Badge' },
    { key: 'ring', label: 'Around it', kind: 'text' },
    { key: 'sub', label: 'Below it', kind: 'text' },
    { key: 'peelGlyph', label: 'Symbol', kind: 'text', section: 'Sticker that peels off' },
    { key: 'peelHint', label: 'Hint', kind: 'text' },
    { key: 'meta', label: 'Label (top right)', kind: 'text' },
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: { kicker: '', line: '', meta: '', title: 'One in sixteen', label: 'RARE', ring: 'ONE IN SIXTEEN', sub: '', peelGlyph: '?', peelHint: 'PEEL ME' },
  duration: () => 2.7,
  caption: (d) => ({ kicker: d.kicker, line: d.line }),
  sticker: {
    rect: () => STICKER,
    radius: 76,
    start: 0.5,
    duration: 1.7,
    draw(ctx, w, h, d, theme) {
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
      ctx.font = `italic 300 360px ${SERIF}`;
      ctx.fillText(d.peelGlyph, w / 2, h / 2 + 130);
      ctx.font = `600 34px ${SANS}`;
      ctx.letterSpacing = '8px';
      ctx.fillStyle = withAlpha(inkColor, 0.6);
      ctx.fillText(d.peelHint.toUpperCase(), w / 2, h - 92);
    },
  },
  draw(fc, d, _prep, t) {
    const { ctx, w, theme } = fc;
    drawBase(fc, d.meta);
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.ink;
    const title = fitText(ctx, d.title, { maxW: w - PAD * 2, maxLines: 3, size: 118, minSize: 66, font: (s) => `700 ${s}px ${SANS}` });
    const ta = easeOutCubic(win(t, 0.0, 0.5));
    drawLines(ctx, title.lines, PAD, 190 + (110 * title.size) / 118, Math.round((title.size * 126) / 118), () => ta, () => (1 - ta) * 30);

    // The badge settles slightly as the sticker comes off it.
    const settle = easeOutCubic(win(t, 0.5, 1.4));
    const sc = 0.94 + 0.06 * settle;
    const spin = 0.55 * easeOutCubic(win(t, 1.4, 1.3));
    ctx.save();
    ctx.translate(CX, CY);
    ctx.scale(sc, sc);
    ctx.translate(-CX, -CY);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 50;
    ctx.shadowOffsetY = 24;
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, Math.PI * 2);
    ctx.fillStyle = theme.ink;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(CX, CY, R - 78, 0, Math.PI * 2);
    ctx.fillStyle = theme.top;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = withAlpha(theme.top, 0.45);
    ctx.beginPath();
    ctx.arc(CX, CY, R - 18, 0, Math.PI * 2);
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
      ctx.font = `600 ${ringSize}px ${SANS}`;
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
    textOnCircle(ctx, text, CX, CY, rr, -Math.PI / 2 + spin, tracking);

    // center word, fitted to the inner disc
    ctx.fillStyle = theme.ink;
    ctx.textAlign = 'center';
    let size = 230;
    ctx.font = `italic 400 ${size}px ${SERIF}`;
    const maxW = (R - 78) * 1.5;
    while (ctx.measureText(d.label).width > maxW && size > 60) {
      size -= 8;
      ctx.font = `italic 400 ${size}px ${SERIF}`;
    }
    ctx.fillText(d.label, CX, CY + size * 0.3);
    ctx.restore();

    const sa = easeOutCubic(win(t, 1.9, 0.6));
    if (d.sub && sa > 0) {
      ctx.save();
      ctx.globalAlpha = sa;
      ctx.fillStyle = theme.muted;
      const sub = fitText(ctx, d.sub, { maxW: w - PAD * 2, maxLines: 1, size: 44, minSize: 28, font: (s) => `500 ${s}px ${SANS}` });
      ctx.textAlign = 'center';
      ctx.fillText(sub.lines[0] ?? '', CX, FACE_H - 170 + (1 - sa) * 16);
      ctx.restore();
    }
  },
};
