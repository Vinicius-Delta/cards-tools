/**
 * The lettering of the collectible cards: open-licence look-alikes of what each genre of card is set
 * in, the same in every project. Bundled with the app (renderer/main.tsx) and with the exported page.
 */
export const CARD_FAMILIES = ['Cabin', 'Alegreya', 'Alegreya SC', 'Crimson Pro', 'Inter', 'Erica One'];

const font = (family: string, fallback: string) => (weight: number, px: number, italic = false): string => `${italic ? 'italic ' : ''}${weight} ${px}px "${family}", ${fallback}`;
const SANS = '"Segoe UI", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';

export const creatureFont = font('Cabin', SANS);
export const spellFont = font('Alegreya', SERIF);
export const duelFont = font('Alegreya SC', SERIF);
export const textFont = font('Crimson Pro', SERIF);
export const footFont = font('Inter', SANS);
