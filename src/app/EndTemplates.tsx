/**
 * The looks of the opening and of the closing, as pictures of this deck's own with each of them: in
 * a panel off the Content tab and in the right-click menu of either end.
 */
import { useContext, useEffect, useState } from 'react';
import * as THREE from 'three';
import { DeckScene } from '../engine/deck';
import { MOSAIC, mosaicPick } from '../engine/opening';
import { CLOSING_TEMPLATES, FORMAT_SIZE, OPENING_TEMPLATES, type CardSpec, type ClosingTemplate, type DeckSpec, type FaceTheme, type OpeningTemplate, type RecapPoint } from '../engine/types';
import { recapPoints, shownCards, toDeckSpec, type Project } from '../project/schema';
import { whenBooted } from './boot';
import { breathe } from './breathe';
import { FieldContext } from './Fields';
import { Popover, usePopover } from './Popover';

export type End = 'intro' | 'outro';
type UrlOf = (a: string) => string | undefined;

/** Pixels across the short side of a picture: twice the size it shows at, for dense screens. */
const SHORT = 240;
/** The size of the faces in a picture, against their own: no card shows bigger than that in one. */
const TEXELS = 0.25;
/** The pictures last drawn of each end, shown again without drawing while nothing in them changed. */
const kept: Partial<Record<End, { key: string; urlOf: UrlOf; pics: string[] }>> = {};

let painter: THREE.WebGLRenderer | null = null;
/** One renderer for every picture, so they are drawn one after the other. */
let queue: Promise<unknown> = Promise.resolve();
/** The last scene drawn, let go only after the next one: what they share stays compiled. */
let held: DeckScene | null = null;
/** Resolves when the window has nothing else to do, so that pictures nobody sees yet wait. */
const rest = (): Promise<void> => new Promise((done) => void window.requestIdleCallback(() => done(), { timeout: 500 }));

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
  const deck = new DeckScene(spec, painter.capabilities.getMaxAnisotropy(), undefined, { still: true, offscreen: true, texels: TEXELS });
  try {
    await deck.prepare();
    deck.setSize(w, h);
    const at = (end === 'intro' ? deck.rest.opening : deck.rest.closing) ?? 0;
    // the cards are drawn one at a time, so that the window goes on answering meanwhile
    for (const _ of deck.warm(painter, () => at)) await breathe();
    deck.render(painter, at);
    return painter.domElement.toDataURL();
  } finally {
    held?.dispose();
    held = deck;
  }
}

/**
 * Stand-ins for pictures a look needs and the project does not have yet: a dusk for a "Full
 * picture", a screen for each side of a "Before / after". They are in these small pictures only:
 * never in the project, the preview or an export.
 */
let drawn: { scene: string; before: string; after: string } | null = null;
function standIns(): NonNullable<typeof drawn> {
  if (drawn) return drawn;
  const paint = (w: number, h: number, art: (ctx: CanvasRenderingContext2D) => void): string => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    art(canvas.getContext('2d')!);
    return canvas.toDataURL();
  };
  // square, with the sun where both a tall and a wide crop keep it
  const scene = paint(960, 960, (ctx) => {
    const sky = ctx.createLinearGradient(0, 0, 0, 960);
    sky.addColorStop(0, '#2b2340');
    sky.addColorStop(0.55, '#b0626e');
    sky.addColorStop(1, '#e8a878');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 960, 960);
    ctx.fillStyle = '#ffdca8';
    ctx.beginPath();
    ctx.arc(620, 370, 110, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3a2a4a';
    ctx.beginPath();
    for (const [x, y] of [[0, 640], [280, 520], [520, 690], [760, 560], [960, 660], [960, 960], [0, 960]]) ctx.lineTo(x, y);
    ctx.fill();
  });
  const screen = (dark: string, blocks: string[]): string =>
    paint(960, 720, (ctx) => {
      const box = (x: number, y: number, w: number, h: number, r: number, color: string): void => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fill();
      };
      box(0, 0, 960, 720, 0, '#f4f2ee');
      box(48, 48, 864, 200, 28, dark);
      box(92, 112, 430, 40, 12, '#f4f2ee');
      blocks.forEach((color, i) => box(48 + i * 296, 288, 272, 260, 28, color));
      box(48, 588, 864, 90, 45, dark);
    });
  drawn = { scene, before: screen('#8d8a86', ['#c9c6c1', '#c9c6c1', '#c9c6c1']), after: screen('#232220', ['#a8bb8a', '#e9c382', '#b9a8da']) };
  return drawn;
}

