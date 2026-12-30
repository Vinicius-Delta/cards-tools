/**
 * PNGs for the pictures on screen, made off the main thread by a few workers at once. The files that
 * are exported are made by `pngOf` (preview.ts).
 */
const SOURCE = `onmessage = async (e) => {
  const { id, bitmap } = e.data;
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    bitmap.close();
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    postMessage({ id, data: await blob.arrayBuffer() });
  } catch (err) {
    postMessage({ id, error: String(err) });
  }
};`;

interface Waiting {
  done: (png: Uint8Array) => void;
  fail: (err: Error) => void;
}

const waiting = new Map<number, Waiting>();
let workers: Worker[] = [];
let sent = 0;

function start(): void {
  const url = URL.createObjectURL(new Blob([SOURCE], { type: 'text/javascript' }));
  workers = Array.from({ length: Math.max(1, Math.min(4, navigator.hardwareConcurrency - 1)) }, () => {
    const w = new Worker(url);
    w.onmessage = (e: MessageEvent<{ id: number; data?: ArrayBuffer; error?: string }>) => {
      const for_ = waiting.get(e.data.id);
      waiting.delete(e.data.id);
      if (e.data.data) for_?.done(new Uint8Array(e.data.data));
      else for_?.fail(new Error(e.data.error));
    };
    return w;
  });
}

/** The canvas as it is at the moment of the call: it may be drawn over right after. */
export async function screenPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const taken = createImageBitmap(canvas);
  if (!workers.length) start();
  const bitmap = await taken;
  const id = sent++;
  return new Promise((done, fail) => {
    waiting.set(id, { done, fail });
    workers[id % workers.length].postMessage({ id, bitmap }, [bitmap]);
  });
}
