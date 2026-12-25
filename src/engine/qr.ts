/** The QR code of a link, as rows of dark and light modules. */
import qrcode from 'qrcode-generator';

// letters beyond ASCII go in as UTF-8, which is what phones read
qrcode.stringToBytes = (s) => Array.from(new TextEncoder().encode(s));

/** What the code holds: the link with the scheme a phone needs to open it. */
export function qrLink(url: string): string {
  const link = url.trim();
  if (!link || /^([a-z][a-z0-9+.-]*:\/\/|mailto:|tel:)/i.test(link)) return link;
  return /^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(link) ? `mailto:${link}` : `https://${link}`;
}

/** Null without a link, or with one too long for any code. */
export function qrModules(url: string): boolean[][] | null {
  const link = qrLink(url);
  if (!link) return null;
  try {
    const code = qrcode(0, 'M');
    code.addData(link);
    code.make();
    const n = code.getModuleCount();
    return Array.from({ length: n }, (_, row) => Array.from({ length: n }, (_, col) => code.isDark(row, col)));
  } catch {
    return null;
  }
}

/** Draws the modules in a square of `size` at (x, y), on whole pixels so that the edges stay sharp. */
export function drawQr(ctx: CanvasRenderingContext2D, modules: boolean[][], x: number, y: number, size: number, color: string): void {
  const n = modules.length;
  const at = (i: number): number => Math.round((i * size) / n);
  ctx.fillStyle = color;
  modules.forEach((row, r) => {
    row.forEach((dark, c) => {
      if (dark) ctx.fillRect(Math.round(x) + at(c), Math.round(y) + at(r), at(c + 1) - at(c), at(r + 1) - at(r));
    });
  });
}
