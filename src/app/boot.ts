/**
 * The moment the splash gives way to the editor. What nobody waits for, like the pictures of the
 * opening looks, is drawn after it, so it does not hold the splash up.
 */
let done: () => void;
export const whenBooted = new Promise<void>((resolve) => (done = resolve));
export const booted = (): void => done();
// without the desktop app there is no splash, and nothing to wait for; with it, never for long
if (typeof window !== 'undefined') window.setTimeout(booted, window.api ? 20_000 : 0);
