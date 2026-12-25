export const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** Normalised progress of t inside [a, b], clamped to 0..1. */
export const seg = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));

export const easeInCubic = (t: number): number => t * t * t;
export const easeOutCubic = (x: number): number => 1 - Math.pow(1 - x, 3);

export const easeInOutCubic = (x: number): number =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

export const lerp = (a: number, b: number, x: number): number => a + (b - a) * x;
