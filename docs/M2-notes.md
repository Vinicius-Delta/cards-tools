# M2 – Card families

Status: done. Six card types are real modules, the peel sticker is a 3D mesh with a curl shader, and the demo deck exports in both formats.

## What was built

| Piece | File | Notes |
|---|---|---|
| Card-type contract | `src/cards/types.ts` | `CardType<D>`: `fields` (drives the M3 form), `defaults`, `duration(data)`, async `prepare`, `draw(fc, data, prepared, t)`, `caption`, optional `sticker` |
| Drawing kit | `src/cards/kit.ts` | 1200×1600 face constants, easing, seeded rng, grain, text-on-circle, cover-fit images, placeholder screens |
| Registry | `src/cards/index.ts` | `CARD_TYPES`, `resolveData` (defaults merged under card data), `resolveTimelineSpec` |
| statement | `src/cards/statement.ts` | Big claim + body (the old placeholder face) |
| chips | `src/cards/chips.ts` | Flowing chips with count-up badges, optional "slots" row that fills in |
| device-mock | `src/cards/device-mock.ts` | Phone or browser frame; screenshots pan (one image) or crossfade (several); generated stand-in screen when no image is given; stat count-up |
| badge | `src/cards/badge.ts` | Circular badge with rim text; paper sticker peels off it |
| board | `src/cards/board.ts` | Split-flap board: tiles flip through the charset before landing on the target letter |
| cover | `src/cards/cover.ts` | 3-stop gradient + film grain, approximated glass drop, name, italic serif title (fitted to ≤2 lines), tagline, list; laid out bottom-up |
| Peel sticker | `src/engine/sticker.ts` | 64×64 plane; vertex shader wraps the sheet around a moving fold line (radius 0.18), then continues straight, then lifts off and fades. Back of the paper shaded separately (`gl_FrontFacing`) |

## How faces animate

- A face is a canvas redrawn as a **pure function of the card's local time** `lt = t - revealAt[i]`, clamped to `[0, duration]`. The texture is uploaded only when the clamped value changes, so a resting card costs nothing per frame.
- `revealAt` = landing − 0.3 s. The timeline stretches each card's hold to `max(hold, 1.2, duration − 0.3 + 0.9)`, so a card's own reveal always finishes and rests 0.9 s before the next transition.
- Sticker peel progress is `clamp((lt − start) / duration)` and drives the mesh uniforms; the sticker is only in the front plane, so the card core hides it when the back faces the camera.
- `DeckScene.prepare()` (images etc.) must resolve before the first render or export.

## Review tooling

`npx electron . --stills=out/stills --format=9:16 --faces=0.6,1.2,2,4 --times=16.1,16.9`

- `--faces=` dumps every card's face canvas at those local times (`face-<i>-<type>-<t>.png`).
- `--times=` dumps scene frames at those global times (`scene-<t>.png`).
- Contact sheets were built with the bundled ffmpeg (`hstack`/`vstack`).
- `scripts/print-timing.ts` prints each card's reveal time.

## Verified

- Both formats export 1073 frames (35.76 s); two exports of 9:16 give the same frame-hash digest.
- `npm run check:clip`: 0 intersections in 9:16 and 16:9 (the sticker is not part of the check: it only moves during its own card's hold, when that card is isolated at centre).
- `tsc --noEmit` clean.
- Visual pass on face contact sheets (all six types, several local times), the peel sequence, and 16:9 scene frames for every card plus the grid.

## Fixes made during the visual pass

- Chips: slots row ran into the footer → tighter title and spacing.
- Device mocks: frame ran over the footer text → `drawBase(..., { footer: false })`.
- Cover: long title overflowed → fit-to-width, ≤2 lines, block laid out bottom-up.
- Sticker was grey on dark themes → fixed light paper and dark ink, independent of theme.
- 16:9 captions: kicker sat too close to the line → fixed pixel gap.

## Polish pass (after first review)

- **Glass drop** is now a per-pixel CPU refraction (inverted + magnified centre, compressed rim, slight colour dispersion) with rim light, a bottom caustic and two highlights. Still a Canvas2D effect over a smooth gradient, so it is subtle, but it reads as glass, not a bubble.
- **Peel:** curled underside is light paper instead of dark grey; fold phase 74% / lift-off 26%, shorter fly-off (less time covering the headline and neighbours).
- **Badge data:** sticker glyph and hint are now fields (`peelGlyph`, `peelHint`).
- **Chips:** slot outlines fade in with their label instead of showing on the waiting card.
- **Device mock:** the stand-in screen only pans a little, so it ends on hero + stats + chart.
- **Preview UI** was looked at for the first time: `npm run dev` serves it in a browser (export is disabled there, it needs Electron); playback, scrub, 9:16/16:9 switch and the live peel all work, no console errors.
- Re-verified: 0 clip intervals in both formats, two 9:16 exports have the same frame digest, `tsc --noEmit` clean.

## Known gaps

- Glass drop has no live refraction of card content behind it (nothing sits behind it on the cover).
- Peel: the flung sheet still crosses the left neighbour for a few frames before it fades (judged from stills and the live preview, not at full speed on a real screen).
- Phone placeholder screen is generic; real screenshots will look different. Screen-recording clips are v2.
- Sticker art is a glyph and a hint on paper; custom artwork is not exposed.
- Face text is Canvas2D with system fonts (Segoe UI, Georgia); fonts still undecided.
- The stat+chart card from the reference (sankey ribbons, 100-dot grid) is not built; the acceptance test still differs from the reference there (open SPEC question).
- Preview window under Electron itself was not opened; the same renderer ran in the browser pane.
