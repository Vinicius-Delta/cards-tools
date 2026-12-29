import { build } from 'esbuild';
import fs from 'node:fs';

// what pdf.js reads while it draws: fonts, character maps and picture decoders
for (const folder of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) fs.cpSync(`node_modules/pdfjs-dist/${folder}`, `dist/pdfjs/${folder}`, { recursive: true });

const common = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['electron', 'ffmpeg-static'],
  sourcemap: true,
  logLevel: 'info',
};

await build({ ...common, entryPoints: ['electron/main.ts'], outfile: 'dist-electron/main.cjs' });
await build({ ...common, entryPoints: ['electron/preload.ts'], outfile: 'dist-electron/preload.cjs' });
await build({ ...common, entryPoints: ['electron/capture-preload.ts'], outfile: 'dist-electron/capture-preload.cjs' });
await build({ ...common, entryPoints: ['electron/slides-preload.ts'], outfile: 'dist-electron/slides-preload.cjs' });
// the script of the exported web page: it runs in a browser, on its own
await build({
  entryPoints: ['src/player/main.ts'],
  outfile: 'dist-electron/player.js',
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
  logLevel: 'info',
});
// the server an agent starts to edit projects: a plain Node program. Electron and ffmpeg are programs
// it starts, found where npm put them
await build({ ...common, entryPoints: ['mcp/server.ts'], outfile: 'dist-electron/mcp.cjs' });
