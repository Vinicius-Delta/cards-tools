import { clamp01, drawCover, easeInOutCubic, easeOutCubic, ellipsize, placeholderScreen, roundRect, win } from '../kit';
import type { FaceContext } from '../types';
import type { LargeBlock } from './types';
import { frameOf, loadPicture, type Picture } from '../picture';

type Device = 'phone' | 'browser';

const IMAGE_START = 0.9;
const IMAGE_HOLD = 1.5;
const IMAGE_FADE = 0.4;

const PHONE = { w: 560, h: 1160, bezel: 16, r: 84 };
const BROWSER = { w: 1040, h: 680, bar: 72, r: 30 };

function screenSize(device: Device): { w: number; h: number } {
  return device === 'phone'
    ? { w: PHONE.w - PHONE.bezel * 2, h: PHONE.h - PHONE.bezel * 2 }
    : { w: BROWSER.w, h: BROWSER.h - BROWSER.bar };
}

/** Screenshots, still or animated, inside a phone or browser frame. */
export const device: LargeBlock = {
  kind: 'device',
  label: 'Device',
  large: true,
  fields: [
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
  ],
  defaults: { device: 'phone', images: [], url: 'example.com' },
  duration: (d) => {
    const n = d.images.filter(Boolean).length;
    return n > 1 ? IMAGE_START + IMAGE_HOLD * n : 2.7;
  },
  async prepare(d, fc): Promise<Picture[]> {
    // Empty slots are ignored; an image that fails to load (moved/missing file) is skipped, not fatal.
    const loaded = (await Promise.allSettled(d.images.filter(Boolean).map((src: string) => loadPicture(src))))
      .filter((r): r is PromiseFulfilledResult<Picture> => r.status === 'fulfilled')
      .map((r) => r.value);
    if (loaded.length) return loaded;
    const s = screenSize(d.device);
    return [placeholderScreen(s.w, Math.round(s.h * 1.3), fc.theme, 7)];
  },
  top: (d, landscape) => (landscape ? (d.device === 'browser' ? 340 : 200) : d.device === 'browser' ? 800 : 820),
  draw(fc, d, prep, t, box) {
    const { ctx } = fc;
    const screens = prep as Picture[];
    const frame = d.device === 'browser' ? BROWSER : PHONE;
    const s = Math.min(1, box.w / frame.w);
    const rise = easeOutCubic(win(t, 0.1, 0.9));
    ctx.save();
    if (!box.bleed) {
      // something follows: the frame is cut where its area ends
      ctx.beginPath();
      ctx.rect(0, box.y - 20, fc.w, box.h + 20);
      ctx.clip();
    }
    ctx.globalAlpha = clamp01(rise * 3);
    ctx.translate(box.x + (box.w - frame.w * s) / 2, box.y + (1 - rise) * 240);
    ctx.scale(s, s);
    if (d.device === 'browser') drawBrowser(fc, d.url, screens, t);
    else drawPhone(fc, screens, t);
    ctx.restore();
  },
};

/** Which screenshot is showing at local time t, with crossfade and vertical pan. */
function drawScreens(
  ctx: CanvasRenderingContext2D,
  screens: Picture[],
  x: number,
  y: number,
  w: number,
  h: number,
  t: number,
  clock?: number,
): void {
  const n = screens.length;
  const at = Math.max(0, t - IMAGE_START);
  const idx = Math.min(n - 1, Math.floor(at / IMAGE_HOLD));
  const within = at - idx * IMAGE_HOLD;
  // Tall single screenshot: scroll it. Multiple: crossfade between them.
  const focus = n === 1 ? easeInOutCubic(win(t, IMAGE_START, 1.8)) : 0;
  drawCover(ctx, frameOf(screens[idx], clock), x, y, w, h, focus);
  if (n > 1 && idx < n - 1) {
    const f = win(within, IMAGE_HOLD - IMAGE_FADE, IMAGE_FADE);
    if (f > 0) {
      ctx.save();
      ctx.globalAlpha = f;
      drawCover(ctx, frameOf(screens[idx + 1], clock), x, y, w, h, 0);
      ctx.restore();
    }
  }
}

/** The phone with its top left corner at (0, 0). */
function drawPhone(fc: FaceContext, screens: Picture[], t: number): void {
  const { ctx } = fc;
  const x = 0;
  const y = 0;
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
  drawScreens(ctx, screens, sx, sy, s.w, s.h, t, fc.clock);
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

/** The browser window with its top left corner at (0, 0). */
function drawBrowser(fc: FaceContext, url: string, screens: Picture[], t: number): void {
  const { ctx } = fc;
  const x = 0;
  const y = 0;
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
  ctx.font = fc.type.body(500, 24);
  ctx.textAlign = 'center';
  ctx.fillText(ellipsize(ctx, url, 540 - 56), x + BROWSER.w / 2, y + BROWSER.bar / 2 + 9);
  ctx.textAlign = 'left';

  const s = screenSize('browser');
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y + BROWSER.bar, s.w, s.h, [0, 0, BROWSER.r, BROWSER.r]);
  ctx.clip();
  drawScreens(ctx, screens, x, y + BROWSER.bar, s.w, s.h, t, fc.clock);
  ctx.restore();
}
