# M3 – App shell (editor)

Status: done. A React editor around the deck engine: schema-driven forms, deck list, theme panel, live preview, project save/load, MP4 export from the UI.

## Use it

- `npm run build && npm start` opens the desktop app (opens the last project, or the Orbit demo on first run).
- `npm run dev` serves the same UI in a browser for quick looks (Open/Save/Export are disabled there: they need Electron).
- `npm run make:demo-project` writes `projects/orbit-demo/` (project.json + assets/); a test image is already in it.
- CLI: `npx electron . --project=projects/orbit-demo --export=out/x.mp4 --format=16:9` renders any project; `--stills=<dir> --faces=… --times=…` dumps review PNGs; `--shot=<png>` screenshots the real window.
- Shortcuts: Ctrl+S save, Ctrl+Shift+S save as, Ctrl+O open, Ctrl+Z / Ctrl+Shift+Z undo/redo (when not typing in a field), Space play/pause.

## Layout

| Area | What it does |
|---|---|
| Top bar | New, Open…, Save, Save as…, undo/redo icons, status line, Export (opens the Export tab) |
| Left | Deck name and video header (editable), the card list with a thumbnail and visibility eye per card (hidden cards stay in the project but leave the video) between the fixed Opening and Closing entries (click to select, drag to reorder), "+ Add card" (thumbnail popover in the theme's colors; inserts after the selection) |
| Centre | Live 3D preview in the project's format, transport (play, replay selected card, scrub) |
| Right | Tabs. Content: what the selection says. Design: this card's color, motion and back; the deck's format, theme popover, five base colors, fonts and text size. Export: MP4 (PNG and HTML listed as not available yet) |

Selecting a card seeks the preview to that card fully revealed and keeps following it while you edit (the deck rebuilds ~140 ms after the last keystroke). Scrubbing or playing stops following.

## Card types, opening and closing

- **Changing a card's type** (`src/project/retype.ts`): nothing is removed from `card.data`, so switching back restores it. The paragraph (statement body, cover tagline, badge line) and the list (chips, cover items, board rows) follow the card; `card.carried` records which types hold the latest version. A dialog lists what will be hidden. Images in hidden fields are still saved.
- **Opening / closing**: their text is edited from the two fixed entries in the card list. `intro.hidden` starts the video on the first card; `outro.hidden` ends it on the last one.

## How it fits together

- **Project file** (`src/project/schema.ts`): `version, name, format, theme {background, palettes}, header, intro, outro, cards[]`. A card is `{id, type, data, palette, back, transition, hold?}`; `palette` is a key into `theme.palettes`. Images are stored as `assets/<file>` strings. `parseProject` validates and fills gaps; `toDeckSpec` turns it into the engine's `DeckSpec`.
- **Forms come from the card modules' `fields`** (`Field` is now a union: text, multiline, number, select, color, image, `group`, `list` of one item field). Adding a card type needs no UI work. Fields named `meta`, `kicker`, `line` are shown under "Label & caption".
- **Assets** (`src/project/assets.ts`): picked images are kept as bytes, served to the engine as `blob:` URLs (same origin, so WebGL can upload them), and written to `<project>/assets/` on save. Only images the project still uses are written. A missing/broken image falls back to the placeholder screen instead of freezing the preview.
- **Preview** (`src/app/preview.ts`): owns the WebGL renderer outside React. `setDeck` builds the new scene, waits for its assets, swaps, then disposes the old one (`DeckScene.dispose`).
- **History** (`src/app/history.ts`): undo/redo, typing in one field merges into one step (900 ms).
- **Electron** (`electron/main.ts`, `project-io.ts`): open/save dialogs, project folder read/write (asset names validated, `project.json` written atomically), save dialog for MP4, last-project memory in userData.
- **Theme** (`src/project/theme.ts`): five base colors (four presets, or your own through the picker). Color 1 is the page and each color gives one card set; text and background shades are derived at 4.5:1 or better (covered by `npm run test:io`), and the cover card's middle gradient color is shaded the same way. Projects saved with hand-made color sets are converted to five base colors on open.
- **Fonts** (`src/engine/fonts.ts`): title font, body font and size S/M/L. All families are bundled (OFL). The card's number (top right) is automatic.

## Verified

- Browser pane: select card (preview jumps to it), edit text (live), add/remove list items, undo, add a card, upload an image (appears in the phone mock), theme background to dark (shell text flips), 16:9 switch.
- Real Electron window (`--shot`): opens a project folder, status line, forms, preview, 1440×900 layout.
- Project folder with an asset renders through `--project` in Electron (image reaches WebGL).
- `npm run test:io`: project.json + asset round trip, bad asset names rejected (`../`, spaces, subfolders), invalid JSON refused without touching the old file, schema parse errors, image mapping.
- `tsc --noEmit` clean; `check:clip` 0 intersections in both formats.
- Determinism: three consecutive 9:16 exports have the same MP4 bytes and the same frame digest.

## Found and fixed on the way

- Empty screenshot slot or a missing image froze the preview ("Could not load image") → empty slots are ignored, failed images fall back to the placeholder.
- **Frame 509 (mid-peel) flipped between two pixel states from run to run** (MP4 identical, raw digest not). Cause: Chrome can switch a busy 2D canvas between GPU and CPU rasterization mid-run. Face and overlay canvases are now created with `willReadFrequently` (CPU-backed), after which exports are stable.
- Frame digests changed from M2: caption/CTA text uses one shared text colour (`#2b2a28` instead of `#262523`), and the CPU canvases rasterize slightly differently. Baseline for the demo (9:16) at the end of M3: `94644a91…` (superseded, see the bug-fix pass).

## Bug-fix pass (after M3)

Found by auditing the editor code, by checking decks of other sizes, and by stress-testing card faces with extreme text (`projects/stress/`).

- **Big decks pushed cards through the shadow-catcher ground** (about 18+ cards, `card N x ground`). The ground now sits lower for big decks (`groundZ(n)` in `layout.ts`; unchanged up to 15 cards). `npm run check:clip:sizes` runs the clip check for 1 to 30 cards with alternating / all-flip / all-swipe transitions in both formats: clean.
- **Long text overflowed card faces** (titles ran into the phone, board, badge or body; chips and the cover list ran into the footer; badge rim text overlapped itself; stat numbers and URLs ran out of their boxes). A shared `fitText` / `ellipsize` in `cards/kit.ts` now shrinks titles to a minimum size and cuts with "…" only past that; chips scale down to fit with the slots row; board text is limited to 10 + 12 characters and 6 rows. Text that already fit renders pixel-identically (verified by frame digest).
- **Stat label jumped around while the number counted up** (it followed the current width): it now uses the final width.
- **Card backs always said "CARDS.DEMO 2026"**: they now show the project's header brand and suffix.
- **Undo after adding a card left the right panel blank** (selection pointed at a card that no longer existed): falls back to the Opening.
- **Deleting every card** left a stale preview and a "Deck needs at least one card" error: shows an empty state, Export is disabled.
- **Export could use a stale deck** (edits still inside the 140 ms rebuild delay), and a rebuild landing mid-export could swap decks inside one video: export now rebuilds from the current project first, and deck swaps wait for a running export.
- **Closing the window with unsaved changes** now asks (Discard changes / Keep editing).
- **Hand-edited or damaged `project.json`** (wrong types in card data, bad `back`/`hold`/`caption`) is repaired against each card type's fields on load instead of crashing the card drawing code. Covered in `npm run test:io`.
- Space on a focused button no longer also toggles playback; selecting a card no longer yanks the playhead while playing.

Determinism after this pass: two exports give the same MP4 bytes and frame digest; new 9:16 baseline `bbdf259d…` (the only visible change from the previous baseline is the steadier stat label).

## Known gaps

- **Not clicked through in the real app:** the Open… / Save… / Export… native dialogs (they cannot be driven headlessly). Their file logic is tested (`test:io`) and the export path is the one the CLI uses, but the dialog flow itself has not been exercised by a person.
- Export has progress but no cancel (M4).
- No autosave / crash recovery; "unsaved changes" is only a dot, and closing the window does not warn.
- Image fields take one file at a time; no drag-and-drop yet. No screen-recording clips (v2).
- Fonts: Figtree, Gelasio (Georgia metrics) and Cascadia Mono ship with the app (`@fontsource/*`, OFL), loaded in `renderer/main.tsx` before the first frame; they are chosen per project. Glyphs they lack (✦) still come from system fonts, and frame digests recorded before this change no longer apply.
- Card list shows a swatch and title, no thumbnail of the real face.
- Format change rebuilds the whole deck (cheap, but not needed).
- Window narrower than ~1000 px is cramped (Electron enforces that minimum; the browser pane does not).

## Editors

The form is still generated from each card type's `fields`; layout hints (`section`, `hint`, `block`, `columns`, `segmented`, `showIf`, `emptyValue`) arrange it without changing what a card draws. Lists are one row per item with a drag handle (arrow keys work on it too). The split-flap board also shows Portuguese and other Latin accented capitals. Thumbnails (`src/app/thumbs.ts`) are drawn by the card modules themselves; the opening and closing ones are simplified 2D drawings.

## Card backs

Each theme preset has one back pattern (`src/engine/backs.ts`), the same on every card. It is saved as
`theme.back`, stays when a color is edited and replaced the holographic backs, the per-card back
label and the back pattern option.

## Blocks, wide cards and project version 2

- **A card is a list of blocks** (`src/cards/blocks/`): title, text, stat, chips, checklist, image, device, badge, board. At most three, and only one of image/device/badge/board. `src/cards/compose.ts` lays them out in both formats; the templates in `src/cards/index.ts` are named block lists. The cover keeps its own fixed layout. Removing a block hides its content, it does not delete it.
- **16:9 has wide cards** (6×4, faces 1800×1200), so layouts and card backs are drawn for both shapes.
- **One motion for the whole deck** (swipe, flip, deal, rise), in place of a choice per card.
- **Ten themes**, each with a recommended font pair and its own back.
- **`project.json` is version 2.** A version 1 project is converted on load (template blocks; the motion most of its cards used) and the old file is copied to `project.v1.json` before the first save. An earlier build cannot open version 2.

## Cards from a text

`src/project/from-text.ts` splits a pasted text into cards by rules only (no AI, nothing rewritten): a short line or `#` is a title, list lines a checklist, a leading measure ("58% …") a big number, a short comma list chips, `---` a new card. At most three blocks; wide cards hold less under the headline. The dialog (`src/app/PasteText.tsx`) previews the cards with the real renderer. It opens from the arrow beside "+ Add card" or with Ctrl+V outside a text box. A checklist item longer than one line is still cut with "…".

## Full image card

`src/cards/full-image.ts`: one picture over the whole card with the headline and a line of text on a dark fade. A fixed layout like the cover (no blocks). It shares the `title`, `body` and `image` keys with the blocks, so changing a card to or from it keeps them.

## Cards from pictures

`src/app/FromImages.tsx`, from the arrow beside "+ Add card": one title + image card per picture, headline taken from the file name, previewed, reorderable. An image card with an empty headline gives the picture the headline's room.

## Autosave

A project that has a folder is written 1.2 s after the last change, and before New, Open or closing. A new project is not written until its first Save.

## Animated GIF

A GIF in an image, full image or device field is decoded into frames when the deck is prepared (`src/cards/picture.ts`), and the frame shown depends only on the card's clock, so export matches the preview. It loops for as long as the card is on screen; the card holds long enough for one loop, up to 8 s. Frames are shrunk to at most 1200 px. Thumbnails show the first frame.

## Wide videos (16:9)

The resting card is set to the right and takes about 60% of the frame (`CARD_SHAPES['16:9']` in `src/engine/layout.ts`). The header and captions use the column on the left while cards show, and the header goes back to the middle for the opening and closing. Cards already seen leave the frame instead of peeking in on the left.

## Holographic badge

The badge and its sticker are drawn in one color per theme, with silver (`holo` in `THEME_PRESETS`, `src/project/theme.ts`). Each preset names which of its five colors the badge follows: edit that color and the badge takes it. Swiss is solid red.

## PNG export

Export tab, "Images (PNG)": "Video frame" saves the video's picture at rest for the opening, each card and the closing; "Card only" saves each card alone with see-through corners. The files go into a new folder inside the one picked, so nothing is overwritten.

## Chart block

`chart` is a large block with eight views. Dots: a 10×10 field where the value's share of the total
lights up. Towers: before and after as stacks of blocks, one block being a round amount so the taller
stack has at most 12; the change reads "4×", "+20%" or "−75%". Calendar: four weeks where the days
it took fill in, then fall away to the days it takes now (up to 28). Funnel: two to five stages of the
same people as one funnel of dots, ending in the share that got through; each stage is a row in the
editor (name and number). Receipt: the steps a flow had, one row each with a "stays" checkbox; the
unticked ones are struck and the paper closes up (up to 12). Race: before and now
cross at the same time, taking the seconds the numbers say up to five (above that only the proportion
is kept), and the card waits for it. Shrink: a square of the old size shrinks or grows until its area
stands for the new one. Curve:
3 to 6 named values as one glowing line with the change from first to last in large figures; only the
start, the sharpest turn and the end say their value. It is drawn in card pixels, down to just above
the footer, and in a short box sets the words beside the change. The chart's words are drawn 1.1 times
the card's scale, and the line under a number takes a second line when it needs one. Projects saved
with the older three funnel fields and the text receipt are converted when opened (`migrateChart`).

## Video on the full image card

A Full image card takes a video (MP4, MOV, WebM). The card lands with its first frame, grows to the
whole frame, plays once with its sound and goes back. Full screen: Auto fills when the video and the
format are both wide or both tall, else it shows the whole picture over a blurred copy; Fill and Fit
force it. Videos stay on disk (served to the page as `media://asset/<file>`, copied into `assets/`
on save); one the page cannot play, such as HEVC, is converted on the way in. In the export, ffmpeg
lays the video over the app's frames and mixes in the sound.

## Web page in the device block

- `Screen: Website` opens a second window (`electron/capture.ts`) with the page in its own sandboxed session (`persist:capture`: no preload, every permission refused, no downloads). Cookies and sign-ins stay there, on that computer.
- It is not a screen recording. The page is photographed screen by screen into one tall picture, plus its fixed header; the card scrolls that itself. So it is sharp and the same on every export, and animations on the page come out still.
- Fixed things other than a top header (chat bubbles, small banners) are left out of the picture. A page that scrolls inside its own box instead of the window gives one screen.
- The phone is drawn whole, under a status bar, so the end of the page is in view.

## How long a card stays

- The headline and the paragraph count the time to read them: 0.3 s plus 0.15 s a word, at least 1.2 s each. Captions and checklists are as before.
- A card made of blocks stays for the sum of the blocks' times plus 0.6 s after landing (at least 1.2 s). The blocks still animate together; the extra time is the card at rest.
- A GIF longer than that sum (up to 8 s) still sets the time. Full image, cover and video cards are as before. Hold only lengthens.

## Cover middle color

- `middle` on the card: '' picks by theme and card color (`src/project/middle.ts`), a letter A to E follows the theme, a hex stays. `accent` is what that comes to and is what gets drawn.
- A cover saved before this keeps a hex someone set; the two the app used to fill in are treated as automatic.

## Trimming a video

- A strip under the video sets the part that plays (`src/app/TrimField.tsx`): two handles, typed In and Out, Reset. The file is not changed.
- The card keeps `videoIn`, `videoOut` (0 = the end) and `videoFor`, the file they were set on, so a video put in its place starts whole.
- The cover is the frame at In. On export ffmpeg reads only that part (`-ss`/`-t` before the file).
