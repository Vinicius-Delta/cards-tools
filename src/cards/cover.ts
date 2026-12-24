import type { CardType, FaceContext } from './types';
import {
  PAD,
  clamp01,
  drawChrome,
  drawGrain,
  drawLines,
  ellipsize,
  fitText,
  easeOutBack,
  easeOutCubic,
  win,
} from './kit';
import { readableBackground } from '../project/theme';
import { luminance } from '../project/color';

export interface CoverData {
  kicker: string;
  line: string;
  /** Small caps line above the title (the project / person name). */
  name: string;
  /** Big italic serif title. */
  title: string;
  tagline: string;
  /** Short list under the title. */
  items: string[];
  /** The choice for the middle of the background gradient: '' (automatic), a theme letter or a hex. */
  middle: string;
  /** What that comes to in the project's theme: the color drawn. */
  accent: string;
}

/** Bilinear sample of an ImageData (coordinates in its own pixel space, clamped to the edge). */
function sampleInto(img: ImageData, x: number, y: number, out: number[]): void {
  const { width: iw, height: ih, data } = img;
  const fx = Math.min(Math.max(x, 0), iw - 1.001);
  const fy = Math.min(Math.max(y, 0), ih - 1.001);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const i00 = (y0 * iw + x0) * 4;
  const i10 = i00 + 4;
  const i01 = i00 + iw * 4;
  const i11 = i01 + 4;
  for (let c = 0; c < 3; c++) {
    const a = data[i00 + c] * (1 - tx) + data[i10 + c] * tx;
    const b = data[i01 + c] * (1 - tx) + data[i11 + c] * tx;
    out[c] = a * (1 - ty) + b * ty;
  }
}

/**
 * A water/glass drop. Refraction is done per pixel on the CPU: inside the drop the background is
 * inverted and magnified at the centre and compressed toward the rim, with a little colour
 * dispersion; then rim light, a caustic and specular highlights are painted on top. Deterministic.
 */
function drawGlassDrop(ctx: CanvasRenderingContext2D, w: number, h: number, cx: number, cy: number, r: number): void {
  // contact shadow on the card below the drop
  ctx.save();
  ctx.shadowColor = 'rgba(10,20,30,0.42)';
  ctx.shadowBlur = 80;
  ctx.shadowOffsetY = 58;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fill();
  ctx.restore();

  const pad = 3;
  const x0 = Math.max(0, Math.floor(cx - r - pad));
  const y0 = Math.max(0, Math.floor(cy - r - pad));
  const x1 = Math.min(w, Math.ceil(cx + r + pad));
  const y1 = Math.min(h, Math.ceil(cy + r + pad));
  const src = ctx.getImageData(x0, y0, x1 - x0, y1 - y0);
  const dst = ctx.createImageData(src.width, src.height);
  dst.data.set(src.data);
  const px = [0, 0, 0];
  const lcx = cx - x0;
  const lcy = cy - y0;
  const scaleAt = (d: number): number => -0.72 + 1.95 * d * d * d;

  for (let y = 0; y < src.height; y++) {
    for (let x = 0; x < src.width; x++) {
      const dx = x + 0.5 - lcx;
      const dy = y + 0.5 - lcy;
      const dist = Math.hypot(dx, dy);
      const cov = Math.min(1, Math.max(0, r - dist + 0.5));
      if (cov <= 0) continue;
      const d = Math.min(1, dist / r);
      const o = (y * src.width + x) * 4;
      // per-channel scale: red bends slightly less than blue toward the rim
      const disp = 0.035 * d * d;
      for (let c = 0; c < 3; c++) {
        const sc = scaleAt(d) * (1 + (c - 1) * disp);
        sampleInto(src, lcx + dx * sc, lcy + dy * sc, px);
        dst.data[o + c] = px[c];
      }
      if (cov < 1) {
        for (let c = 0; c < 3; c++) dst.data[o + c] = src.data[o + c] * (1 - cov) + dst.data[o + c] * cov;
      }
    }
  }
  ctx.putImageData(dst, x0, y0);

  // glass body: soft brightening, darker band inside the rim, bright rim, caustic at the bottom
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  const body = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.3, r * 0.05, cx, cy, r);
  body.addColorStop(0, 'rgba(255,255,255,0.22)');
  body.addColorStop(0.55, 'rgba(255,255,255,0.02)');
  body.addColorStop(0.86, 'rgba(10,15,30,0.16)');
  body.addColorStop(0.96, 'rgba(255,255,255,0.28)');
  body.addColorStop(1, 'rgba(255,255,255,0.6)');
  ctx.fillStyle = body;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  const low = ctx.createRadialGradient(cx + r * 0.15, cy + r * 0.72, 0, cx + r * 0.15, cy + r * 0.72, r * 0.62);
  low.addColorStop(0, 'rgba(255,238,225,0.7)');
  low.addColorStop(1, 'rgba(255,238,225,0)');
  ctx.fillStyle = low;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, cy, r - 1.5, 0, Math.PI * 2);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.stroke();

  // specular highlights: a window-like blob top-left, a small spark bottom-right
  ctx.save();
  ctx.translate(cx - r * 0.4, cy - r * 0.5);
  ctx.rotate(-0.62);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.22, r * 0.085, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(cx + r * 0.52, cy + r * 0.42, r * 0.05, r * 0.03, 0.8, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fill();
}

