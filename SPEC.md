# Cards — animated card-deck video tool

Working name: **cards** (folder name; rename freely).
Status: M0 spike done (`docs/M0-notes.md`), M1 deck engine done (`docs/M1-notes.md`), M2 card families done (`docs/M2-notes.md`), M3 app shell done (`docs/M3-notes.md`); M4 (export hardening: cancel, determinism check) next.

## 1. Goal

A personal desktop app for making short animated "card deck" videos in the style of the reference video (a "Design Horoscope 2027" piece: a deck of 7 data-driven cards that fan out, flip through one by one in 3D, then regroup into a grid with a link).

First real use: **project / case-study showcases** of the owner's own side projects.

- Audience: the owner only. No accounts, no onboarding, no hosting.
- Authoring model: **template + data**. Pick card types, fill a form, watch a live preview, export.

## 2. Reference breakdown

Source: `redvid_io_tried_claude_design_for_my_latest_side_project_gotta_say_loved_the_workflow.mp4` (1080×1920, 39.67 s, 9:16). Sampled at 16 points only, so choreography timing needs a denser pass before building (see M0).

**Layout shell (constant across the video)**
- Top: small brand label ("playback.design 2026").
- Center: the stage where cards live. Neighbor cards peek in at the left/right edges during swipes.
- Below the stage: caption = small grey kicker ("Your stack in 2027") + one bold line.
- Background: warm off-white; cards cast soft, large shadows.
- Type: clean geometric sans for UI/headlines, italic serif for quotes/titles, tiny uppercase labels. Exact fonts to confirm.

**Sequence**
| Time (approx.) | Beat |
|---|---|
| 0–4 s | Intro: kicker + headline ("…year ahead, in 7 cards.") over a fanned two-card stack (green card with "?" slots, orange card with sun/moon icons). Headline fades, stack opens. |
| 4–10 s | Card 1 (white): big "2 of 5" + sankey ribbons drawing in. |
| 10–15 s | Card 2 (green): big word + chips with count badges, then an extra row of "AI tools" slots filling. |
| 15–19 s | Card 3 (orange): three-row list (sun / rising / moon). |
| 19–23 s | Card 4 (dark): "3 of 5" + 100-dot grid with one dot highlighted. |
| 23–27 s | Card 5 (purple): sticker peels away to reveal a circular "RARE" badge with text on a circular path. |
| 27–31 s | Card 6 (beige): split-flap departure board. Card then turns edge-on. |
| 31–36 s | Card 7: dark gradient hero (salmon → purple → teal, grain) with a glass drop, name, italic serif title, list. Then the deck pulls back. |
| 36–40 s | Outro: all 7 cards in a grid, headline, "See the whole deck" + URL. |

**Motion vocabulary**: fan, swipe-to-next (neighbors peek), 3D flip through edge-on, pull-back-to-grid, content reveals (draw-in, count-up, chip pop-in, fill, peel, flip-board).
**Materials**: iridescent holographic gradient (card backs), thick rounded card edges, soft contact shadows, paper sticker, glass drop, film grain.

## 3. Decisions (from the Q&A)

| Topic | Decision |
|---|---|
| Platform | Electron desktop app |
| Stack | TypeScript, React UI, Three.js (WebGL) scene, bundled ffmpeg |
| Fidelity | Near match to the reference using WebGL |
| Must-have materials | Holographic sheen, 3D flips with edge thickness, peeling sticker. Glass drop may be approximated |
| Authoring | Template + data. Form UI with live preview |
| Motion control | Auto-timed with presets: per-card transition + hold duration; deck handles easing and overlap |
| Theming | Per-project theme (palette, card colors, fonts, background, header label). Beige editorial look is the default preset |
| Extensibility | Each card type is a code module with a fields schema; new types are added by asking Claude, and the form UI picks them up from the schema |
| Persistence | Project = folder: `project.json` + `assets/` |
| Formats (v1) | 9:16 (1080×1920) and 16:9 (1920×1080) |
| Audio | None |

## 4. Scope

### v1 (core first)
- Electron app with form editor, deck list (add / reorder / remove cards), theme panel, live preview, MP4 export.
- WebGL deck engine, time-driven (section 5).
- Card families:
  1. **Cover + outro grid**: opening stack with title/tagline; closing pull-back into a grid of all cards with headline and link.
  2. **Screenshot / device mock**: still image(s) inside a phone or browser frame on a card, with title and stat.
  3. **Chips, badge, board**: tech-stack chips with count badges, peel-off sticker revealing a circular badge, split-flap board.
