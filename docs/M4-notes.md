# M4 notes: export

## Export screen
Export replaces the card list and stage with what will come out. MP4 keeps the preview and adds a strip with each part's length (opening, cards, closing). A typed length is stored as the card's `hold` (opening: `intro.hold`, closing: `outro.hold`); it can't be shorter than the automatic one, except the closing, which can go down to when its words are in.

## GIF
One card (drawn alone, see-through outside, 960 px long side) or up to three cards in the video's frame (960×540 or 540×960), 20 fps, loops, 15 s at most. Repeated frames are dropped and the last frame's delay is written back (`electron/gif-timing.ts`). No dithering unless a video is in it. A card with a video is exported in the frame, not alone.

## Web page
One HTML file, offline (CSP blocks any request): `src/player/` is bundled to `dist-electron/player.js` and draws the cards with the video's engine. Fonts used by the deck, pictures and videos go in as data URLs. Opening and closing are pages too. Arrows and ← → move; arrows hide after 2 s without the mouse.

## Project file
`name.cards` is a ZIP (stored entries) with `project.json` and `assets/`. Videos are unpacked to `userData/projects/<hash>/` to be played. Each save, autosave included, rewrites the whole file through a temporary one. Folder projects still open (pick their `project.json`) and keep saving to the folder.

## Speed
Export does not redraw a frame whose content is the same as the one before; face textures upload only when their pixels change; the shadow map and page words are redrawn only when they change. Demo deck, 9:16, software GL in the cloud: 583 s → 409 s, same hash for all 1434 frames.

## Command line
`--export=out.mp4`, `--gif=out.gif --pick=2,3` (one number: that card alone), `--html=out.html`, each with `--project=<.cards or folder>` and `--format=`.
