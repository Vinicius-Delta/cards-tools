import { drawIcon, ICON_NAMES } from '../icons';
import { clamp01, easeOutBack, ellipsize, roundRect, win, withAlpha } from '../kit';
import { frameOf, loadPicture, type Picture } from '../picture';
import type { SmallBlock } from './types';

interface Item {
  /** A ready icon's name; '' for none. */
  icon: string;
  /** A picture of the user's own, which stands for the icon. */
  image: string;
  label: string;
}

export const MAX_ICONS = 9;
const START = 0.25;
const STEP = 0.11;
const POP = 0.45;
/** The icon comes in this long after its tile, and takes this long. */
const ICON_LATE = 0.12;
const ICON_POP = 0.35;
const GAP = 24;

const item = (icon: string, label: string): Item => ({ icon, image: '', label });

/** Up to nine tiles, each an icon over a name, that pop in one after the other. */
export const iconGrid: SmallBlock = {
  kind: 'icongrid',
  label: 'Icon grid',
  large: false,
  fields: [
    {
      key: 'icons',
      label: 'Items',
      kind: 'list',
      itemLabel: 'Item',
      max: MAX_ICONS,
      columns: '36px 1fr',
      hint: `Up to ${MAX_ICONS} items.`,
      item: {
        key: '',
        label: 'Item',
        kind: 'group',
        fields: [
          { key: 'icon', label: 'Icon', kind: 'select', options: ['', ...ICON_NAMES], icons: true },
          { key: 'image', label: 'Image', kind: 'image', withIcon: true },
          { key: 'label', label: 'Name', kind: 'text' },
        ],
      },
    },
  ],
  defaults: {
    icons: [item('code', 'TypeScript'), item('atom', 'React'), item('cube', 'Three.js'), item('browser', 'Electron'), item('play', 'ffmpeg'), item('bolt', 'Vite')],
  },
  duration(d) {
    return d.icons.length ? START + STEP * (Math.min(d.icons.length, MAX_ICONS) - 1) + POP + 0.2 : 0;
  },
  async prepare(d): Promise<(Picture | null)[]> {
    return Promise.all((d.icons as Item[]).map((it) => (it.image ? loadPicture(it.image).catch(() => null) : null)));
  },
  draw(fc, d, t, flow, col) {
    const { ctx, theme } = fc;
    const items = (d.icons as Item[]).slice(0, MAX_ICONS);
    const n = items.length;
    if (!n) return flow.y;
    const pictures = (fc.assets?.icongrid ?? []) as (Picture | null)[];
    // a wide column holds up to six in one row; a narrow one, two or three
    const wide = fc.w > fc.h && !col.split;
    const cols = wide ? (n <= 6 ? n : 5) : n <= 4 ? 2 : 3;
    const rows = Math.ceil(n / cols);
    // a few tiles on a wide card are no wider than those of five
    let across = wide ? Math.max(cols, 5) : cols;
    const widthOf = (count: number): number => (col.w - GAP * (count - 1)) / count;
    const usualWidth = widthOf(across);
    const k = fc.type.k;
    // and wider than that for names that would lose their end
    ctx.font = fc.type.body(600, 30 * k);
    const longest = Math.max(...items.map((it) => ctx.measureText(it.label).width));
    while (across > cols && longest > widthOf(across) - 28) across--;
    const tw = widthOf(across);
    const top = flow.after === null ? 220 : flow.y + (wide ? 30 : 50);
    const height = col.bottom - 10 - top;
    // tiles give way to the text around them, down to this before the text gets less room
    const most = usualWidth * (col.measure ? 0.7 : 0.95);
    const th = Math.max(72, Math.min(most, (height - GAP * (rows - 1)) / rows));
    const total = rows * th + (rows - 1) * GAP;
    // the last thing on a wide card sits in the middle of what is left
    const y0 = wide && col.last ? top + Math.max(0, (height - total) / 2) : top;
    const usual = Math.max(38, Math.min(50, th * 0.19)) * k;
    let size = usual;
    ctx.font = fc.type.body(600, size);
    while (size > 30 * k && items.some((it) => ctx.measureText(it.label).width > tw - 28)) ctx.font = fc.type.body(600, (size -= 2));
    if (fc.report) {
      if (items.some((it) => ellipsize(ctx, it.label, tw - 28) !== it.label)) fc.report.list = true;
      fc.report.packed = Math.min(1, size / usual);
    }

    items.forEach((it, i) => {
      const row = Math.floor(i / cols);
      const inRow = row === rows - 1 ? n - cols * row : cols;
      // a row that is not full sits in the middle
      const x = col.x + (col.w - (inRow * tw + (inRow - 1) * GAP)) / 2 + (i - row * cols) * (tw + GAP);
      const y = y0 + row * (th + GAP);
      const start = START + i * STEP;
      const p = win(t, start, POP);
      if (p <= 0) return;
      const sc = 0.55 + 0.45 * easeOutBack(p);
      ctx.save();
      ctx.globalAlpha = clamp01(p * 2.5);
      ctx.translate(x + tw / 2, y + th / 2);
      ctx.scale(sc, sc);
      ctx.translate(-tw / 2, -th / 2);
      roundRect(ctx, 0, 0, tw, th, Math.min(36, th / 4));
      ctx.fillStyle = withAlpha(theme.ink, 0.1);
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = withAlpha(theme.ink, 0.38);
      ctx.stroke();

      const picture = it.image ? pictures[i] : null;
      const has = !!picture || !!it.icon;
      // the icon gives way to the name on a short tile
      const side = Math.max(0, Math.min(th * 0.4, 128, th - size - 42));
      const gy = (th - side - size - 18) / 2;
      const q = win(t, start + ICON_LATE, ICON_POP);
      if (has && q > 0) {
        const s = side * (0.4 + 0.6 * easeOutBack(q));
        const cy = gy + side / 2;
        if (picture) {
          const still = frameOf(picture, fc.clock ?? t);
          const fit = s / Math.max(still.width, still.height);
          const [w, h] = [still.width * fit, still.height * fit];
          ctx.save();
          roundRect(ctx, tw / 2 - w / 2, cy - h / 2, w, h, Math.min(w, h) * 0.22);
          ctx.clip();
          ctx.drawImage(still, tw / 2 - w / 2, cy - h / 2, w, h);
          ctx.restore();
        } else drawIcon(ctx, it.icon, tw / 2, cy, s, theme.ink);
      }
      ctx.fillStyle = theme.ink;
      ctx.textAlign = 'center';
      ctx.font = fc.type.body(600, size);
      ctx.fillText(ellipsize(ctx, it.label, tw - 28), tw / 2, has ? gy + side + 18 + size * 0.8 : th / 2 + size * 0.35);
      ctx.restore();
    });
    return y0 + total;
  },
};
