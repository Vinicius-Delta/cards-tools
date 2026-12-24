/** Whether a card's headline is too long for it, measured as the card draws it. */
import { rendererFor, templateBlocks } from '../cards';
import { headlineCut } from '../cards/compose';
import { fitTitle } from '../cards/full-image';
import { faceSize } from '../cards/kit';
import type { FaceContext } from '../cards/types';
import { typeface } from '../engine/fonts';
import type { Project, ProjectCard } from '../project/schema';

let scratch: CanvasRenderingContext2D | null = null;

export function cardHeadlineCut(project: Project, card: ProjectCard): boolean {
  const data = { ...(rendererFor(card).defaults as Record<string, unknown>), ...card.data };
  const blocks = card.blocks ?? templateBlocks(card.type);
  if (blocks ? !blocks.includes('title') : card.type !== 'full-image') return false;
  scratch ??= document.createElement('canvas').getContext('2d')!;
  const fc: FaceContext = {
    ...faceSize(project.format),
    ctx: scratch,
    theme: project.theme.palettes[card.palette] ?? Object.values(project.theme.palettes)[0],
    type: typeface(project.fonts),
    brand: project.header.brand,
    footer: project.header.footer,
    index: 0,
    total: 1,
  };
  return blocks ? headlineCut(fc, data, blocks) : fitTitle(fc, String(data.title ?? '')).cut;
}
