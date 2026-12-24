/** A web page shown inside the Device block: what is recorded of it, and at what size. */

export type SiteDevice = 'phone' | 'browser';

/**
 * `css` is the size the page is laid out at; `out` the pixels of one screen of the recording, which
 * is the screen of the drawn frame (the phone keeps room above it for a status bar).
 */
export const SITE_SCREEN = {
  phone: { css: { w: 390, h: 771 }, out: { w: 528, h: 1044 }, screens: 7 },
  browser: { css: { w: 1040, h: 608 }, out: { w: 1040, h: 608 }, screens: 8 },
} as const;

export const SITE_SECONDS = { min: 2, max: 15, fallback: 4 };

export interface SiteCapture {
  /** JPEG, the page from the top down, one screen wide. */
  page: Uint8Array;
  /** PNG of a header that stays on top while the page scrolls; null if it has none. */
  head: Uint8Array | null;
  /** The address the recording was made at. */
  url: string;
  /** Only the first screen was asked for. */
  still: boolean;
  /** There was nothing to scroll. */
  short: boolean;
}

/** What was typed as a web address that can be opened; null for anything but http and https. */
export function pageUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  const local = /^(localhost|127\.|\[::1\])/i.test(text);
  const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `${local ? 'http' : 'https'}://${text}`;
  try {
    const u = new URL(full);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

/** The address as the browser frame shows it. Never the query or fragment: they can carry a session. */
export function shownAddress(url: string): string {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/$/, '');
    return u.host.replace(/^www\./, '') + (path.length <= 24 ? path : '');
  } catch {
    return url;
  }
}

/** Seconds one screen after another takes by default: a little over one each. */
export const secondsFor = (pageHeight: number, screenHeight: number): number =>
  Math.min(10, Math.max(3, Math.round((pageHeight / screenHeight) * 1.1)));
