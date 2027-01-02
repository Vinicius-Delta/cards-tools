import { FORMAT_SIZE, type Format } from '../engine/types';
import { DEMO_PROJECT } from '../demo/demo-deck';
import { AssetStore } from '../project/assets';
import { isVideoName } from '../project/media';
import { cardSpec, parseProject, shownCards, toDeckSpec, usedAssets, type Project } from '../project/schema';
import { ASSET_REF } from '../player/data';
import { exportGif, sequenceSpec, type GifPlan } from './gif';
import { cutsOf } from './limits';
import { colorsOfPicture } from './picture-colors';
import { reviewCard } from './review';
import { pngNames } from './names';
import { faceThumb } from './thumbs';
import type { LaunchArgs } from '../renderer/api';
import { pngOf, Preview } from './preview';

const PREVIEW_WIDTH = { '9:16': 540, '16:9': 720, '4:5': 540 };

/** The format whose shape a frame of this size has: wide, a post's 4:5, or tall. */
function formatOf({ width, height }: { width: number; height: number }): Format {
  if (width > height) return '16:9';
  return width < height && width / height > 0.7 ? '4:5' : '9:16';
}

/** Command-line modes: `--export=<mp4>`, `--pngs=<dir>` (a 4:5 post), `--stills=<dir>` and `--preview=<dir>`, for the demo or `--project=<dir>`. */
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
      assets.loadVideos(opened.media);
    }
    if (args.preview && args.colors) {
      const url = assets.urlOf(args.colors);
      if (!url) throw new Error(`The project has no picture ${args.colors}`);
      const colors = await colorsOfPicture(url);
      if (!colors) throw new Error('No colors could be read from that picture');
      await window.api.quit(0, JSON.stringify({ colors }));
      return;
    }
    if (args.preview) {
      // cards as they rest in the video, one picture each, and what of their words is cut
      const shown = shownCards(project);
      const out: { card: number | string; file: string; cut: string[]; warnings?: unknown[]; hidden?: boolean }[] = [];
      for (const n of args.pick) {
        const card = project.cards[n - 1];
        if (!card) throw new Error(`There is no card ${n}`);
        const spec = cardSpec(project, card, (a) => assets.urlOf(a));
        const picture = await faceThumb({
          type: spec.type,
          blocks: spec.blocks,
          format: project.format,
          data: spec.data,
          theme: spec.theme,
          fonts: project.fonts,
          brand: project.header.brand,
          footer: project.header.footer,
          index: Math.max(0, shown.indexOf(card)),
          total: Math.max(1, shown.length),
          width: PREVIEW_WIDTH[project.format],
        });
        const file = `card-${n}.png`;
        await window.api.saveStill(file, await pngOf(picture.canvas));
        const found = await reviewCard({ type: spec.type, blocks: spec.blocks, data: spec.data, theme: spec.theme, fonts: project.fonts, format: project.format });
        // where on the card they are is for the editor
        out.push({ card: n, file, cut: cutsOf(project, card), warnings: found.map(({ box: _box, ...w }) => w) });
      }
      if (args.ends.length) {
        if (!shown.length) throw new Error('The opening and closing show the cards: add one first');
        // a hidden end is drawn too, and said to be hidden
        const whole = { ...project, intro: { ...project.intro, hidden: false }, outro: { ...project.outro, hidden: false } };
        const { width, height } = FORMAT_SIZE[project.format];
        preview.setFormat(project.format);
        await preview.setDeck(toDeckSpec(whole, (a) => assets.urlOf(a)));
        preview.setCaptureSize(width / 2, height / 2);
        for (const end of args.ends) {
          const at = preview.rest?.[end];
          if (at == null) throw new Error(`There is no ${end} to draw`);
          await preview.seekOpening(at);
          preview.renderAt(at);
          const file = `${end}.png`;
          await window.api.saveStill(file, await pngOf(preview.renderer.domElement));
          const hidden = !!(end === 'opening' ? project.intro : project.outro).hidden;
          out.push({ card: end, file, cut: preview.misfits(at), ...(hidden ? { hidden } : {}) });
        }
      }
      await window.api.quit(0, JSON.stringify({ cards: out }));
      return;
    }
    if (args.pngs) {
      if (project.format !== '4:5') throw new Error('Pictures are exported from a 4:5 project');
      if (!shownCards(project).length) throw new Error('There are no cards to export');
      preview.setFormat(project.format);
      await preview.setDeck(toDeckSpec(project, (a) => assets.urlOf(a)));
      const files: string[] = [];
      await preview.exportPngs(
        args.captions ? 'captioned' : 'post',
        FORMAT_SIZE[project.format],
        async (name, png) => {
          await window.api.saveStill(name, png);
          files.push(name);
        },
        pngNames(project),
      );
      await window.api.quit(0, JSON.stringify({ files }));
      return;
    }
    const size = { width: args.width, height: args.height };
    if (args.gif || args.html) {
      const format = formatOf(size);
      const p = { ...project, format } as Project;
      if (args.html) {
        const spec = toDeckSpec(p, (a) => (assets.has(a) ? ASSET_REF + a : undefined));
        const used = usedAssets(p);
        const res = await window.api.savePage({ out: args.html, title: p.name, spec, images: assets.all(used), videos: [...used].filter((a) => isVideoName(a) && assets.has(a)) });
        await window.api.quit(0, JSON.stringify(res));
        return;
      }
      const spec = toDeckSpec(p, (a) => assets.urlOf(a));
      const picks = (args.pick.length ? args.pick : [1]).map((n) => n - 1);
      let plan: GifPlan = { kind: 'sequence', spec: sequenceSpec(spec, picks) };
      if (picks.length === 1) {
        preview.setFormat(format);
        await preview.setDeck(spec);
        const part = preview.parts!.cards[picks[0]];
        plan = { kind: 'card', spec, index: picks[0], seconds: part.end - part.start };
      }
      const res = await exportGif(plan, args.gif!);
      await window.api.quit(0, JSON.stringify(res));
      return;
    }
    // the cards take the shape of the frame that was asked for
    project = { ...project, format: formatOf(size) };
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
        if (face) await window.api.saveStill(`face-${i}-${info!.typeOf(i)}-${tag(lt)}.png`, await pngOf(face));
        n++;
      }
    }
    for (const t of args.times) {
      await preview.seekOpening(t);
      preview.renderAt(t);
      await window.api.saveStill(`scene-${tag(t)}.png`, await pngOf(preview.renderer.domElement));
      n++;
    }
    await window.api.quit(0, JSON.stringify({ stills: n, duration: preview.duration }));
  } catch (err) {
    await window.api.quit(1, String(err));
  }
}

export { FORMAT_SIZE };
