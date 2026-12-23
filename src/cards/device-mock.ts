import type { CardType, FaceContext } from './types';
import {
  PAD,
  SANS,
  clamp01,
  drawBase,
  drawCover,
  drawLines,
  easeInOutCubic,
  easeOutCubic,
  ellipsize,
  fitText,
  loadImage,
  placeholderScreen,
  roundRect,
  win,
} from './kit';

export interface DeviceMockData {
  kicker: string;
  line: string;
  meta: string;
  title: string;
  stat: { value: number; suffix: string; label: string };
  device: 'phone' | 'browser';
  /** Image URLs (still screenshots). Empty = a generated stand-in screen. */
  images: string[];
  /** Shown in the browser frame's address bar. */
  url: string;
}

type Screen = CanvasImageSource & { width: number; height: number };

const IMAGE_START = 0.9;
const IMAGE_HOLD = 1.5;
const IMAGE_FADE = 0.4;

const PHONE = { w: 560, h: 1160, bezel: 16, r: 84, top: 820 };
const BROWSER = { w: 1040, h: 680, bar: 72, r: 30, top: 800 };

function screenSize(device: DeviceMockData['device']): { w: number; h: number } {
  return device === 'phone'
    ? { w: PHONE.w - PHONE.bezel * 2, h: PHONE.h - PHONE.bezel * 2 }
    : { w: BROWSER.w, h: BROWSER.h - BROWSER.bar };
}

function formatStat(value: number, n: number): string {
  const decimals = (String(value).split('.')[1] ?? '').length;
  return decimals ? n.toFixed(decimals) : String(Math.round(n));
}

/** Still screenshots inside a phone or browser frame, with a headline and a counting stat. */
export const deviceMock: CardType<DeviceMockData> = {
  id: 'device-mock',
  label: 'Device mock',
  fields: [
    { key: 'title', label: 'Headline', kind: 'text' },
    { key: 'device', label: 'Device', kind: 'select', options: ['phone', 'browser'], optionLabels: ['Phone', 'Browser'], segmented: true },
    { key: 'url', label: 'Address', kind: 'text', showIf: (d) => d.device === 'browser' },
    {
      key: 'images',
      label: 'Screenshots',
      kind: 'list',
      itemLabel: 'Screenshot',
      hint: 'Without one, the card shows a sample screen.',
      item: { key: '', label: 'Image', kind: 'image' },
    },
    {
      key: 'stat',
      label: 'Big number',
      kind: 'group',
      section: 'Big number',
      columns: '64px 48px 1fr',
      fields: [
        { key: 'value', label: 'Number', kind: 'number' },
        { key: 'suffix', label: 'Unit', kind: 'text' },
        { key: 'label', label: 'What it means', kind: 'text' },
      ],
    },
    { key: 'meta', label: 'Label (top right)', kind: 'text' },
    { key: 'kicker', label: 'Caption kicker', kind: 'text' },
    { key: 'line', label: 'Caption line', kind: 'text' },
  ],
  defaults: {
    kicker: '',
    line: '',
    meta: '',
    title: 'The product',
    stat: { value: 58, suffix: 's', label: 'to first value' },
    device: 'phone',
    images: [],
    url: 'example.com',
  },
  duration: (d) => {
    const n = d.images.filter(Boolean).length;
    return n > 1 ? IMAGE_START + IMAGE_HOLD * n : 2.7;
  },
  caption: (d) => ({ kicker: d.kicker, line: d.line }),
  async prepare(d, theme): Promise<Screen[]> {
    // Empty slots are ignored; an image that fails to load (moved/missing file) is skipped, not fatal.
    const loaded = (await Promise.allSettled(d.images.filter(Boolean).map(loadImage)))
      .filter((r): r is PromiseFulfilledResult<HTMLImageElement> => r.status === 'fulfilled')
      .map((r) => r.value);
    if (loaded.length) return loaded;
    const s = screenSize(d.device);
    return [placeholderScreen(s.w, Math.round(s.h * 1.3), theme, 7)];
  },
  draw(fc, d, prep, t) {
    const { ctx, w, theme } = fc;
    const screens = prep as Screen[];
    drawBase(fc, d.meta, { footer: false }); // the device runs off the bottom edge
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';

    // --- headline + stat -----------------------------------------------------------------------
    const ta = easeOutCubic(win(t, 0.0, 0.5));
    ctx.fillStyle = theme.ink;
    const maxW = w - PAD * 2;
    const title = fitText(ctx, d.title, { maxW, maxLines: 2, size: 104, minSize: 64, font: (s) => `700 ${s}px ${SANS}` });
    const titleEnd = drawLines(
      ctx,
      title.lines,
      PAD,
      190 + (100 * title.size) / 104,
      Math.round((title.size * 112) / 104),
      () => ta,
      () => (1 - ta) * 30,
    );

    const sa = easeOutCubic(win(t, 0.25, 0.5));
    if (sa > 0) {
      const value = d.stat.value * easeOutCubic(win(t, 0.5, 1.2));
      ctx.save();
      ctx.globalAlpha = sa;
      ctx.fillStyle = theme.ink;
      // size the number for its final text so it does not jitter while counting up
      const finalText = `${formatStat(d.stat.value, d.stat.value)}${d.stat.suffix}`;
      fitText(ctx, finalText, { maxW: maxW * 0.62, maxLines: 1, size: 150, minSize: 64, step: 6, font: (s) => `700 ${s}px ${SANS}` });
      const text = `${formatStat(d.stat.value, value)}${d.stat.suffix}`;
      const sy = titleEnd + 150;
      ctx.fillText(text, PAD, sy);
      const tw = ctx.measureText(finalText).width;
      ctx.fillStyle = theme.muted;
      ctx.font = `500 40px ${SANS}`;
      ctx.fillText(ellipsize(ctx, d.stat.label, w - PAD - (PAD + tw + 28)), PAD + tw + 28, sy - 6);
      ctx.restore();
    }

    // --- device -------------------------------------------------------------------------------
    const rise = easeOutCubic(win(t, 0.1, 0.9));
    const dy = (1 - rise) * 240;
    ctx.save();
    ctx.globalAlpha = clamp01(rise * 3);
    ctx.translate(0, dy);
    if (d.device === 'phone') drawPhone(fc, screens, t);
    else drawBrowser(fc, d, screens, t);
    ctx.restore();
  },
};

