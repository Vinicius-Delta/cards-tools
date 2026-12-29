import { defineConfig } from 'vite';
import path from 'node:path';

export default defineConfig({
  root: path.resolve(__dirname, 'src/renderer'),
  base: './',
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
    target: 'chrome130',
    // the app, and the hidden page that draws PowerPoint slides
    rollupOptions: { input: { index: path.resolve(__dirname, 'src/renderer/index.html'), slides: path.resolve(__dirname, 'src/renderer/slides.html') } },
  },
});
