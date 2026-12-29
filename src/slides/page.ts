/**
 * The page that reads a .pptx and draws its slides, one at a time, for the app to photograph
 * (electron/slides.ts). It runs on its own, in a window nobody sees, with no way out to the network:
 * the file is someone else's content.
 */
import { buildPresentation, parseZip, RECOMMENDED_ZIP_LIMITS, renderSlide, type PresentationData, type SlideHandle } from '@aiden0z/pptx-renderer';
import { readSlides } from './read';

declare global {
  interface Window {
    slidesFile: () => Promise<Uint8Array>;
    slides: {
      /** `total`: how many the file has, when not all of them are read. */
      open: () => Promise<{ width: number; height: number; total?: number; slides: Awaited<ReturnType<typeof readSlides>> }>;
      /** The page of a PDF comes back as its PNG; a slide is left on screen to be photographed. */
      draw: (i: number) => Promise<Uint8Array | void>;
    };
  }
}

let deck: PresentationData | null = null;
let drawn: SlideHandle | null = null;

const frames = (n: number): Promise<void> => new Promise((done) => (n ? requestAnimationFrame(() => void frames(n - 1).then(done)) : done()));
const pause = (ms: number): Promise<void> => new Promise((done) => window.setTimeout(done, ms));

window.slides = {
  async open() {
    const bytes = await window.slidesFile();
    const files = await parseZip(bytes.slice().buffer, RECOMMENDED_ZIP_LIMITS);
    deck = buildPresentation(files);
    return { width: deck.width, height: deck.height, slides: await readSlides(files, deck) };
  },
  async draw(i) {
    drawn?.dispose();
    document.body.replaceChildren();
    const charts = new Set<{ setOption: (o: object) => void }>();
    drawn = renderSlide(deck!, deck!.slides[i], { externalMedia: 'block', pdfjs: false, chartInstances: charts as never, onNodeError: (id, e) => console.warn(`slide ${i + 1}, ${id}: ${String(e)}`) });
    document.body.appendChild(drawn.element);
    await drawn.ready;
    await frames(2);
    // a chart draws itself in over a moment
    for (const c of charts) c.setOption({ animation: false });
    await Promise.all([...document.images].map((img) => img.decode().catch(() => undefined)));
    await document.fonts.ready;
    await pause(charts.size ? 1200 : 150);
    await frames(2);
  },
};
