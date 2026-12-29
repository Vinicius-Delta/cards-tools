/**
 * What is on each slide of a .pptx, for the card it becomes (project/from-slides.ts). The words come
 * from the slide's XML; positions that a placeholder takes from its layout come from the renderer's
 * model. Runs in the page that draws the slides (page.ts).
 */
import { parseZip, type PresentationData } from '@aiden0z/pptx-renderer';
import type { SlideInfo, SlidePart } from '../project/from-slides';

type Files = Awaited<ReturnType<typeof parseZip>>;
type Picture = SlideInfo['pictures'][number];

/** Elements by local name: the prefixes differ between the programs that write these files. */
const kids = (el: Element | undefined | null, name?: string): Element[] => (el ? [...el.children].filter((c) => !name || c.localName === name) : []);
const kid = (el: Element | undefined | null, ...path: string[]): Element | undefined => path.reduce<Element | undefined | null>((e, name) => kids(e, name)[0], el) ?? undefined;
const all = (el: Element, name: string): Element[] => [...el.getElementsByTagNameNS('*', name)];

interface Line {
  text: string;
  level: number;
  bullet: 'plain' | 'numbered' | null;
  /** Said outright on the paragraph that it has no bullet. */
  bare: boolean;
}

/** "•  Offline maps" typed by hand is a list item too. */
const TYPED = /^\s*(?:[•▪◦‣●○■–—-]|\d{1,2}[.)])\s+/;

function lineOf(p: Element): Line {
  let text = '';
  for (const r of kids(p)) {
    if (r.localName === 'r') text += kid(r, 't')?.textContent ?? '';
    else if (r.localName === 'br') text += ' ';
    else if (r.localName === 'fld' && !/^(slidenum|datetime)/.test(r.getAttribute('type') ?? '')) text += kid(r, 't')?.textContent ?? '';
  }
  text = text.replace(/\s+/g, ' ').trim();
  const pr = kid(p, 'pPr');
  let bullet: Line['bullet'] = kid(pr, 'buAutoNum') ? 'numbered' : kid(pr, 'buChar') || kid(pr, 'buBlip') ? 'plain' : null;
  const typed = TYPED.exec(text);
  if (typed) {
    bullet ??= /\d/.test(typed[0]) ? 'numbered' : 'plain';
    text = text.slice(typed[0].length);
  }
  return { text, level: Number(pr?.getAttribute('lvl') ?? 0), bullet, bare: !!kid(pr, 'buNone') };
}

/** A text box's paragraphs as lists and runs of text. `body`: a placeholder that bullets by itself. */
function partsOf(lines: Line[], body: boolean): SlidePart[] {
  const full = lines.filter((l) => l.text);
  const bulleted = (l: Line): Line['bullet'] => l.bullet ?? (body && !l.bare && full.length > 1 ? 'plain' : null);
  // short lines with no punctuation, one under another, are a list even without marks
  if (full.length > 2 && full.every((l) => !bulleted(l) && l.text.length <= 60 && !/[.!?:;,]$/.test(l.text))) return [{ kind: 'list', style: 'plain', items: full.map((l) => l.text) }];
  const out: SlidePart[] = [];
  for (const l of full) {
    const style = bulleted(l);
    const last = out[out.length - 1];
    if (!style) out.push({ kind: 'text', body: l.text });
    else if (last?.kind === 'list' && last.style === style) last.items.push(l.text);
    else out.push({ kind: 'list', style, items: [l.text] });
  }
  return out;
}

/** The largest text size a shape sets, in points; 18 when it says nothing. */
const sizeOf = (sp: Element): number => Math.max(0, ...[...all(sp, 'rPr'), ...all(sp, 'defRPr')].map((r) => Number(r.getAttribute('sz') ?? 0) / 100)) || 18;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Words {
  sp: Element;
  at: Box;
  ph: string | null;
  lines: Line[];
}

/** A part of the package, from a path relative to the slide. */
function target(slidePath: string, to: string): string {
  if (to.startsWith('/')) return to.slice(1);
  const out = slidePath.split('/').slice(0, -1);
  for (const part of to.split('/')) {
    if (part === '..') out.pop();
    else if (part !== '.') out.push(part);
  }
  return out.join('/');
}

const USABLE = /\.(png|jpe?g|gif|svg|webp)$/i;

/** The picture as the slide shows it: cropped, when it was cropped there. */
async function cropped(bytes: Uint8Array, name: string, src: Element | undefined): Promise<Picture> {
  const side = (k: string): number => Math.max(0, Number(src?.getAttribute(k) ?? 0) / 100_000);
  const [l, t, r, b] = [side('l'), side('t'), side('r'), side('b')];
  if (l + t + r + b < 0.005 || l + r >= 0.95 || t + b >= 0.95 || /\.(gif|svg)$/i.test(name)) return { name, bytes };
  const image = await createImageBitmap(new Blob([bytes as BlobPart]));
  const w = Math.max(1, Math.round(image.width * (1 - l - r)));
  const h = Math.max(1, Math.round(image.height * (1 - t - b)));
  const canvas = new OffscreenCanvas(w, h);
  canvas.getContext('2d')!.drawImage(image, image.width * l, image.height * t, w, h, 0, 0, w, h);
  image.close();
  const jpeg = /\.jpe?g$/i.test(name);
  const blob = await canvas.convertToBlob({ type: jpeg ? 'image/jpeg' : 'image/png', quality: 0.92 });
  return { name: jpeg ? name : name.replace(/\.[a-z]+$/i, '.png'), bytes: new Uint8Array(await blob.arrayBuffer()) };
}

