/**
 * Writes the demo deck as a project folder (project.json + assets/) so the desktop app and the
 * `--project=<dir>` CLI mode have something to open. Run: npm run make:demo-project
 */
import fs from 'node:fs';
import path from 'node:path';
import { DEMO_PROJECT } from '../src/demo/demo-deck';

const dir = path.resolve(process.argv[2] ?? 'projects/orbit-demo');
fs.mkdirSync(path.join(dir, 'assets'), { recursive: true });
fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(DEMO_PROJECT, null, 2));
console.log(`wrote ${path.join(dir, 'project.json')}`);
