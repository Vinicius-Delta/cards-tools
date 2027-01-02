/** The poster card's three letterings (all OFL), apart from its drawing so that the app's main process can read them. */
export const LETTERINGS = {
  condensed: { label: 'Condensed', family: 'Anton', lead: 1.08, most: 250 },
  chunky: { label: 'Chunky', family: 'Lilita One', lead: 1.08, most: 220 },
  handwritten: { label: 'Handwritten', family: 'Patrick Hand', lead: 1, most: 240 },
} as const;
export type Lettering = keyof typeof LETTERINGS;
export const POSTER_FAMILIES: string[] = Object.values(LETTERINGS).map((l) => l.family);