/** Wide cards keep the words on the left, clear of the drop. */
const coverWidth = (fc: FaceContext): number => (fc.w > fc.h ? Math.round(fc.w * 0.58) : fc.w - PAD * 2);

export const fitCoverTitle = (fc: FaceContext, text: string): ReturnType<typeof fitText> =>
  fitText(fc.ctx, text, { maxW: coverWidth(fc), maxLines: 2, size: 164 * fc.type.k, minSize: 96 * fc.type.k, font: (s) => fc.type.display(400, s) });

export const fitTagline = (fc: FaceContext, text: string): ReturnType<typeof fitText> =>
  fitText(fc.ctx, text, { maxW: coverWidth(fc), maxLines: 3, size: 44 * fc.type.k, minSize: 44 * fc.type.k, font: (s) => fc.type.body(400, s) });

/** Dark gradient hero: film grain, an approximated glass drop, name, italic title, list. */
export const cover: CardType<CoverData> = {
  id: 'cover',
  label: 'Cover / hero',
  fields: [
    { key: 'name', label: 'Project', kind: 'text' },
    { key: 'title', label: 'Big title', kind: 'text' },
    { key: 'tagline', label: 'Subtitle', kind: 'multiline' },
    { key: 'items', label: 'Bullets', kind: 'list', itemLabel: 'Bullet', max: 4, item: { key: '', label: 'Bullet', kind: 'text' } },
    { key: 'middle', label: 'Middle color', kind: 'color', theme: true },
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: { kicker: '', line: '', name: 'Project', title: 'Title', tagline: '', items: [], middle: '', accent: '#7a5c8e' },
  duration: (d) => 1.6 + 0.14 * Math.min(4, d.items.length),
  caption: (d) => ({ kicker: d.kicker, line: d.line }),
  draw(fc, d, _prep, t) {
    const { ctx, w, h, theme } = fc;
    const bg = ctx.createLinearGradient(0, 0, w * 0.25, h);
    bg.addColorStop(0, theme.top);
    // the middle stop sits behind the text: with a derived theme, shade it until the text reads
    const lightBg = luminance(theme.ink) < luminance(theme.top);
    bg.addColorStop(0.52, theme.aa ? readableBackground(d.accent, [theme.ink, theme.muted], 4.5, lightBg) : d.accent);
    bg.addColorStop(1, theme.bottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    drawChrome(fc);

    // --- glass drop: per-pixel refraction of the background behind it ---------------------------
    const grow = easeOutBack(win(t, 0.1, 0.9));
    const bob = Math.sin(Math.min(t, 2.4) * 2.2) * 9;
    const landscape = w > h;
    const cx = w - 380;
    const cy = (landscape ? h * 0.42 : 560) + bob;
    const r = 190 * Math.max(0, grow);
    if (r > 2) drawGlassDrop(ctx, w, h, cx, cy, r);

    // --- text: laid out bottom-up so a long title never runs into the list or the footer ------
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    // wide cards keep the text on the left, clear of the drop
    const maxW = coverWidth(fc);
    const k = fc.type.k;
    const title = fitCoverTitle(fc, d.title);
    const size = title.size;
    const lineH = Math.round(size * 1.04);
    const titleLines = title.lines;
    const items = d.items.slice(0, 4);
    const tag = d.tagline ? fitTagline(fc, d.tagline) : null;
    const tagLines = tag?.lines ?? [];

    // baselines relative to the block top (the name's baseline)
    const titleY0 = 40 + Math.round(size * 0.82);
    const titleLast = titleY0 + (titleLines.length - 1) * lineH;
    const tagY0 = titleLast + 30 + 44 * k;
    const tagLast = tagLines.length ? tagY0 + (tagLines.length - 1) * 60 * k : titleLast;
    const itemY0 = tagLast + (tagLines.length ? 30 : 50) + 42 * k;
    const blockH = items.length ? itemY0 + (items.length - 1) * 62 * k : tagLast;
    const top = Math.max(landscape ? h * 0.22 : 780, h - 150 - blockH);

    const na = easeOutCubic(win(t, 0.35, 0.5));
    ctx.save();
    ctx.globalAlpha = na;
    ctx.fillStyle = theme.ink;
    ctx.font = fc.type.body(600, 34 * k);
    ctx.letterSpacing = '9px';
    ctx.fillText(ellipsize(ctx, d.name.toUpperCase(), maxW), PAD, top);
    ctx.restore();

    const ta = easeOutCubic(win(t, 0.5, 0.7));
    ctx.fillStyle = theme.ink;
    ctx.font = fc.type.display(400, size);
    drawLines(ctx, titleLines, PAD, top + titleY0, lineH, () => ta, () => (1 - ta) * 50);

    if (tagLines.length) {
      ctx.fillStyle = theme.muted;
      ctx.font = fc.type.body(400, 44 * k);
      const ga = easeOutCubic(win(t, 0.85, 0.5));
      drawLines(ctx, tagLines, PAD, top + tagY0, 60 * k, () => ga, () => (1 - ga) * 16);
    }

    ctx.font = fc.type.body(500, 42 * k);
    items.forEach((item, i) => {
      const a = clamp01(easeOutCubic(win(t, 1.0 + i * 0.14, 0.45)));
      if (a <= 0) return;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = theme.muted;
      ctx.fillText(ellipsize(ctx, `— ${item}`, maxW), PAD, top + itemY0 + i * 62 * k + (1 - a) * 14);
      ctx.restore();
    });

    drawGrain(ctx, w, h, 0.2);
  },
};
