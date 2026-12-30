import { clamp01, drawCover, easeInOutCubic, easeOutCubic, ellipsize, placeholderScreen, roundRect, win } from '../kit';
import type { FaceContext } from '../types';
import type { LargeBlock } from './types';
import { frameOf, loadPicture, type Picture } from '../picture';
import { SITE_SCREEN, SITE_SECONDS } from '../../project/site';

type Device = 'phone' | 'browser';

const IMAGE_START = 0.9;
const IMAGE_HOLD = 1.5;
const IMAGE_FADE = 0.4;

/** Room above a recorded page on the phone, so that the island covers none of it. */
const STATUS = 1160 - 16 * 2 - SITE_SCREEN.phone.out.h;

const PHONE = { w: 560, h: 1160, bezel: 16, r: 84 };
const BROWSER = { w: 1040, h: 680, bar: 72, r: 30 };

function screenSize(device: Device): { w: number; h: number } {
  return device === 'phone'
    ? { w: PHONE.w - PHONE.bezel * 2, h: PHONE.h - PHONE.bezel * 2 }
    : { w: BROWSER.w, h: BROWSER.h - BROWSER.bar };
}

/** A recorded web page: the whole of it, and its header if that stays on top. */
interface Site {
  page: Picture;
  head: Picture | null;
}

const isSite = (d: Record<string, any>): boolean => d.source === 'site';
const recorded = (d: Record<string, any>): boolean => isSite(d) && !!d.page;
const secondsOf = (d: Record<string, any>): number =>
  Math.min(SITE_SECONDS.max, Math.max(SITE_SECONDS.min, Number(d.pageSeconds) || SITE_SECONDS.fallback));

