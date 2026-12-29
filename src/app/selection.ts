/** Picking several cards at once, as in a file manager. */

/** The keys held during a click. */
export interface Held {
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

export const holds = (e: Held): boolean => e.ctrlKey || e.metaKey || e.shiftKey;

/**
 * What a click with a key held leaves picked, in deck order. Ctrl or Cmd adds or removes the card;
 * Shift picks all from `anchor` to it (with Ctrl too, adds them). `now` is what was picked before,
 * the one selected card included; at least one card stays. `current` is the one to show: the card
 * clicked, or when it was taken out, the picked one closest to it.
 */
export function pickCards(order: string[], now: string[], anchor: string | null, id: string, held: Held): { picked: string[]; current: string; anchor: string } {
  const at = order.indexOf(id);
  const toggle = held.ctrlKey || held.metaKey;
  const picked = new Set(now);
  let from = anchor !== null && order.includes(anchor) ? anchor : (now[0] ?? id);
  if (held.shiftKey) {
    const [a, b] = [order.indexOf(from), at].sort((x, y) => x - y);
    if (!toggle) picked.clear();
    for (const c of order.slice(a, b + 1)) picked.add(c);
  } else {
    from = id;
    if (!picked.delete(id) || !picked.size) picked.add(id);
  }
  const list = order.filter((c) => picked.has(c));
  const current = picked.has(id) ? id : list.reduce((best, c) => (Math.abs(order.indexOf(c) - at) < Math.abs(order.indexOf(best) - at) ? c : best));
  return { picked: list, current, anchor: from };
}

/** "3 to 6 and 9": card numbers in words, long runs as their two ends. */
export function numbersText(numbers: number[]): string {
  const parts: string[] = [];
  for (let i = 0; i < numbers.length; ) {
    let j = i;
    while (j + 1 < numbers.length && numbers[j + 1] === numbers[j] + 1) j++;
    if (j - i >= 3) parts.push(`${numbers[i]} to ${numbers[j]}`);
    else for (let k = i; k <= j; k++) parts.push(String(numbers[k]));
    i = j + 1;
  }
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] ?? '');
}
