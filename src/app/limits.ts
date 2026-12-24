/**
 * The character counter of a card's headline and text: whether what is typed is cut, and the length
 * that is safe to type. Both are measured by laying the card out as it is drawn, so they follow the
 * layout, the fonts, the text size and whatever else is on the card.
 */
import { rendererFor, templateBlocks } from '../cards';
import { cutTexts } from '../cards/compose';
import { fitCoverTitle, fitTagline } from '../cards/cover';
import { fitBody, fitTitle } from '../cards/full-image';
import { faceSize, PAD, rng } from '../cards/kit';
import type { FaceContext } from '../cards/types';
import { typeface } from '../engine/fonts';
import { FORMAT_SIZE, type Format } from '../engine/types';
import type { Project, ProjectCard } from '../project/schema';

type Data = Record<string, unknown>;

/** Everyday words of a Portuguese case study, short and long ones in about the mix a sentence has. */
const WORDS = (
  'a o e de do da em um uma no na os as que por com sem para mais mas se não já só ' +
  'como onde hoje toda cada nosso nossa time tela fluxo passo dados teste meta app site ' +
  'pedido compra conta busca cartão preço prazo loja marca texto botão etapa versão mapa ' +
  'semanas pessoas cliente produto projeto pesquisa entrega checkout cadastro pagamento ' +
  'entender reduzir aumentar lançamos testamos cortamos mapeamos redesenhamos entrevistamos ' +
  'aplicativo protótipos resultado operação conversão abandono navegação informação ' +
  'experiência atendimento usabilidade onboarding delivery desenvolvimento acessibilidade ' +
  'funcionalidades personalização responsabilidade internacionalização'
).split(' ');
/** Long words waste the most room at the ends of lines: the samples lean on them. */
const LONG = WORDS.filter((w) => w.length >= 9);

const SAMPLES = 60;
const MOST_WORDS = 220;
/** Longer than any header or footer that fits. */
const MOST_CHARS = 240;
const videoSize = (f: Format | undefined): { width: number } => FORMAT_SIZE[f ?? '9:16'];

let scratch: CanvasRenderingContext2D | null = null;

function faceFor(project: Project, card: ProjectCard): FaceContext {
  scratch ??= document.createElement('canvas').getContext('2d')!;
  return {
    ...faceSize(project.format),
    ctx: scratch,
    theme: project.theme.palettes[card.palette] ?? Object.values(project.theme.palettes)[0],
    type: typeface(project.fonts),
    brand: project.header.brand,
    footer: project.header.footer,
    index: 0,
    total: 1,
  };
}

const blocksOf = (card: ProjectCard) => card.blocks ?? templateBlocks(card.type);

/** The fields of this card that get a counter. */
export function countedFields(card: ProjectCard): string[] {
  const blocks = blocksOf(card);
  if (blocks) return [...(blocks.includes('title') ? ['title'] : []), ...(blocks.includes('text') ? ['body'] : [])];
  return card.type === 'full-image' ? ['title', 'body'] : card.type === 'cover' ? ['title', 'tagline'] : [];
}

/** Whether `key` loses its end with the card holding `data`. */
function isCut(fc: FaceContext, card: ProjectCard, data: Data, key: string): boolean {
  const blocks = blocksOf(card);
  if (blocks) return !!cutTexts(fc, data, blocks)[key as 'title' | 'body'];
  const text = String(data[key] ?? '');
  if (!text) return false;
  const fit = card.type === 'cover' ? (key === 'title' ? fitCoverTitle : fitTagline) : key === 'title' ? fitTitle : fitBody;
  return fit(fc, text).cut;
}

const dataOf = (card: ProjectCard): Data => ({ ...(rendererFor(card).defaults as Data), ...card.data });

export const cutNow = (project: Project, card: ProjectCard, key: string): boolean => isCut(faceFor(project, card), card, dataOf(card), key);

const known = new Map<string, number>();
/** How long one stretch of measuring may hold up the typing, in milliseconds. */
const SLICE = 8;

/**
 * The most characters that are not cut, whatever the words: the shortest of many sample texts that
 * was cut, taken down to a multiple of five. A text above it may still fit. It takes many layouts, so
 * it is worked out a slice at a time; `done` is told once. Returns what stops it.
 */