/** Screenshots or a recorded web page, inside a phone or browser frame. */
export const device: LargeBlock = {
  kind: 'device',
  label: 'Device',
  large: true,
  fields: [
    { key: 'device', label: 'Device', kind: 'select', options: ['phone', 'browser'], optionLabels: ['Phone', 'Browser'], segmented: true },
    { key: 'source', label: 'Screen', kind: 'select', options: ['shots', 'site'], optionLabels: ['Screenshots', 'Website'], segmented: true },
    { key: 'url', label: 'Address', kind: 'text', showIf: (d) => d.device === 'browser' || d.source === 'site' },
    { key: 'page', label: 'Recording', kind: 'image', site: true, showIf: isSite },
    // kept with the recording, never edited by hand
    { key: 'pageHead', label: 'Header', kind: 'image', showIf: () => false },
    { key: 'pageView', label: 'Show', kind: 'select', options: ['scroll', 'still'], optionLabels: ['Scroll', 'Still'], segmented: true, showIf: recorded },
    {
      key: 'pageSeconds',
      label: 'Seconds',
      kind: 'number',
      min: SITE_SECONDS.min,
      max: SITE_SECONDS.max,
      step: 1,
      hint: 'The page is recorded once and kept in the project. The video does not load it again.',
      showIf: (d) => recorded(d) && d.pageView !== 'still',
    },
    {
      key: 'images',
      label: 'Screenshots',
      kind: 'list',
      itemLabel: 'Screenshot',
      hint: 'Without one, the card shows a sample screen.',
      item: { key: '', label: 'Image', kind: 'image' },
      showIf: (d) => d.source !== 'site',
    },
  ],
  defaults: { device: 'phone', source: 'shots', images: [], url: 'example.com', page: '', pageHead: '', pageView: 'scroll', pageSeconds: SITE_SECONDS.fallback },
  duration: (d) => {
    if (recorded(d)) return d.pageView === 'still' ? 2.7 : IMAGE_START + secondsOf(d) + 0.6;
    const n = d.images.filter(Boolean).length;
    return n > 1 ? IMAGE_START + IMAGE_HOLD * n : 2.7;
  },
  async prepare(d, fc): Promise<Picture[] | Site> {
    if (recorded(d)) {
      const [page, head] = await Promise.allSettled([loadPicture(d.page), d.pageHead ? loadPicture(d.pageHead) : Promise.reject()]);
      if (page.status === 'fulfilled') return { page: page.value, head: head.status === 'fulfilled' ? head.value : null };
    }
    // Empty slots are ignored; an image that fails to load (moved/missing file) is skipped, not fatal.
    const images: string[] = isSite(d) ? [] : d.images.filter(Boolean);
    const loaded = (await Promise.allSettled(images.map((src) => loadPicture(src))))
      .filter((r): r is PromiseFulfilledResult<Picture> => r.status === 'fulfilled')
      .map((r) => r.value);
    if (loaded.length) return loaded;
    const s = screenSize(d.device);
    return [placeholderScreen(s.w, Math.round(s.h * 1.3), fc.theme, 7)];
  },
  // a phone with a web page is shown whole, so it starts higher than one that runs off the card
  top: (d, landscape) => (landscape ? (d.device === 'browser' ? 340 : 200) : d.device === 'browser' ? 800 : isSite(d) ? 420 : 820),
  draw(fc, d, prep, t, box) {
    const { ctx } = fc;
    const prepared = prep as Picture[] | Site;
    const frame = d.device === 'browser' ? BROWSER : PHONE;
    // the end of the page has to be in view
    const whole = isSite(d) && d.device !== 'browser' ? Math.max(0.55, (box.h - 30) / frame.h) : 1;
    const s = Math.min(whole, box.w / frame.w, box.fit ? (box.h - 30) / frame.h : whole);
    const rise = easeOutCubic(win(t, 0.1, 0.9));
    ctx.save();
    if (!box.bleed && !box.fit) {
      // something follows: the frame is cut where its area ends
      ctx.beginPath();
      ctx.rect(0, box.y - 20, fc.w, box.h + 20);
      ctx.clip();
    }
    ctx.globalAlpha = clamp01(rise * 3);
    ctx.translate(box.x + (box.w - frame.w * s) / 2, box.y + (1 - rise) * 240);
    ctx.scale(s, s);
    const paint: Paint = Array.isArray(prepared)
      ? (x, y, w, h) => drawScreens(ctx, prepared, x, y, w, h, t, fc.clock)
      : (x, y, w, h) => {
          const progress = d.pageView === 'still' ? 0 : easeInOutCubic(win(t, IMAGE_START, secondsOf(d)));
          drawSite(ctx, prepared, x, y, w, h, d.device === 'browser' ? 0 : STATUS, progress);
        };
    if (d.device === 'browser') drawBrowser(fc, d.url, paint);
    else drawPhone(fc, paint);
    ctx.restore();
    // the screen as it stands now: the recording, or the screenshot that is showing
    const screen = screenSize(d.device);
    const inset = d.device === 'browser' ? { x: 0, y: BROWSER.bar } : { x: PHONE.bezel, y: PHONE.bezel };
    const left = box.x + (box.w - frame.w * s) / 2 + inset.x * s;
    const shown: unknown[] = d.images.filter(Boolean);
    const src = Array.isArray(prepared) ? shown[Math.min(prepared.length - 1, Math.floor(Math.max(0, t - IMAGE_START) / IMAGE_HOLD))] : d.page;
    fc.onZoom?.({ x: left, y: box.y + inset.y * s, w: screen.w * s, h: Math.min(screen.h * s, fc.h - box.y - inset.y * s) }, src);
  },
};

type Paint = (x: number, y: number, w: number, h: number) => void;

/** The page scrolled `progress` of the way down, under `status` pixels of phone status bar. */
function drawSite(ctx: CanvasRenderingContext2D, site: Site, x: number, y: number, w: number, h: number, status: number, progress: number): void {
  const page = frameOf(site.page);
  const head = site.head ? frameOf(site.head) : null;
  const k = w / page.width;
  const room = h - status;
  if (status) {
    // the status bar takes the color of the top edge of the page
    const top = head ?? page;
    ctx.drawImage(top, 0, 0, top.width, 2, x, y, w, status + 1);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y + status, w, room);
  ctx.clip();
  ctx.fillStyle = '#fff';
  ctx.fillRect(x, y + status, w, room);
  ctx.drawImage(page, x, y + status - progress * Math.max(0, page.height * k - room), w, page.height * k);
  if (head) ctx.drawImage(head, x, y + status, w, head.height * (w / head.width));
  ctx.restore();
}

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
function drawPhone(fc: FaceContext, paint: Paint): void {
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
  paint(sx, sy, s.w, s.h);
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
function drawBrowser(fc: FaceContext, url: string, paint: Paint): void {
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
  paint(x, y + BROWSER.bar, s.w, s.h);
  ctx.restore();
}
