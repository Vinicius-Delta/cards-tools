import { createRoot } from 'react-dom/client';
import { App } from '../app/App';
import { runHeadless } from '../app/headless';
import '../app/app.css';

async function main(): Promise<void> {
  await document.fonts.ready;
  const args = typeof window.api !== 'undefined' ? await window.api.args() : null;
  if (args && (args.export || args.stills)) {
    await runHeadless(args);
    return;
  }
  createRoot(document.getElementById('root')!).render(<App />);
}

void main();
