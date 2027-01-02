/** The five colors of a picture, read in the app: see project/palette.ts. */
import { frameOf, loadPicture } from '../cards/picture';
import { paletteFromPixels } from '../project/palette';

export async function colorsOfPicture(url: string): Promise<string[] | null> {
  const still = frameOf(await loadPicture(url));
  const k = Math.min(1, 200 / Math.max(still.width, still.height, 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(still.width * k));
  canvas.height = Math.max(1, Math.round(still.height * k));
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(still, 0, 0, canvas.width, canvas.height);
  return paletteFromPixels(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
}