export async function readSlides(files: Files, deck: PresentationData): Promise<SlideInfo[]> {
  const out: SlideInfo[] = [];
  const area = deck.width * deck.height;
  for (const [i, slide] of deck.slides.entries()) {
    const xml = files.slides.get(slide.slidePath);
    const root = xml ? new DOMParser().parseFromString(xml, 'application/xml').documentElement : null;
    const info: SlideInfo = { n: i + 1, hidden: !!slide.hidden, title: '', parts: [], pictures: [], otherPictures: 0, chart: false, table: false, diagram: false, embedded: false };
    out.push(info);
    if (!root) continue;
    const placed = new Map(slide.nodes.map((node) => [String(node.id), { x: node.position.x, y: node.position.y, w: node.size.w, h: node.size.h }]));
    const words: Words[] = [];
    const pictures: { at: Box; path: string; crop?: Element }[] = [];
    let shapes = 0;
    let arrows = 0;

    const walk = (tree: Element, within?: Box): void => {
      for (const el of kids(tree)) {
        // newer features come wrapped, with a plain version for programs that do not know them
        if (el.localName === 'AlternateContent') {
          walk(kid(el, 'Fallback') ?? kid(el, 'Choice') ?? el, within);
          continue;
        }
        const own = all(el, 'cNvPr')[0];
        if (!own || own.getAttribute('hidden') === '1') continue;
        const at = within ?? placed.get(own.getAttribute('id') ?? '') ?? { x: 0, y: 0, w: 0, h: 0 };
        if (el.localName === 'grpSp') walk(el, at);
        else if (el.localName === 'cxnSp') arrows++;
        else if (el.localName === 'graphicFrame') {
          const uri = all(el, 'graphicData')[0]?.getAttribute('uri') ?? '';
          if (uri.includes('chart')) info.chart = true;
          else if (uri.includes('table')) info.table = true;
          else if (uri.includes('diagram')) info.diagram = true;
          else info.embedded = true;
        } else if (el.localName === 'pic') {
          const nv = kid(el, 'nvPicPr', 'nvPr');
          if (kid(nv, 'videoFile') || kid(nv, 'audioFile')) info.embedded = true;
          const blip = kid(el, 'blipFill', 'blip');
          const rel = blip && slide.rels.get(blip.getAttribute('r:embed') ?? '');
          if (rel) pictures.push({ at, path: target(slide.slidePath, rel.target), crop: kid(el, 'blipFill', 'srcRect') });
        } else if (el.localName === 'sp') {
          const ph = all(el, 'ph')[0];
          const kind = ph ? (ph.getAttribute('type') ?? 'body') : null;
          const lines = kids(kid(el, 'txBody'), 'p').map(lineOf);
          const prst = kid(el, 'spPr', 'prstGeom')?.getAttribute('prst') ?? '';
          const textBox = all(el, 'cNvSpPr')[0]?.getAttribute('txBox') === '1';
          if (!ph && !textBox) {
            if (/arrow|chevron|connector/i.test(prst)) arrows++;
            // a bar or a background across the slide is decoration, not a part of a drawing
            if (at.w * at.h < area * 0.25 && Math.min(at.w, at.h) > deck.height * 0.05) shapes++;
          }
          if (lines.some((l) => l.text) && kind !== 'dt' && kind !== 'ftr' && kind !== 'sldNum') words.push({ sp: el, at, ph: kind, lines });
        }
      }
    };
    walk(kid(root, 'cSld', 'spTree') ?? root);
    info.diagram ||= (arrows > 0 && shapes >= 3) || shapes >= 6;

    // in reading order: by rows, then from the left
    const row = deck.height * 0.06;
    words.sort((a, b) => (Math.abs(a.at.y - b.at.y) > row ? a.at.y - b.at.y : a.at.x - b.at.x));
    let head = words.find((w) => w.ph === 'title' || w.ph === 'ctrTitle');
    if (!head) {
      // without a title placeholder: the biggest short text near the top
      const rest = words.filter((w) => w.at.y < deck.height * 0.6 && w.lines.filter((l) => l.text).map((l) => l.text).join(' ').length <= 80 && !w.lines.some((l) => l.bullet));
      head = rest.sort((a, b) => sizeOf(b.sp) - sizeOf(a.sp) || a.at.y - b.at.y)[0];
    }
    if (head) info.title = head.lines.map((l) => l.text).filter(Boolean).join(' ');
    for (const w of words) {
      if (w === head) continue;
      // a small line at the very foot is a footer typed as a text box
      if (!w.ph && w.at.y > deck.height * 0.9 && sizeOf(w.sp) <= 12) continue;
      info.parts.push(...partsOf(w.lines, w.ph === 'body' || w.ph === 'obj'));
    }

    for (const p of pictures) {
      // logos and marks are not the slide's picture
      if (p.at.w * p.at.h < area * 0.04) continue;
      const bytes = deck.media.get(p.path) ?? files.media.get(p.path);
      const name = p.path.split('/').pop()!;
      if (!bytes || !USABLE.test(name)) info.otherPictures++;
      else info.pictures.push(await cropped(bytes, name, p.crop));
    }
  }
  return out;
}