export function safeLength(project: Project, card: ProjectCard, key: string, epoch: number, done: (length: number) => void): () => void {
  const data = dataOf(card);
  const { [key]: _own, image: _image, kicker: _kicker, line: _line, ...rest } = data;
  const at = JSON.stringify([epoch, card.type, blocksOf(card), project.format, project.fonts, key, rest]);
  const found = known.get(at);
  if (found !== undefined) {
    done(found);
    return () => {};
  }
  const random = rng(20261224);
  let shortest = Infinity;
  let s = 0;
  const sample = (fc: FaceContext): void => {
    const words = Array.from({ length: MOST_WORDS }, () => {
      const from = random() < 0.3 ? LONG : WORDS;
      return from[Math.floor(random() * from.length)];
    });
    const text = (n: number): string => words.slice(0, n).join(' ').replace(/^./, (c) => c.toUpperCase());
    // only a text shorter than the shortest cut so far can lower it
    let high = MOST_WORDS;
    while (high > 1 && text(high - 1).length >= shortest) high--;
    if (!isCut(fc, card, { ...data, [key]: text(high) }, key)) return;
    let low = 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (isCut(fc, card, { ...data, [key]: text(mid) }, key)) high = mid;
      else low = mid + 1;
    }
    shortest = Math.min(shortest, text(low).length);
  };
  let timer = 0;
  const slice = (): void => {
    const until = performance.now() + SLICE;
    const fc = faceFor(project, card);
    while (s < SAMPLES && performance.now() < until) {
      sample(fc);
      s++;
    }
    if (s < SAMPLES) {
      timer = window.setTimeout(slice, 0);
      return;
    }
    // one step of five in hand, for words longer or wider than the samples'
    const length = shortest === Infinity ? 0 : Math.max(0, Math.floor((shortest - 1) / 5) * 5 - 5);
    if (known.size > 300) known.clear();
    known.set(at, length);
    done(length);
  };
  timer = window.setTimeout(slice, 0);
  return () => window.clearTimeout(timer);
}

// ---- the deck's header and footer ----------------------------------------------------------------

export type ChromeKey = 'brand' | 'suffix' | 'footer';

/** Whether the video's header is wider than the frame: it is centred and never shrinks there. */
function headerOver(project: Project, brand: string, suffix: string): boolean {
  const type = typeface(project.fonts);
  const ctx = scratch!;
  const lead = brand.trim() && suffix.trim() ? `${brand.trim()} ` : brand.trim();
  ctx.font = type.title(700, 46);
  const first = ctx.measureText(lead).width;
  ctx.font = type.body(400, 46);
  return first + ctx.measureText(suffix.trim()).width > videoSize(project.format).width - 96;
}

/** Where `text` in this field would lose its end: on the cards, in the video's header, or nowhere. */
export function chromeCut(project: Project, key: ChromeKey, text: string): 'card' | 'video' | null {
  scratch ??= document.createElement('canvas').getContext('2d')!;
  const ctx = scratch;
  const type = typeface(project.fonts);
  const { brand, footer } = project.header;
  const room = faceSize(project.format).w - PAD * 2;
  // as the card sets them (cards/kit.ts). A name that passes here is short for the video's header too.
  if (key === 'brand') {
    ctx.font = type.body(600, 32);
    return ctx.measureText(text).width > room * 0.4 ? 'card' : null;
  }
  if (key === 'footer') {
    ctx.font = type.body(500, 28);
    return ctx.measureText([brand, text.trim()].filter(Boolean).join(' · ')).width > room ? 'card' : null;
  }
  // the header as a whole is counted on the part after the name, which is the one added to it
  return headerOver(project, brand, text) ? 'video' : null;
}

/** The length that is safe to type in a header or footer field, measured like the other counters. */
export function chromeLimit(project: Project, key: ChromeKey): number {
  const random = rng(20261224);
  let shortest = Infinity;
  for (let s = 0; s < SAMPLES; s++) {
    let sample = '';
    while (sample.length < MOST_CHARS) sample += `${sample ? ' ' : ''}${WORDS[Math.floor(random() * WORDS.length)]}`;
    sample = sample.replace(/^./, (c) => c.toUpperCase());
    let low = 1;
    let high = Math.min(sample.length, shortest);
    if (high === sample.length && !chromeCut(project, key, sample)) continue;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (chromeCut(project, key, sample.slice(0, mid))) high = mid;
      else low = mid + 1;
    }
    shortest = Math.min(shortest, low);
  }
  return shortest === Infinity ? MOST_CHARS : Math.max(0, Math.floor((shortest - 1) / 5) * 5);
}
