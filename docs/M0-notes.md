# M0 spike notes

Goal (from SPEC.md): prove a holographic card flipping edge-on with a soft shadow, and export it deterministically to MP4 from Electron.

**Result: both proven.** `npm run build && npm run export:spike` writes `out/spike.mp4` (1080×1920, 30 fps, 6 s, H.264) plus `out/spike.mp4.frames.json` (SHA-256 of every raw frame).

## What was verified

| Check | Result |
|---|---|
| Headless export from Electron (hidden window, WebGL, MSAA) | Works, 180 frames |
| Export speed | ~12.5 s wall clock for 180 frames at 1080×1920 (incl. Electron start, x264 `slow`, CRF 16) |
| Determinism | Two consecutive exports: all 180 frame hashes identical, and the MP4 bytes are identical |
| Edge-on flip | Dark extruded core shows real thickness at 90°; no z-fighting between faces and core |
| Overlay orientation | Back overlay and front text read correctly (UVs computed before the back face is rotated) |
| Holographic sheen | Pastel iridescent gradient + glint driven by card angle; no randomness, depends only on `t` and view angle |
| Soft shadow | Low-res VSM shadow map + large radius on a shadow-catcher plane gives a wide diffuse shadow |
| Typecheck | `tsc --noEmit` clean |

## How it is wired

- `src/engine/spike-scene.ts`: `update(t)` is a pure function of time. Preview and export both call `renderAt(t)` in `src/renderer/main.ts`.
- Export loop runs in the renderer: set canvas buffer to the export size (pixel ratio 1), render, `gl.readPixels`, send the RGBA buffer over IPC. Main hashes each frame, pipes it to ffmpeg (`ffmpeg-static`) with backpressure, then writes the manifest.
- ffmpeg: `rawvideo rgba → vflip → scale(bt709, tv range) → yuv420p → libx264`, tagged BT.709.
- Color: shaders write display-space values directly (no lighting), overlay texture uses `NoColorSpace`; the front face uses a normal sRGB texture on a `MeshBasicMaterial`.
- Framing is computed from aspect (`setAspect`): card fills ≤74% of width and ≤58% of height, so 16:9 already frames sensibly.

## Reference timings: card 6 → card 7 (dense sample, 0.25 s steps)

| Time | Beat |
|---|---|
| ≤30.1 s | Card 6 holds; caption visible |
| 30.1–30.4 | Caption fades out; card 7 (navy back, "?" grid, "YOUR SIGN") appears at right edge |
| 30.4–30.9 | Card 7 slides toward center while card 6 shifts left and shrinks slightly; card 7 starts rotating about Y |
| 30.9–31.4 | Edge-on at ~31.0 s, then front face (gradient hero) opens up to flat; shadow is large and diffuse while the card is tilted |
| 31.4–31.7 | Card settles; new caption fades in |
| 31.7–32.1 | Name fades in; glass drop rises and settles |

Total slide + flip ≈ 1.0 s. The reference moves in x while rotating; the spike separates "enter" and "flip" (simpler, but a visible difference).

## Gaps / not done in M0

- No header label or caption shell, no neighbor cards peeking at the edges, no swipe/fan/pull-back presets (M1).
- Glass drop, sticker peel, split-flap, device mock not started (M2).
- Interactive preview UI (play/scrub/export button) was built but not looked at in the app window; only the headless export was verified.
- Fonts are system fonts (Segoe UI, Georgia). Font choice is still an open question.
- Only the 9:16 export was run; 16:9 framing is implemented but untested.
- Reference was sampled densely only around the 6→7 transition; the intro swipe, fan and pull-back-to-grid still need a dense pass before M1.
- ffmpeg path needs `asarUnpack` handling when the app is packaged.
- npm 11 gates install scripts: `electron` binary was fetched with `node node_modules/electron/install.js`; a fresh clone needs the same step (or approve scripts via `npm install-scripts`).
