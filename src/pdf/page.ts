/**
 * The page that reads a PDF and draws its pages (electron/slides.ts). Like the PowerPoint one it
 * runs on its own, in a window nobody sees, with no way out to the network: the file is someone
 * else's content.
 */
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { readPages } from './read';

GlobalWorkerOptions.workerSrc = workerUrl;

/** The longest side of a page picture. */
const SIDE = 1920;
/** A card deck does not take a book. */
const MOST_PAGES = 100;

/** Fonts, character maps and picture decoders, copied beside the page by the build. */
const data = (folder: string): string => new URL(`./pdfjs/${folder}/`, document.baseURI).href;

let doc: PDFDocumentProxy | null = null;
/** The last page drawn: a page with pictures is drawn to read it and again to show it. */
let last: { n: number; canvas: HTMLCanvasElement; scale: number } | null = null;

async function draw(n: number): Promise<NonNullable<typeof last>> {
  if (last?.n === n) return last;
  const page = await doc!.getPage(n);
  const one = page.getViewport({ scale: 1 });
  const scale = SIDE / Math.max(one.width, one.height);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return (last = { n, canvas, scale });
}

const png = (canvas: HTMLCanvasElement): Promise<Uint8Array> =>
  new Promise((resolve, reject) => canvas.toBlob((b) => (b ? void b.arrayBuffer().then((a) => resolve(new Uint8Array(a))) : reject(new Error('A page could not be drawn'))), 'image/png'));

window.slides = {
  async open() {
    const bytes = await window.slidesFile();
    const task = getDocument({
      data: bytes.slice(),
      cMapUrl: data('cmaps'),
      cMapPacked: true,
      standardFontDataUrl: data('standard_fonts'),
      wasmUrl: data('wasm'),
      iccUrl: data('iccs'),
      enableXfa: false,
      maxImageSize: 60_000_000,
    });
    doc = await task.promise.catch((e: { name?: string }) => {
      throw new Error(e?.name === 'PasswordException' ? 'That PDF is locked with a password' : 'That file could not be read as a PDF');
    });
    const count = Math.min(doc.numPages, MOST_PAGES);
    const slides = await readPages(doc, count, async (n, box) => {
      const { canvas, scale } = await draw(n);
      const x = Math.max(0, Math.round(box.x * scale));
      const y = Math.max(0, Math.round(box.y * scale));
      const part = document.createElement('canvas');
      part.width = Math.max(1, Math.min(canvas.width - x, Math.round(box.w * scale)));
      part.height = Math.max(1, Math.min(canvas.height - y, Math.round(box.h * scale)));
      part.getContext('2d')!.drawImage(canvas, x, y, part.width, part.height, 0, 0, part.width, part.height);
      return png(part);
    });
    return { width: 0, height: 0, slides, total: doc.numPages };
  },
  async draw(i) {
    return png((await draw(i + 1)).canvas);
  },
};
