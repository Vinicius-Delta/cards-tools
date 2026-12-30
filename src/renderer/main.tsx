import { createRoot } from 'react-dom/client';
import { App } from '../app/App';
import { runHeadless } from '../app/headless';
import '../app/app.css';
import './fonts';

async function main(): Promise<void> {
  // Canvas text does not trigger a font download by itself: load every bundled face before drawing.
  const faces = [...document.fonts];
  let loaded = 0;
  void window.api?.loading('Loading fonts…', 0.15);
  await Promise.all(
    faces.map((f) =>
      f.load().then(() => {
        if (++loaded % 24 === 0) void window.api?.loading('Loading fonts…', 0.15 + (0.45 * loaded) / faces.length);
      }),
    ),
  );
  const args = typeof window.api !== 'undefined' ? await window.api.args() : null;
  if (args && (args.export || args.stills || args.preview || args.pngs || args.gif || args.html)) {
    await runHeadless(args);
    return;
  }
  createRoot(document.getElementById('root')!).render(<App />);
}

void main();
