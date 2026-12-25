/**
 * The opening's looks, as pictures of this deck's own opening with each of them: in the Content
 * tab and in the opening's right-click menu.
 */
import { useContext, useEffect, useState } from 'react';
import * as THREE from 'three';
import { DeckScene } from '../engine/deck';
import { MOSAIC, mosaicPick } from '../engine/opening';
import { FORMAT_SIZE, OPENING_TEMPLATES, type DeckSpec, type OpeningTemplate } from '../engine/types';
import { shownCards, toDeckSpec, type Project } from '../project/schema';
import { FieldContext } from './Fields';

/** Pixels across the short side of a picture: twice the size it shows at, for dense screens. */
const SHORT = 240;

let painter: THREE.WebGLRenderer | null = null;
/** One renderer for every picture, so they are drawn one after the other. */
let queue: Promise<unknown> = Promise.resolve();

async function draw(spec: DeckSpec): Promise<string> {
  if (!painter) {
    painter = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    painter.shadowMap.enabled = true;
    painter.shadowMap.type = THREE.VSMShadowMap;
    painter.shadowMap.autoUpdate = false;
  }
  const full = FORMAT_SIZE[spec.format ?? '9:16'];
  const k = SHORT / Math.min(full.width, full.height);
  const [w, h] = [Math.round(full.width * k), Math.round(full.height * k)];
  painter.setSize(w, h, false);
  const deck = new DeckScene(spec, painter.capabilities.getMaxAnisotropy(), undefined, { still: true, offscreen: true });
  try {
    await deck.prepare();
    deck.setSize(w, h);
    deck.render(painter, deck.rest.opening ?? 0);
    return painter.domElement.toDataURL();
  } finally {
    deck.dispose();
  }
}

/**
 * What the opening shows: four of the cards in a "Mosaic"; in the others only their backs if
 * anything, so blank cards stand for them.
 */
function openingOnly(project: Project, urlOf: (a: string) => string | undefined, template: OpeningTemplate): DeckSpec {
  const spec = toDeckSpec(project, urlOf);
  const count = Math.min(3, Math.max(1, shownCards(project).length));
  const theme = Object.values(project.theme.palettes)[0];
  return {
    ...spec,
    intro: { ...spec.intro, template, hidden: false },
    cards: template === 'mosaic' && spec.cards.length >= MOSAIC ? mosaicPick(spec.cards).map((i) => spec.cards[i]) : Array.from({ length: count }, () => ({ type: 'blank', blocks: [], data: {}, theme, transition: spec.cards[0]?.transition ?? 'flip' })),
  };
}

function useOpeningPictures(project: Project): string[] {
  const { urlOf } = useContext(FieldContext);
  const [pics, setPics] = useState<string[]>([]);
  // nothing else in the project shows in an opening
  const cards = shownCards(project);
  // of the cards only a "Mosaic" shows anything, once there are four of them
  const shown = cards.length >= MOSAIC ? mosaicPick(toDeckSpec(project, urlOf).cards).map((i) => cards[i]) : cards.length;
  const key = JSON.stringify([project.format, project.intro, project.header, project.theme, project.wallpaper, project.fonts, shown]);
  useEffect(() => {
    let live = true;
    const handle = window.setTimeout(() => {
      queue = queue.then(async () => {
        const out: string[] = [];
        for (const t of OPENING_TEMPLATES) {
          if (!live) return;
          out.push(await draw(openingOnly(project, urlOf, t.id)).catch(() => ''));
        }
        if (live) setPics(out);
      });
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(handle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, urlOf]);
  return pics;
}

export function OpeningTemplates({ project, onPick }: { project: Project; onPick: (template: OpeningTemplate) => void }): React.JSX.Element {
  const pics = useOpeningPictures(project);
  const current = project.intro.template ?? 'stack';
  return (
    <div
      className={`tgrid openings ${project.format === '16:9' ? 'wide' : ''}`}
      onKeyDown={(e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
        if (!step) return;
        e.preventDefault();
        const all = [...e.currentTarget.querySelectorAll('button')];
        all[all.indexOf(document.activeElement as HTMLButtonElement) + step]?.focus();
      }}
    >
      {OPENING_TEMPLATES.map((t, i) => (
        <button key={t.id} type="button" aria-pressed={current === t.id} onClick={() => onPick(t.id)}>
          {pics[i] ? <img src={pics[i]} alt="" /> : <i />}
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

/** The project with its opening in another look. */
export const withTemplate = (d: Project, template: OpeningTemplate): void => {
  // the stack is what a project has when it says nothing
  d.intro.template = template === 'stack' ? undefined : template;
};
