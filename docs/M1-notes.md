# M1 notes: deck engine

**Result:** a data-driven deck (`DeckSpec`) renders to a 30 s video in both 9:16 and 16:9, through the same time-driven engine used for preview and export. Two consecutive exports of each format are frame-for-frame and byte-for-byte identical.

```
npm run build
npm run export:demo        # out/demo-9x16.mp4  (1080x1920)
npm run export:demo:wide   # out/demo-16x9.mp4  (1920x1080)
```

Each run is ~60 s for 912 frames (7 cards, shadows, overlay text, x264 `slow`).

## What exists

| Piece | File | Notes |
|---|---|---|
| Deck data model | `src/engine/types.ts` | `DeckSpec` / `CardSpec`; M1 faces are placeholders (`PlaceholderFace`), M2 swaps in card-type modules |
| Layout | `src/engine/layout.ts` | Camera distance from aspect; `norm(nx, ny)` maps frame fractions to world coords; card fills ≤74% width and ≤56% height |
| Motion primitive | `src/engine/pose.ts` | `Track`: ordered eased moves per card; `lift` (z arc), `tilt`, separate `ryEase`; `at(t)` is pure |
| Choreography | `src/engine/timeline.ts` | Builds all tracks + shell timing from the spec: intro shuffle, first flip-in, per-card swipe/flip, pull-back to grid |
| Screen-space shell | `src/engine/overlay.ts` | Canvas2D layer composited by a full-screen quad: header, intro text, captions (cross-fade), outro headline + CTA |
| Faces | `src/engine/faces.ts` | Placeholder front + back line art (grid / dashed circles) |
| Scene | `src/engine/deck.ts` | `DeckScene.setSize(w, h)` rebuilds layout + timeline per aspect; `render(renderer, t)` |
| Demo | `src/demo/demo-deck.ts` | 7-card "Orbit" case study mixing swipe and flip |

## Choreography implemented (from the dense reference pass)

- **No-clipping rule:** cards that overlap in x/y are always parallel and at distinct z-levels (>= 0.12 apart; a card is ~0.1 thick). A card only turns about its vertical axis while isolated: lifted clear of everything, or a full card width from every other card. `npm run check:clip` (`scripts/check-intersections.ts`) samples both aspect ratios at 60 fps with an oriented-box (SAT) test and fails on any card/card or card/ground penetration. `CLEAR=0.02 npm run check:clip` adds a safety margin (flags the 0.12 z-gaps by design; use it to spot new near-misses only).
- **Intro:** fanned stack of holographic backs at 0.57 scale (front card left, second card right and tilted). Shuffle: the top card is tossed out to the right (clear of the stack), drops behind it, and slides back in underneath while the rest steps forward. Headline block fades in, then out before the exit. `t0Top` is chosen so card 1 ends on top.
- **Exit to card 1:** the deck slides right, flat and in order, to a park position off-frame; card 1 then turns and flips to its front with a z-lift (its turn is delayed until the deck has cleared).
- **Per card:** current card centered; previous cards pile left (flat, scale 0.93, stepped 0.05 W and 0.12 z). Only the next card is in the frame on the right (the "head"); the rest wait parked off-frame. During each hold the next card slides in from the park, then turns to its resting face (`flip`: back with a tilt, `swipe`: front-facing), isolated from the park and from the centered card. `flip` arrival = back → front with lift and tilt; `swipe` arrival = front-facing, lifted.
- **Pull-back:** all cards move to a grid with a small stagger; cards keep their z-levels (so they cannot cross) and x/y/scale are compensated for perspective; hero card lands in the most central cell; rows balanced ([2,3,2] portrait, [4,3] landscape); tiny deterministic rotations.
- **Captions:** fade in after landing, fade out before the next transition. Outro headline and CTA fade in after the pull-back.

## Verified

- Both formats export, 912 frames, deterministic (frame hashes + MP4 bytes identical across runs).
- `npm run check:clip`: 0 card/card or card/ground intersections in 9:16 and 16:9 (earlier version had 70 intervals, mostly the stacked, tilted queue and the shuffle z-swap).
- Visual pass on contact sheets: shuffle, flip-in, swipe crossings, pull-back, grid, CTA, in both aspect ratios.
- `tsc --noEmit` clean.

## Known gaps

- Faces are placeholders (no real card types yet): M2.
- Interactive preview UI (play/scrub/format/export) built but still not looked at in the app window.
- Intro headline fades as one block; the reference types it in word by word.
- Reference's hero caption morphs into the outro headline; ours cross-fades.
- Timing constants (`timeline.ts`) are tuned by eye against the reference, not measured frame-exact.
- 16:9 caption sits close under the cards; CTA lead is tight against the bottom grid row.
- Fonts are system fonts (Segoe UI, Georgia); still an open question.
- Left pile is fully visible in 16:9 (reads as a spread deck); only the next card shows on the right now. Decide whether to keep it.
- The right-hand queue is no longer a visible stack: waiting cards park off-frame (needed so they never turn next to each other).
- `ffmpeg-static` needs `asarUnpack` when packaging.
