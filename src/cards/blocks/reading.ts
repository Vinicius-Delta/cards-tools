/** Seconds to read a headline or a paragraph: a moment to notice it, then 0.15 s a word, never under 1.2 s. */
export function readingTime(text: unknown): number {
  const words = String(text ?? '')
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  return words ? Math.max(1.2, 0.3 + 0.15 * words) : 0;
}
