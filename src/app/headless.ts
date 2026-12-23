import { FORMAT_SIZE } from '../engine/types';
import { DEMO_PROJECT } from '../demo/demo-deck';
import { AssetStore } from '../project/assets';
import { parseProject, toDeckSpec, type Project } from '../project/schema';
import type { LaunchArgs } from '../renderer/api';
import { Preview } from './preview';

const blobOf = (c: HTMLCanvasElement): Promise<Uint8Array> =>
  new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? void b.arrayBuffer().then((ab) => resolve(new Uint8Array(ab))) : reject(new Error('toBlob failed'))), 'image/png'),
  );

/** Command-line modes: `--export=<mp4>` and `--stills=<dir>`, for the demo or `--project=<dir>`. */
export async function runHeadless(args: LaunchArgs): Promise<void> {
  const canvas = document.createElement('canvas');
  document.body.appendChild(canvas);
  const preview = new Preview(canvas, null);
  try {
    let project: Project = DEMO_PROJECT;
    const assets = new AssetStore();
    if (args.project) {
      const opened = await window.api.openProject(args.project);
      if (!opened) throw new Error(`Could not open project ${args.project}`);
      project = parseProject(JSON.parse(opened.json));
      for (const [name, bytes] of Object.entries(opened.assets)) assets.load(name, bytes);
    }
    const size = { width: args.width, height: args.height };
    // the cards take the shape of the frame that was asked for
    project = { ...project, format: size.width > size.height ? '16:9' : '9:16' };
    preview.setFormat(project.format);
    await preview.setDeck(toDeckSpec(project, (a) => assets.urlOf(a)));

    if (args.export) {
      const res = await preview.exportMp4({ out: args.export, ...size, fps: args.fps });
      await window.api.quit(0, JSON.stringify({ duration: preview.duration, ...res }));
      return;
    }

    // stills
    const tag = (x: number): string => x.toFixed(2).replace('.', 'p');
    preview.setCaptureSize(size.width, size.height);
    let n = 0;
    const info = preview.deckInfo;
    for (let i = 0; i < (info?.count ?? 0); i++) {
      for (const lt of args.faces) {
        const face = preview.faceAt(i, lt);
        if (face) await window.api.saveStill(`face-${i}-${info!.typeOf(i)}-${tag(lt)}.png`, await blobOf(face));
        n++;
      }
    }
    for (const t of args.times) {
      preview.renderAt(t);
      await window.api.saveStill(`scene-${tag(t)}.png`, await blobOf(preview.renderer.domElement));
      n++;
    }
    await window.api.quit(0, JSON.stringify({ stills: n, duration: preview.duration }));
  } catch (err) {
    await window.api.quit(1, String(err));
  }
}

export { FORMAT_SIZE };
