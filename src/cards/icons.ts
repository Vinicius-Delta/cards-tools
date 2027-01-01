/**
 * The ready icons of the Icon grid: line drawings on a 24 x 24 square, the same for the card and for
 * the editor's picker.
 */
export const ICONS: Record<string, string> = {
  code: 'm8 7-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14',
  atom: 'M12 10.8a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4zM2.5 12a9.5 3.8 0 1 0 19 0a9.5 3.8 0 1 0-19 0zM7.25 3.77a3.8 9.5-30 1 0 9.5 16.46a3.8 9.5-30 1 0-9.5-16.46zM16.75 3.77a3.8 9.5 30 1 0-9.5 16.46a3.8 9.5 30 1 0 9.5-16.46z',
  cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  browser: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 9h18M6.5 6.5h.01M9.5 6.5h.01',
  play: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM10 8.5l6 3.5-6 3.5z',
  bolt: 'M13 2 4.5 13.5H11L10 22l8.5-11.5H12z',
  terminal: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM7 9l3 3-3 3M13 15h4',
  database: 'M4 6a8 3 0 1 0 16 0a8 3 0 1 0-16 0zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  globe: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM3 12h18M12 3c3 2.7 3 15.3 0 18M12 3c-3 2.7-3 15.3 0 18',
  cloud: 'M7 19a4.5 4.5 0 0 1-.500-8.97A6 6 0 0 1 18 10.5 4.3 4.3 0 0 1 17 19z',
  layers: 'm12 3 9 5-9 5-9-5zM3 13l9 5 9-5',
  phone: 'M9.5 2h5A2.5 2.5 0 0 1 17 4.5v15a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 7 19.5v-15A2.5 2.5 0 0 1 9.5 2zM11 18.5h2',
  palette: 'M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-1 1.6-2.1-.500-1.3.300-2.4 1.7-2.4h2.1c1.9 0 3.1-1.3 3.1-3.3C20.5 7.3 16.7 3.5 12 3.5zM7.6 11.5h.01M10.5 7.8h.01M14.8 8h.01',
  image: 'M5.5 4h13A2.5 2.5 0 0 1 21 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11A2.5 2.5 0 0 1 5.5 4zM8.5 8a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zM4 18l5-5 4 4 3-3 5 5',
  chart: 'M3 20h18M4 20v-9h4v9M10 20V4h4v16M16 20v-6h4v6',
  star: 'm12 3 2.7 5.6 6.1.800-4.5 4.2 1.1 6.1L12 16.8l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.800z',
  heart: 'M12 20S3.5 15 3.5 9A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8.5 2c0 6-8.5 11-8.5 11z',
  check: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM8 12.5l2.8 2.8L16.5 9.5',
};
export const ICON_NAMES = Object.keys(ICONS);

/** Strokes the icon `name` in a square of side `size` centred on (cx, cy). */
export function drawIcon(ctx: CanvasRenderingContext2D, name: string, cx: number, cy: number, size: number, color: string): void {
  if (!ICONS[name]) return;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);
  ctx.stroke(new Path2D(ICONS[name]));
  ctx.restore();
}
