/**
 * The Design tab's wallpaper: a picture behind the video in place of color A, placed by hand in the
 * same editor as a card's picture, and blurred once the cards come in if asked to.
 */
import { useContext, useState } from 'react';
import * as THREE from 'three';
import { framingOf, UNFRAMED, type Box, type Framing } from '../cards/framing';
import { frameOf, loadPicture } from '../cards/picture';
import { DeckScene } from '../engine/deck';
import { FORMAT_SIZE } from '../engine/types';
import { drawShade, drawWallpaper, isLight, ON_DARK, ON_LIGHT } from '../engine/wallpaper';
import { BLUR_AMOUNT, shownCards, toDeckSpec, type Project } from '../project/schema';
import { DropZone } from './DropZone';
import { FieldContext } from './Fields';
import { ImageEditor, type Surface } from './ImageEditor';
import type { Edit } from './Panels';

/** The cards and words of the video at a card's rest, to lay over the picture while it is placed. */
async function cardsOver(project: Project, urlOf: (a: string) => string | undefined): Promise<{ cards: HTMLCanvasElement; light: HTMLCanvasElement; dark: HTMLCanvasElement } | null> {
  const spec = toDeckSpec(project, urlOf);
  if (!spec.cards.length) return null;
  delete spec.wallpaper;
  const { width, height } = FORMAT_SIZE[project.format];
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.setSize(width, height, false);
  const deck = new DeckScene(spec, renderer.capabilities.getMaxAnisotropy());
  try {
    await deck.prepare();
    deck.setSize(width, height);
    // the second card has one on each side of it
    const { cards, words } = deck.layers(renderer, deck.rest.cards[Math.min(1, spec.cards.length - 1)]);
    return { cards, light: words(ON_LIGHT), dark: words(ON_DARK) };
  } finally {
    deck.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

async function videoSurface(project: Project, urlOf: (a: string) => string | undefined): Promise<Surface> {
  const url = urlOf(project.wallpaper!.image);
  if (!url) throw new Error('missing');
  const [picture, over] = await Promise.all([loadPicture(url), cardsOver(project, urlOf)]);
  const still = frameOf(picture);
  const { width, height } = FORMAT_SIZE[project.format];
  const face = document.createElement('canvas');
  face.width = width;
  face.height = height;
  const ctx = face.getContext('2d', { willReadFrequently: true })!;
  const area: Box = { x: 0, y: 0, w: width, h: height };
  const paint = (_: number, f: Framing, cards: boolean): Box => {
    ctx.reset();
    drawWallpaper(ctx, still, f, width, height);
    if (cards && over) {
      const light = isLight(face);
      drawShade(ctx, width, height, light);
      ctx.drawImage(over.cards, 0, 0);
      ctx.drawImage(light ? over.light : over.dark, 0, 0);
    }
    return area;
  };
  return { stills: [still], paint, face };
}

export function WallpaperSection({ project, edit }: { project: Project; edit: Edit }): React.JSX.Element {
  const ctx = useContext(FieldContext);
  const wall = project.wallpaper;
  const url = wall && ctx.urlOf(wall.image);
  const [editing, setEditing] = useState<DOMRect | null>(null);
  const [back, setBack] = useState<Element | null>(null);
  // a new picture starts over in its framing; the blur stays as it was set
  const add = async (files: File[]): Promise<void> => {
    const image = await ctx.addImage(files[0]);
    edit((d) => (d.wallpaper = { image, frame: UNFRAMED, blur: d.wallpaper?.blur ?? false, amount: d.wallpaper?.amount ?? BLUR_AMOUNT }));
  };
  const close = (): void => {
    setEditing(null);
    if (back instanceof HTMLElement) requestAnimationFrame(() => back.focus());
  };
  const name = wall?.image.replace(/^assets\//, '').replace(/-[0-9a-f]{8}(?=\.\w+$)/, '') ?? '';
  const cards = shownCards(project).length;

  return (
    <section className="block wallpaper">
      <h4 className="sec">
        Background <small>Optional</small>
      </h4>
      <DropZone title="Drop an image here" hint={wall && !url ? `Missing: ${wall.image}` : 'PNG, JPG or WebP'} choose="Choose…" onFiles={(f) => void add(f)}>
        {wall && url
          ? (choose) => (
              <>
                <img src={url} alt="" />
                <div className="bar">
                  <small>{name}</small>
                  <button
                    type="button"
                    onClick={(e) => {
                      setBack(e.currentTarget);
                      setEditing(e.currentTarget.getBoundingClientRect());
                    }}
                  >
                    Edit…
                  </button>
                  <button type="button" onClick={choose}>
                    Replace…
                  </button>
                  <button type="button" onClick={() => edit((d) => delete d.wallpaper)}>
                    Remove
                  </button>
                </div>
              </>
            )
          : undefined}
      </DropZone>
      {wall && url ? (
        <div className="blur">
          <button type="button" role="switch" aria-checked={wall.blur} className="switch" onClick={() => edit((d) => (d.wallpaper!.blur = !wall.blur))}>
            Blur
            <i />
          </button>
          {wall.blur ? (
            <>
              <label className="amount">
                <span>Amount</span>
                <input type="range" min={1} max={100} value={wall.amount} onChange={(e) => edit((d) => (d.wallpaper!.amount = Number(e.target.value)), 'wallpaper-blur')} />
                <small>{wall.amount}%</small>
              </label>
              <small className="hint">{project.intro.hidden ? 'Blurred from the first frame: the video has no opening.' : 'Sharp on the opening, blurs as cards come in.'}</small>
            </>
          ) : null}
        </div>
      ) : (
        <small className="hint">Without an image, color A fills the background.</small>
      )}
      {editing && wall && url ? (
        <ImageEditor
          title="Edit background"
          toggle="Cards"
          about={`Background behind the video${cards ? '' : ', which has no cards'}`}
          targets={[{ asset: wall.image }]}
          initial={[framingOf(wall.frame)]}
          load={() => videoSurface(project, ctx.urlOf)}
          origin={editing}
          onCancel={close}
          onDone={([frame]) => {
            edit((d) => (d.wallpaper!.frame = frame));
            close();
          }}
        />
      ) : null}
    </section>
  );
}
