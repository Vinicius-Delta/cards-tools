/** What an exported web page holds, shared by the app (which writes it) and the page's script. */
import type { DeckSpec } from '../engine/types';

/** In the deck, a picture or video is named `asset:assets/<file>` and its bytes are in `assets`. */
export const ASSET_REF = 'asset:';

export interface PageData {
  spec: DeckSpec;
  /** `assets/<file>` to data: URL. */
  assets: Record<string, string>;
}