const paletteAt = (project: Project, i: number): FaceTheme => {
  const all = Object.values(project.theme.palettes);
  return all[i % all.length];
};

/** Cards that only fill a place: in most looks they show their backs, if anything. */
function blanks(project: Project, spec: DeckSpec, count = 3): CardSpec[] {
  return Array.from({ length: count }, (_, i) => ({ type: 'blank', blocks: [], data: {}, theme: paletteAt(project, i), transition: spec.cards[0]?.transition ?? 'flip' }));
}

/** As many cards as a look that shows their faces needs: the deck's own, then blank ones. */
const faces = (project: Project, spec: DeckSpec, cards: CardSpec[]): CardSpec[] => [...cards, ...blanks(project, spec, Math.max(0, MOSAIC - cards.length))];

/** What the opening shows: four of the cards in a "Mosaic", and no card's face in the others. */
function openingOnly(project: Project, urlOf: UrlOf, template: OpeningTemplate): DeckSpec {
  const spec = toDeckSpec(project, urlOf);
  const intro = { ...spec.intro, template, hidden: false };
  if (template === 'picture') intro.image ||= standIns().scene;
  if (template === 'compare') {
    intro.before ||= standIns().before;
    intro.after ||= standIns().after;
  }
  return { ...spec, intro, cards: template === 'mosaic' ? faces(project, spec, mosaicPick(spec.cards).map((i) => spec.cards[i])) : blanks(project, spec) };
}

/** What a "Recap" picture shows: the deck's points, then stand-ins up to three if it has under two. */
function samplePoints(project: Project, points: RecapPoint[]): RecapPoint[] {
  if (points.length >= 2) return points;
  const samples = ['The problem', 'The idea', 'The result'].slice(points.length);
  return [...points, ...samples.map((text, i) => ({ kicker: '', text, theme: paletteAt(project, points.length + i) }))];
}

/** What the closing shows: every card in the "Grid", and none in the others. */
function closingOnly(project: Project, urlOf: UrlOf, template: ClosingTemplate): DeckSpec {
  const spec = toDeckSpec({ ...project, outro: { ...project.outro, template: template === 'grid' ? undefined : template, hidden: false } }, urlOf);
  const outro = { ...spec.outro };
  if (template === 'recap') outro.points = samplePoints(project, outro.points ?? []);
  // a "Contact" with no link yet has no QR code to show
  if (template === 'contact' && !outro.url.trim()) outro.url = 'example.com';
  return { ...spec, outro, intro: { ...spec.intro, hidden: true }, cards: template === 'grid' ? faces(project, spec, spec.cards) : blanks(project, spec) };
}

