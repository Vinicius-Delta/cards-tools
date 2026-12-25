/**
 * The looks of the opening and of the closing, as pictures of this deck's own with each of them: in
 * the Content tab and in the right-click menu of either end.
 */
import { useContext, useEffect, useState } from 'react';
import * as THREE from 'three';
import { DeckScene } from '../engine/deck';
import { MOSAIC, mosaicPick } from '../engine/opening';
import { CLOSING_TEMPLATES, FORMAT_SIZE, OPENING_TEMPLATES, type CardSpec, type ClosingTemplate, type DeckSpec, type OpeningTemplate } from '../engine/types';
import { recapPoints, shownCards, toDeckSpec, type Project } from '../project/schema';
import { FieldContext } from './Fields';

export type End = 'intro' | 'outro';
type UrlOf = (a: string) => string | undefined;

/** Pixels across the short side of a picture: twice the size it shows at, for dense screens. */
const SHORT = 240;

let painter: THREE.WebGLRenderer | null = null;
/** One renderer for every picture, so they are drawn one after the other. */
let queue: Promise<unknown> = Promise.resolve();

async function draw(spec: DeckSpec, end: End): Promise<string> {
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
    deck.render(painter, (end === 'intro' ? deck.rest.opening : deck.rest.closing) ?? 0);
    return painter.domElement.toDataURL();
  } finally {
    deck.dispose();
  }
}

/** Cards that only fill a place: in most looks they show their backs, if anything. */
function blanks(project: Project, spec: DeckSpec): CardSpec[] {
  const count = Math.min(3, Math.max(1, shownCards(project).length));
  const theme = Object.values(project.theme.palettes)[0];
  return Array.from({ length: count }, () => ({ type: 'blank', blocks: [], data: {}, theme, transition: spec.cards[0]?.transition ?? 'flip' }));
}

/** What the opening shows: four of the cards in a "Mosaic", and no card's face in the others. */
function openingOnly(project: Project, urlOf: UrlOf, template: OpeningTemplate): DeckSpec {
  const spec = toDeckSpec(project, urlOf);
  return {
    ...spec,
    intro: { ...spec.intro, template, hidden: false },
    cards: template === 'mosaic' && spec.cards.length >= MOSAIC ? mosaicPick(spec.cards).map((i) => spec.cards[i]) : blanks(project, spec),
  };
}

/** What the closing shows: every card in the "Grid", and none in the others. */
function closingOnly(project: Project, urlOf: UrlOf, template: ClosingTemplate): DeckSpec {
  const spec = toDeckSpec({ ...project, outro: { ...project.outro, template: template === 'grid' ? undefined : template, hidden: false } }, urlOf);
  // a "Recap" with too few points shows as the grid does
  const grid = template === 'grid' || (template === 'recap' && (spec.outro.points?.length ?? 0) < 2);
  return { ...spec, intro: { ...spec.intro, hidden: true }, cards: grid && spec.cards.length ? spec.cards : blanks(project, spec) };
}

function usePictures(project: Project, end: End): string[] {
  const { urlOf } = useContext(FieldContext);
  const [pics, setPics] = useState<string[]>([]);
  const cards = shownCards(project);
  // of the cards a "Mosaic" shows four, and the closing's grid all of them
  const seen = end === 'outro' ? [cards, recapPoints(project)] : cards.length >= MOSAIC ? mosaicPick(toDeckSpec(project, urlOf).cards).map((i) => cards[i]) : cards.length;
  const key = JSON.stringify([project.format, project[end], project.header, project.theme, project.wallpaper, project.fonts, seen]);
  useEffect(() => {
    let live = true;
    const handle = window.setTimeout(() => {
      queue = queue.then(async () => {
        const specs = end === 'intro' ? OPENING_TEMPLATES.map((t) => () => openingOnly(project, urlOf, t.id)) : CLOSING_TEMPLATES.map((t) => () => closingOnly(project, urlOf, t.id));
        const out: string[] = [];
        for (const spec of specs) {
          if (!live) return;
          out.push(await draw(spec(), end).catch(() => ''));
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

export function EndTemplates({ project, end, onPick }: { project: Project; end: End; onPick: (change: (d: Project) => void) => void }): React.JSX.Element {
  const pics = usePictures(project, end);
  const list = end === 'intro' ? OPENING_TEMPLATES : CLOSING_TEMPLATES;
  const current = project[end].template ?? list[0].id;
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
      {list.map((t, i) => (
        <button key={t.id} type="button" aria-pressed={current === t.id} onClick={() => onPick((d) => setTemplate(d, end, t.id))}>
          {pics[i] ? <img src={pics[i]} alt="" /> : <i />}
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Puts one end of the project in another look. */
function setTemplate(d: Project, end: End, template: OpeningTemplate | ClosingTemplate): void {
  // the first look is what a project has when it says nothing
  if (end === 'intro') d.intro.template = template === 'stack' ? undefined : (template as OpeningTemplate);
  else d.outro.template = template === 'grid' ? undefined : (template as ClosingTemplate);
}
