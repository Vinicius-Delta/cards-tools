import { defineConfig } from 'vite';
import path from 'node:path';

export default defineConfig({
  root: path.resolve(__dirname, 'src/renderer'),
  base: './',
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
    target: 'chrome130',
    // the app, its splash and presentation, and the hidden pages that draw PowerPoint slides and PDF pages
    rollupOptions: { input: { index: path.resolve(__dirname, 'src/renderer/index.html'), slides: path.resolve(__dirname, 'src/renderer/slides.html'), pdf: path.resolve(__dirname, 'src/renderer/pdf.html'), splash: path.resolve(__dirname, 'src/renderer/splash.html'), present: path.resolve(__dirname, 'src/renderer/present.html') } },
  },
});