- Transition presets: fan, swipe-next, flip (edge-on), pull-back-to-grid.
- Export: MP4 (H.264, yuv420p), 9:16 and 16:9, progress + cancel.
- Acceptance tests: recreate the reference deck with placeholder data, then build a deck for one of the owner's real projects.

### v2 (explicitly deferred)
- Interactive HTML deck embed (swipe/click, cursor tilt, pause), exported as a self-contained file. Same engine, real clock + pointer input.
- Screen-recording clips (MP4/WebM) inside device mocks. Needs frame-accurate video seeking during export.
- GIF and WebM loop export.
- Stat + animated chart cards (bar / line / dots / sankey), glass-drop refraction upgrade, extra aspect ratios (1:1, 4:5).

## 5. Architecture

**One engine, two clocks.** All visual state is a pure function of time `t`. Live preview drives `t` from a real clock; export steps `t` frame by frame. The v2 embed reuses the same scene with pointer input.

Rules that keep export deterministic:
- No `Date.now()` / `requestAnimationFrame` deltas in animation logic; use the supplied `t`.
- Seeded randomness only.
- Fonts and images fully loaded before the first frame.
- Same code path for preview and export (no export-only rendering shortcuts).

**Modules**
- `engine/`: Three.js scene, camera, deck choreography (presets, timeline builder from per-card transition + hold), materials (holographic shader, edge-thickness card geometry, peel shader, shadow).
- `cards/<type>/`: card module (below).
- `project/`: schema, load/save, asset import.
- `export/`: step `t` → render → read pixels → pipe raw frames to ffmpeg → MP4. Bundled ffmpeg binary (no manual install).
- `app/`: Electron main + React renderer (deck list, field form generated from schema, theme panel, preview, export dialog).

**Card module contract (proposed)**
```ts
interface CardType<Data> {
  id: string;                    // "device-mock"
  label: string;
  fields: Schema<Data>;          // drives the form UI
  defaults: Data;
  duration(data: Data): number;  // content reveal length (s)
  draw(ctx: FaceContext, data: Data, theme: Theme, t: number): void; // t = local time
  caption(data: Data): { kicker: string; line: string };
}
```
Card faces draw into a high-resolution canvas texture each frame as a function of local time (text and vector content stay sharp and deterministic). The engine maps the texture onto the 3D card.

**Project file (sketch)**
```json
{
  "version": 1,
  "name": "My project",
  "format": "9:16",
  "theme": { "preset": "editorial-beige", "overrides": {} },
  "header": "myproject.com 2026",
  "deck": [
    { "type": "cover", "data": {}, "transition": "fan", "hold": 3.0 },
    { "type": "device-mock", "data": {}, "transition": "swipe", "hold": 4.0 }
  ],
  "outro": { "type": "outro-grid", "data": {} }
}
```

## 6. Milestones

- **M0 – Spike**: sample the reference densely (every ~0.25 s around transitions) and write down timings/easing; prove one holographic card flipping edge-on with soft shadow, and export it deterministically to MP4 from Electron.
- **M1 – Deck engine**: card stack, swipe/flip/fan/pull-back presets, caption + header shell, both aspect ratios.
- **M2 – Card families**: cover/outro, device mock, chips/badge/board (incl. peel shader, split-flap).
- **M3 – App shell**: schema-driven form, deck list, theme panel, project save/load, live preview.
- **M4 – Export**: MP4 at both ratios, progress/cancel, determinism check (same project → identical frames).
- **M5 – Acceptance**: recreate the reference; then ship a deck for a real project.

## 7. Risks

- **WebGL capture in Electron**: offscreen/hidden-window rendering and readback speed. Validate in M0.
- **Text quality on textures**: needs 2× supersampled canvases plus mipmaps/anisotropy.
- **Peel and holographic shaders**: most engineering-heavy pieces; budget time, fall back to simpler approximations if needed.
- **Export time**: 40 s at 30 fps ≈ 1,200 frames at 1080×1920; readback and encode must stay pipelined.
- **Font licensing**: use open fonts (e.g. Figtree/Inter + an open italic serif) unless exact reference fonts are confirmed.

## 8. Open questions

1. **Acceptance-test conflict**: the reference uses stat + chart cards (sankey, dot grid), which are not in the v1 card list. Either recreate only the reference's v1-covered cards (cover, chips, badge, board, outro) and approximate the rest, or add Stat + chart to v1.
2. Which real side project is the second acceptance test?
3. Frame rate: 30 fps (default) or 60 fps?
4. Fonts: use look-alike open fonts, or specific ones?
5. 16:9 layout: how the shell (header, stage, caption) rearranges; propose stage centered with caption below, confirm in M1.
6. Final tool name.