/** Which screenshot is showing at local time t, with crossfade and vertical pan. */
function drawScreens(
  ctx: CanvasRenderingContext2D,
  screens: Screen[],
  x: number,
  y: number,
  w: number,
  h: number,
  t: number,
): void {
  const n = screens.length;
  const at = Math.max(0, t - IMAGE_START);
  const idx = Math.min(n - 1, Math.floor(at / IMAGE_HOLD));
  const within = at - idx * IMAGE_HOLD;
  // Tall single screenshot: scroll it. Multiple: crossfade between them.
  const focus = n === 1 ? easeInOutCubic(win(t, IMAGE_START, 1.8)) : 0;
  drawCover(ctx, screens[idx], x, y, w, h, focus);
  if (n > 1 && idx < n - 1) {
    const f = win(within, IMAGE_HOLD - IMAGE_FADE, IMAGE_FADE);
    if (f > 0) {
      ctx.save();
      ctx.globalAlpha = f;
      drawCover(ctx, screens[idx + 1], x, y, w, h, 0);
      ctx.restore();
    }
  }
}

function drawPhone(fc: FaceContext, screens: Screen[], t: number): void {
  const { ctx, w } = fc;
  const x = (w - PHONE.w) / 2;
  const y = PHONE.top;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.38)';
  ctx.shadowBlur = 80;
  ctx.shadowOffsetY = 40;
  roundRect(ctx, x, y, PHONE.w, PHONE.h, PHONE.r);
  ctx.fillStyle = '#0e0f12';
  ctx.fill();
  ctx.restore();
  roundRect(ctx, x + 1.5, y + 1.5, PHONE.w - 3, PHONE.h - 3, PHONE.r - 1);
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 3;
  ctx.stroke();

  const s = screenSize('phone');
  const sx = x + PHONE.bezel;
  const sy = y + PHONE.bezel;
  ctx.save();
  roundRect(ctx, sx, sy, s.w, s.h, PHONE.r - PHONE.bezel);
  ctx.clip();
  drawScreens(ctx, screens, sx, sy, s.w, s.h, t);
  ctx.restore();

  roundRect(ctx, x + PHONE.w / 2 - 78, sy + 20, 156, 46, 23);
  ctx.fillStyle = '#000';
  ctx.fill();
  // side buttons
  ctx.fillStyle = '#1b1c20';
  ctx.fillRect(x - 6, y + 230, 6, 90);
  ctx.fillRect(x - 6, y + 350, 6, 90);
  ctx.fillRect(x + PHONE.w, y + 300, 6, 140);
}

function drawBrowser(fc: FaceContext, d: DeviceMockData, screens: Screen[], t: number): void {
  const { ctx, w } = fc;
  const x = (w - BROWSER.w) / 2;
  const y = BROWSER.top;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.34)';
  ctx.shadowBlur = 80;
  ctx.shadowOffsetY = 36;
  roundRect(ctx, x, y, BROWSER.w, BROWSER.h, BROWSER.r);
  ctx.fillStyle = '#e9e6e0';
  ctx.fill();
  ctx.restore();

  // title bar
  ctx.fillStyle = '#ff5f57';
  ctx.beginPath();
  ctx.arc(x + 40, y + BROWSER.bar / 2, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#febc2e';
  ctx.beginPath();
  ctx.arc(x + 76, y + BROWSER.bar / 2, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#28c840';
  ctx.beginPath();
  ctx.arc(x + 112, y + BROWSER.bar / 2, 11, 0, Math.PI * 2);
  ctx.fill();
  roundRect(ctx, x + BROWSER.w / 2 - 270, y + 16, 540, BROWSER.bar - 32, (BROWSER.bar - 32) / 2);
  ctx.fillStyle = '#f8f7f4';
  ctx.fill();
  ctx.fillStyle = '#7b766d';
  ctx.font = `500 24px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText(ellipsize(ctx, d.url, 540 - 56), x + BROWSER.w / 2, y + BROWSER.bar / 2 + 9);
  ctx.textAlign = 'left';

  const s = screenSize('browser');
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y + BROWSER.bar, s.w, s.h, [0, 0, BROWSER.r, BROWSER.r]);
  ctx.clip();
  drawScreens(ctx, screens, x, y + BROWSER.bar, s.w, s.h, t);
  ctx.restore();
}
