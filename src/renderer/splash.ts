// The window shown while the app loads, and again when "cards" in the top bar is clicked. The main
// process says how far the app is (electron/splash.ts).
import './fonts/erica-one.css';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-500.css';
import '@fontsource/inter/latin-600.css';

const asked = new URLSearchParams(location.search);
document.getElementById('version')!.textContent = `Version ${asked.get('version') ?? ''}`;

(window as unknown as { step: (text: string, done: number) => void }).step = (text, done) => {
  document.getElementById('status')!.textContent = text;
  document.getElementById('bar')!.setAttribute('width', String(Math.round(206 * Math.min(1, Math.max(0, done)))));
};

if (asked.has('about')) {
  document.body.classList.add('about');
  window.addEventListener('click', () => window.close());
  window.addEventListener('keydown', () => window.close());
}
