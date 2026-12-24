/**
 * Repeated frames are left out of a GIF, which loses how long the last one stays. This writes that
 * back: the last frame lasts whatever makes the loop `total` hundredths of a second long.
 */
export function setGifLength(gif: Buffer, total: number): void {
  const colors = (flags: number): number => (flags & 0x80 ? 3 << ((flags & 7) + 1) : 0);
  /** Past a run of data blocks, each led by its length and ended by an empty one. */
  const skip = (at: number): number => {
    while (at < gif.length && gif[at] !== 0) at += gif[at] + 1;
    return at + 1;
  };
  const delays: number[] = [];
  let at = 13 + colors(gif[10]);
  while (at < gif.length && gif[at] !== 0x3b) {
    if (gif[at] === 0x21) {
      if (gif[at + 1] === 0xf9) delays.push(at + 4);
      at = skip(at + 2);
    } else if (gif[at] === 0x2c) at = skip(at + 10 + colors(gif[at + 9]) + 1);
    else throw new Error('Unexpected data in the GIF');
  }
  const last = delays.pop();
  if (last === undefined) return;
  const before = delays.reduce((sum, d) => sum + gif.readUInt16LE(d), 0);
  gif.writeUInt16LE(Math.min(0xffff, Math.max(1, total - before)), last);
}
