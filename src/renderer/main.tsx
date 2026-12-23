import { createRoot } from 'react-dom/client';
import { App } from '../app/App';
import { runHeadless } from '../app/headless';
import '../app/app.css';
// Fonts drawn into the video, bundled with the app.
import '@fontsource/figtree/latin-400.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-600.css';
import '@fontsource/figtree/latin-700.css';
import '@fontsource/figtree/latin-ext-400.css';
import '@fontsource/figtree/latin-ext-500.css';
import '@fontsource/figtree/latin-ext-600.css';
import '@fontsource/figtree/latin-ext-700.css';
import '@fontsource/gelasio/latin-400.css';
import '@fontsource/gelasio/latin-400-italic.css';
import '@fontsource/gelasio/latin-ext-400.css';
import '@fontsource/gelasio/latin-ext-400-italic.css';
import '@fontsource/cascadia-mono/latin-700.css';
import '@fontsource/cascadia-mono/latin-ext-700.css';

async function main(): Promise<void> {
  // Canvas text does not trigger a font download by itself: load every bundled face before drawing.
  await Promise.all([...document.fonts].map((f) => f.load()));
  const args = typeof window.api !== 'undefined' ? await window.api.args() : null;
  if (args && (args.export || args.stills)) {
    await runHeadless(args);
    return;
  }
  createRoot(document.getElementById('root')!).render(<App />);
}

void main();