function usePictures(project: Project, end: End): string[] {
  const { urlOf } = useContext(FieldContext);
  const [pics, setPics] = useState<string[]>([]);
  const cards = shownCards(project);
  // of the cards a "Mosaic" shows four, and the closing's grid all of them
  const seen = end === 'outro' ? [cards, recapPoints(project)] : mosaicPick(toDeckSpec(project, urlOf).cards).map((i) => cards[i]);
  // every look is drawn whichever one is in use, so changing it, or hiding the end, redraws nothing
  const { template: _template, hidden: _hidden, ...words } = project[end];
  const key = JSON.stringify([project.format, words, project.header, project.theme, project.wallpaper, project.fonts, seen]);
  useEffect(() => {
    const same = kept[end];
    if (same && same.key === key && same.urlOf === urlOf) {
      setPics(same.pics);
      return;
    }
    let live = true;
    const handle = window.setTimeout(() => {
      queue = queue.then(async () => {
        await whenBooted;
        const specs = end === 'intro' ? OPENING_TEMPLATES.map((t) => () => openingOnly(project, urlOf, t.id)) : CLOSING_TEMPLATES.map((t) => () => closingOnly(project, urlOf, t.id));
        // the look in use first, since the button shows it; the others as the window has time
        const list = end === 'intro' ? OPENING_TEMPLATES : CLOSING_TEMPLATES;
        const current = Math.max(0, list.findIndex((t) => t.id === project[end].template));
        const out: string[] = [];
        for (const i of [current, ...specs.keys()].filter((n, at, all) => all.indexOf(n) === at)) {
          if (i !== current) await rest();
          if (!live) return;
          out[i] = await draw(specs[i](), end).catch(() => '');
          if (i === current && live) setPics((old) => Object.assign([...old], { [i]: out[i] }));
        }
        if (!live) return;
        // one that failed is drawn again next time
        if (out.every(Boolean)) kept[end] = { key, urlOf, pics: out };
        setPics(out);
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

/** The looks of one end, to pick from: the one in use is marked. */
function EndGrid({ project, end, pics, onPick }: { project: Project; end: End; pics: string[]; onPick: (change: (d: Project) => void) => void }): React.JSX.Element {
  const list = end === 'intro' ? OPENING_TEMPLATES : CLOSING_TEMPLATES;
  const current = project[end].template ?? list[0].id;
  return (
    <div
      className={`tgrid openings ${project.format === '16:9' ? 'wide' : ''}`}
      onKeyDown={(e) => {
        const all = [...e.currentTarget.querySelectorAll('button')];
        // up and down go a row, as many as the grid has side by side
        const across = all.filter((b) => b.offsetTop === all[0].offsetTop).length;
        const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -across, ArrowDown: across }[e.key];
        if (!step) return;
        e.preventDefault();
        all[all.indexOf(document.activeElement as HTMLButtonElement) + step]?.focus();
      }}
    >
      {list.map((t, i) => (
        <button key={t.id} type="button" aria-pressed={current === t.id} data-autofocus={current === t.id || undefined} onClick={() => onPick((d) => setTemplate(d, end, t.id))}>
          {pics[i] ? <img src={pics[i]} alt="" /> : <i />}
          <span>{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export function EndTemplates({ project, end, onPick }: { project: Project; end: End; onPick: (change: (d: Project) => void) => void }): React.JSX.Element {
  return <EndGrid project={project} end={end} pics={usePictures(project, end)} onPick={onPick} />;
}

/** The look of one end: a button that opens them all, as the theme's and the motion's do. */
export function EndPicker({ project, end, onPick }: { project: Project; end: End; onPick: (change: (d: Project) => void) => void }): React.JSX.Element {
  const pop = usePopover();
  const pics = usePictures(project, end);
  const list = end === 'intro' ? OPENING_TEMPLATES : CLOSING_TEMPLATES;
  const current = Math.max(0, list.findIndex((t) => t.id === project[end].template));
  const wide = project.format === '16:9' ? ' wide' : '';
  return (
    <>
      <button type="button" className={`picker themepick endpick${wide}`} aria-haspopup="dialog" aria-expanded={pop.open?.id === 'end'} onClick={(e) => pop.toggle('end', e)}>
        {pics[current] ? <img src={pics[current]} alt="" /> : <b />}
        {list[current].label}
        <i aria-hidden="true">⌄</i>
      </button>
      {pop.open ? (
        <Popover anchor={pop.open.anchor} label={end === 'intro' ? 'Opening template' : 'Closing template'} className={`ends${wide}`} focus={pop.open.focus} onClose={pop.close}>
          <EndGrid
            project={project}
            end={end}
            pics={pics}
            onPick={(change) => {
              pop.close(true);
              onPick(change);
            }}
          />
        </Popover>
      ) : null}
    </>
  );
}

/** Puts one end of the project in another look. */
function setTemplate(d: Project, end: End, template: OpeningTemplate | ClosingTemplate): void {
  // the first look is what a project has when it says nothing
  if (end === 'intro') d.intro.template = template === 'stack' ? undefined : (template as OpeningTemplate);
  else d.outro.template = template === 'grid' ? undefined : (template as ClosingTemplate);
}
