/** Puts the exported web page together: one file with the script, the fonts and the deck's assets. */
import fs from 'node:fs';
import path from 'node:path';
import type { PageData } from '../src/player/data';

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  woff2: 'font/woff2',
};

const dataUrl = (name: string, bytes: Buffer): string => `data:${MIME[name.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream'};base64,${bytes.toString('base64')}`;

/** The @font-face rules of the built app for `families`, with the font files inside them. */
export function fontFaces(assetsDir: string, families: string[]): string {
  const rules: string[] = [];
  for (const file of fs.readdirSync(assetsDir).filter((f) => f.endsWith('.css'))) {
    for (const [rule] of fs.readFileSync(path.join(assetsDir, file), 'utf8').matchAll(/@font-face\s*\{[^}]*\}/g)) {
      const family = /font-family:\s*["']?([^;"']+)/.exec(rule)?.[1].trim();
      const woff2 = /url\(\s*["']?([^)"']+\.woff2)/.exec(rule)?.[1];
      if (!family || !woff2 || !families.includes(family)) continue;
      const bytes = fs.readFileSync(path.join(assetsDir, path.basename(woff2)));
      rules.push(rule.replace(/src:[^;}]+/, `src:url(${dataUrl('f.woff2', bytes)}) format("woff2")`));
    }
  }
  return rules.join('\n');
}

const escapeText = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function pageHtml(o: {
  title: string;
  spec: PageData['spec'];
  assets: { name: string; bytes: Buffer }[];
  script: string;
  style: string;
}): string {
  const data: PageData = { spec: o.spec, assets: Object.fromEntries(o.assets.map((a) => [a.name, dataUrl(a.name, a.bytes)])) };
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src data: blob:">
<title>${escapeText(o.title)}</title>
<style>
html, body { margin: 0; height: 100%; overflow: hidden; }
${o.style.replace(/<\/style/gi, '<\\/style')}
</style>
</head>
<body>
<script id="deck" type="application/json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>
<script>${o.script.replace(/<\/script/gi, '<\\/script')}</script>
</body>
</html>
`;
}
