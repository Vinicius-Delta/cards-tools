/**
 * TEMPORARY: the knobs of the spell card's foil, there to find the right values by eye. Once they are
 * picked, they become constants in foil.ts and this file, its fields and app/FoilTune.tsx go. A card
 * keeps them together in `data.foilTune`; without it the card is drawn exactly as before.
 */
export interface Tune {
  /** How strong the whole foil is, in percent. */
  intensity: number;
  /** The colors of the rainbow: 0 is silver. */
  rainbow: number;
  /** The metal flakes and the stars under the passing light. */
  glints: number;
  /** Of the art under the foil. */
  contrast: number;
  /** The passing light: how strong, how fast, at what angle and how wide. */
  sweep: number;
  speed: number;
  angle: number;
  width: number;
}

export const TUNE_KNOBS: { key: keyof Tune; label: string; min: number; max: number; step: number; unit: string; base: number }[] = [
  { key: 'intensity', label: 'Intensity', min: 40, max: 200, step: 5, unit: '%', base: 100 },
  { key: 'rainbow', label: 'Rainbow', min: 0, max: 200, step: 5, unit: '%', base: 100 },
  { key: 'glints', label: 'Glints', min: 0, max: 200, step: 5, unit: '%', base: 100 },
  { key: 'contrast', label: 'Contrast', min: 90, max: 130, step: 1, unit: '%', base: 100 },
  { key: 'sweep', label: 'Sweep strength', min: 0, max: 200, step: 5, unit: '%', base: 100 },
  { key: 'speed', label: 'Sweep speed', min: 50, max: 200, step: 5, unit: '%', base: 100 },
  { key: 'angle', label: 'Band angle', min: 0, max: 90, step: 1, unit: '°', base: 31 },
  { key: 'width', label: 'Band width', min: 40, max: 160, step: 5, unit: '%', base: 100 },
];

/** A card's knobs, each within its range; what it does not say is at its base. */
export function tuneOf(v: unknown): Tune {
  const given = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(
    TUNE_KNOBS.map((k) => {
      const n = given[k.key];
      return [k.key, typeof n === 'number' && Number.isFinite(n) ? Math.min(k.max, Math.max(k.min, n)) : k.base];
    }),
  ) as unknown as Tune;
}

/** What the layers that hold still are painted from, as part of the key they are kept by. */
export const stillKey = (t: Tune): string => `${t.intensity} ${t.rainbow} ${t.glints} ${t.contrast}`;
