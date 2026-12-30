import type { Layout } from './layout';
import { WALL_FROM } from './wall';
import { clamp01, easeInCubic, easeInOutCubic, easeOutCubic } from './ease';
import { Track, type MoveOptions, type Pose } from './pose';
import { COMPARE_LENGTH } from './opening';
import { POINT_AT, POINT_IN, POINT_STEP, TURN } from './closing';
import type { ClosingTemplate, OpeningTemplate, RecapPoint, TimelineSpec, TransitionKind } from './types';

// ---- choreography constants (seconds unless noted) -------------------------------------------
const SHUFFLE_START = 0.7;
const SHUFFLE_STEP = 0.75;
const SHUFFLE_STEPS = 4;
const INTRO_EXIT_GAP = 0.25;
/** How long the closing rests unless told otherwise, and by when its words are all in. */
export const CLOSING_HOLD = 2.6;
const CLOSING_WORDS = 1.5;
const D_FLIP = 1.1;
const D_SWIPE = 0.9;
const D_DEAL = 0.85;
const D_RISE = 0.85;
const GRID_MOVE = 1.0;
const GRID_STAGGER = 0.06;
/** The wall of cards coming in, and leaving again on the way back to the start. */
const WALL_IN = 0.7;
const WALL_OUT = 0.45;
/** With the usual hold after it, a wall's closing lasts 9 s, however many cards it has. */
const WALL_LEAD = 9 - CLOSING_HOLD;
const MIN_HOLD = 1.2;
/** How long a card rests after landing when nothing else is asked, in seconds. */
export const CARD_REST = 6;
/** The way back to the start when the opening or the closing is there to return from. */
const LOOP_ENDS = 1.4;
/** A card's content starts revealing this long before it lands, and rests this long once done. */
export const REVEAL_LEAD = 0.3;
const REST_AFTER_REVEAL = 0.9;

/** A video card: it rests, grows to the screen, plays, goes back and rests again. */
export const VIDEO_LEAD = 1.5;
export const VIDEO_GROW = 0.6;
const VIDEO_TAIL = 0.45;

const INTRO_SCALE = 0.57;
/**
 * The stack of a "Big title" opening, in the lower right corner and partly out of the frame: center
 * (fractions of the frame) and lean of the front card, of the one behind it, per shape.
 */
const CORNER = {
  tall: [{ nx: 0.75, ny: 0.915, rz: 0.14 }, { nx: 0.9, ny: 0.855, rz: 0.34 }],
  wide: [{ nx: 0.855, ny: 0.99, rz: 0.1 }, { nx: 0.91, ny: 0.87, rz: 0.28 }],
};
/** Seconds what is behind an opening's words takes to give way to the background. */
const COVER_OUT = 0.75;
/** How long an end's own color takes to come or go. */
const TINT_FADE = 0.75;
/** A wide video opens with its words on the left and its stack on the right, shuffled up and down. */
const WIDE_INTRO_SCALE = 0.47;
const WIDE_STACK_NX = 0.685;
/** Before the first card comes in, that stack opens out across the frame and rests a moment. */
const SPREAD_SCALE = 0.382;
const SPREAD_MOVE = 0.8;
const SPREAD_REST = 0.45;
/** Seconds a wallpaper takes to blur, from when the first card sets off. */
const BLUR_IN = 0.9;
const NEIGHBOR_SCALE = 0.93;

/**
 * How long a loop's way back takes. With an opening or a closing the whole deck returns; with cards
 * alone, the last one turns into the first as cards do.
 */
export const loopLength = (opening: boolean, closing: boolean, first: TransitionKind): number =>
  opening || closing ? LOOP_ENDS : { flip: D_FLIP, swipe: D_SWIPE, deal: D_DEAL, rise: D_RISE }[first];

export interface ShellState {
  header: { brand: string; suffix: string };
  intro: { template: OpeningTemplate; kicker: string; headline: string; kickerAlpha: number; headlineAlpha: number };
  /** How much of each end's own color the page has, 0 to 1: it leaves with the opening and comes with the closing. */
  tint: { intro: number; outro: number };
  /**
   * How much of what an opening has behind its words (a picture, a before and after, four cards) is
   * in the frame: 1 under the opening, then gone. `coverAt` is the moment of it that shows.
   */
  cover: number;
  coverAt: number;
  captions: { kicker: string; line: string; alpha: number }[];
  /** 0 = header centered, 1 = on the left: beside the cards, and over the opening's words (wide videos). */
  side: number;
  /** The header steps out of the column while a card crosses it. */
  headerAlpha: number;
  outro: {
    template: ClosingTemplate;
    headline: string;
    headlineAlpha: number;
    lead: string;
    url: string;
    ctaAlpha: number;
    name: string;
    qr: boolean;
    points: RecapPoint[];
    /** How far a "Contact" card has turned in, 0 to 1. */
    turned: number;
    /** How far in each point of a "Recap" is, 0 to 1. */
    arrived: number[];
  };
}

/** Global times of a video's turn on the screen: growing from `grow`, playing from `start` to `end`, small again at `back`. */
export interface VideoSlot {
  grow: number;
  start: number;
  end: number;
  back: number;
}

/** One stretch of the video: the opening, a card (its arrival and rest) or the closing. */
export interface Part {
  start: number;
  end: number;
  /** Its length when nothing is set. */
  auto: number;
  /** The shortest it can be set to, so that the animation is never cut. */
  least: number;
  /** Seconds taken by moving in: what a set length holds beyond this is rest. */
  lead: number;
}

export interface Timeline {
  duration: number;
  /** Time at which each card's own content starts revealing (its local time 0). */
  revealAt: number[];
  /** Time at which each card finishes arriving at the center. */
  landing: number[];
  /** Time at which each card's hold ends (the next transition, or the pull-back, starts). */
  holdEnd: number[];
  /** How much of card c's words are in the picture at `t`, 0 to 1. */
  captionAlpha(c: number, t: number): number;
  /** Moments at which each part of the video is complete and at rest, for still pictures of it. */
  rest: { opening: number | null; cards: number[]; closing: number | null };
  /** Per card: when its video has the screen; null for a card without one. */
  videos: (VideoSlot | null)[];
  /** The video cut where each part takes over; their lengths, and the loop's, add up to the whole. */
  parts: { opening: Part | null; cards: Part[]; closing: Part | null };
  /** When what an opening has behind its words is gone from the frame; 0 where it has nothing there. */
  coverEnd: number;
  /** How long it takes to leave. */
  coverFade: number;
  /** The way back to the first frame, when the video loops; `reset`: from when each card's face is as it was there. */
  loop: { start: number; end: number; reset: number[] } | null;
  poses(t: number): Pose[];
  shell(t: number): ShellState;
  /** How far a wallpaper is into its blur: 0 sharp, as under the opening, to 1. */
  backdrop(t: number): number;
  /** Set on a deck whose closing is the drifting wall of cards rather than the grid. */
  wall: {
    /** How long it drifts, the way out of a loop included. */
    seconds: number;
    /** How far it is in, and how long it has been drifting, at `t`. */
    at(t: number): { alpha: number; time: number };
  } | null;
}

const win = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));

function rowCounts(n: number, rows: number): number[] {
  const base = Math.floor(n / rows);
  const counts = new Array<number>(rows).fill(base);
  const order = [...counts.keys()].sort((a, b) => Math.abs(a - (rows - 1) / 2) - Math.abs(b - (rows - 1) / 2));
  for (let i = 0; i < n - base * rows; i++) counts[order[i]]++;
  return counts;
}

/**
 * Final grid: rows of cards centered under the headline, hero card in the most central cell.
 * Cards keep the z-level they already have (so parallel cards never cross while converging);
 * x/y/scale are compensated for perspective so the grid still reads as one flat layout.
 */
function gridPoses(n: number, hero: number, L: Layout, zOf: (j: number) => number): Pose[] {
  // three across on a narrow page; a 4:5 one is wide enough for four
  const cols = L.aspect < 0.7 ? 3 : 4;
  const rows = Math.ceil(n / cols);
  const counts = rowCounts(n, rows);
  const area = { x0: 0.08, x1: 0.92, y0: 0.2, y1: L.aspect < 1 ? 0.78 : 0.75 };
  const maxCols = Math.max(...counts);
  const cellW = ((area.x1 - area.x0) * L.visW) / maxCols;
  const cellH = ((area.y1 - area.y0) * L.visH) / rows;
  const s = Math.min(0.5, 0.94 * Math.min(cellW / L.cardW, cellH / L.cardH));
  const top = L.norm(0, area.y0).y;
  const cy = L.norm(0, (area.y0 + area.y1) / 2).y;

  const cells: { x: number; y: number }[] = [];
  counts.forEach((cnt, r) => {
    for (let c = 0; c < cnt; c++) cells.push({ x: (c - (cnt - 1) / 2) * cellW, y: top - (r + 0.5) * cellH });
  });
  let heroCell = 0;
  let best = Infinity;
  cells.forEach((c, i) => {
    const d = c.x * c.x + (c.y - cy) * (c.y - cy);
    if (d < best - 1e-9) {
      best = d;
      heroCell = i;
    }
  });

  const out: Pose[] = new Array<Pose>(n);
  const free = cells.map((_, i) => i).filter((i) => i !== heroCell);
  let k = 0;
  for (let j = 0; j < n; j++) {
    const cell = j === hero ? cells[heroCell] : cells[free[k++]];
    const z = zOf(j);
    const f = (L.camZ - z) / L.camZ; // perspective compensation for the card's depth
    out[j] = {
      x: cell.x * f,
      y: cell.y * f,
      z,
      rx: 0,
      ry: 0,
      rz: (((j * 7) % 5) - 2) * 0.012, // deterministic, tiny, like the reference's loose grid
      s: s * f,
    };
  }
  return out;
}

export function buildTimeline(spec: TimelineSpec, L: Layout): Timeline {
  const N = spec.cards.length;
  if (N < 1) throw new Error('Deck needs at least one card');
  const opening = !spec.intro.hidden;
  const closing = !spec.outro.hidden;
  /** The shortest rest a card can be given: long enough for its content reveal, and for its dive. */
  const leastOf = (c: number): number => Math.max(MIN_HOLD, spec.cards[c].duration - REVEAL_LEAD + REST_AFTER_REVEAL, spec.cards[c].dive ?? 0);
  /** Rest time after landing: the spec's hold, or `CARD_REST` without one, never less than the content needs. */
  const holdOf = (c: number): number => {
    const { hold, video } = spec.cards[c];
    if (video) return leadOf(c) + 2 * VIDEO_GROW + video + VIDEO_TAIL;
    return Math.max(hold ?? CARD_REST, leastOf(c));
  };
  const leadOf = (c: number): number => Math.max(spec.cards[c].hold ?? 0, VIDEO_LEAD);

  const W = L.cardW;
  const stageY = L.stageY;
  const stageX = L.stageX;
  /** The stage is set to one side, leaving a column for words that no card may rest on. */
  const beside = stageX > 1e-6;
  const wide = L.aspect > 1;
  // a tall video has the stack under the opening's headline, a wide one beside it
  const introY = wide ? 0 : L.norm(0.5, 0.6).y;
  const introScale = wide ? WIDE_INTRO_SCALE : INTRO_SCALE;

  // ---- pose vocabulary ----------------------------------------------------------------------
  // Rule that keeps cards from clipping: cards that overlap in x/y are always parallel and sit at
  // distinct z-levels (>= 0.12 apart, card thickness is ~0.1). A card only turns about its vertical
  // axis while isolated (lifted clear of everything, or a full card-width away from all others).
  const HEAD_X = stageX + W * 1.05; // the "next" card peeks in here
  // cards already seen peek in on the left, or leave the frame when words are there (with room for their depth)
  const PILE_X = beside ? -(L.visW / 2 + W / 2 + 0.6) * 1.2 : -W * 1.05;
  const turnClear = W * NEIGHBOR_SCALE + 0.4; // distance needed to turn without touching a neighbour
  /** Waiting cards park off-frame to the right, where they are far enough from the head slot. */
  const parkX = Math.max(HEAD_X + turnClear, L.visW / 2 + (W / 2) * NEIGHBOR_SCALE + 0.5);

  const center: Pose = { x: stageX, y: stageY, z: 0, rx: 0, ry: 0, rz: 0, s: 1 };
  /** Where card j rests: to the side of the words, or in the middle when it is too narrow for that. */
  const restOf = (j: number): Pose => (spec.cards[j].middle ? { ...center, x: 0 } : center);
  const headRy = (j: number): number => (spec.cards[j].transition === 'flip' ? Math.PI - 0.35 : -0.35);
  const headPose = (j: number): Pose => ({ x: HEAD_X, y: stageY, z: -0.25, rx: 0, ry: headRy(j), rz: -0.05, s: NEIGHBOR_SCALE });
  /** k = 0 is the card that becomes the head next. Backs showing, flat, never turns while parked. */
  const parkPose = (k: number): Pose => ({
    x: parkX + k * W * 0.03,
    y: stageY,
    z: -0.37 - 0.12 * k,
    rx: 0,
    ry: Math.PI,
    rz: -0.05,
    s: NEIGHBOR_SCALE,
  });
  const pilePose = (m: number): Pose => ({
    x: PILE_X - m * W * 0.05,
    y: stageY,
    z: -0.25 - 0.12 * m,
    rx: 0,
    ry: 0,
    rz: 0.045,
    s: NEIGHBOR_SCALE,
  });

  // Intro stack: backs showing, scaled down, the second card peeking out behind the front one and
  // tilted: to its right in a tall video, above it in a wide one.
  const stackX = L.norm(WIDE_STACK_NX, 0.5).x;
  const stackH = L.cardH * introScale;
  const template = spec.intro.template ?? 'stack';
  /** The stack is only in two of them; the others have something of their own where it would be. */
  const stacked = template === 'stack' || template === 'big';
  const slotPose = (m: number): Pose => {
    const z = m === 0 ? 0.5 : m === 1 ? 0.3 : 0.1 - 0.12 * (m - 2);
    const back = { z, rx: 0, ry: Math.PI, s: introScale };
    if (template === 'big') {
      // the cards further back hide behind the front one
      const at = CORNER[wide ? 'wide' : 'tall'][m === 1 ? 1 : 0];
      const spot = L.norm(at.nx, at.ny);
      // smaller and nearer the middle the closer it is to the eye, so that it lands where asked
      const f = (L.camZ - z) / L.camZ;
      return { ...back, s: introScale * f, x: spot.x * f, y: spot.y * f, rz: at.rz + (m > 1 ? (m % 2 ? 0.012 : -0.012) : 0) };
    }
    if (wide) {
      const up = m === 1 ? 0.15 : -0.15 - 0.028 * Math.min(Math.max(0, m - 1), 3);
      return { ...back, x: stackX, y: up * stackH, rz: m === 0 ? 0.02 : m === 1 ? -0.035 : m % 2 ? 0.012 : -0.012 };
    }
    if (m === 0) return { ...back, x: -0.2 * W, y: introY, rz: 0.03 };
    if (m === 1) return { ...back, x: 0.2 * W, y: introY, rz: -0.07 };
    return { ...back, x: (-0.2 - 0.012 * (m - 1)) * W, y: introY, rz: m % 2 ? -0.02 : 0.02 };
  };

  /** The stack of a wide video opened out into a row, the front card first. */
  const spreadPose = (m: number): Pose => {
    const step = N > 1 ? Math.min(0.1406, 0.5625 / (N - 1)) * L.visW : 0;
    return {
      ...slotPose(m),
      x: (m - (N - 1) / 2) * step,
      y: L.norm(0.5, 0.556).y,
      rz: N > 1 ? (0.5 - m / (N - 1)) * 0.11 : 0,
      s: SPREAD_SCALE,
    };
  };

  // the shuffle's length is the opening's, with or without a stack on screen to shuffle
  const beats = opening && N >= 2 ? SHUFFLE_STEPS : 0;
  const steps = stacked ? beats : 0;
  const tracks: Track[] = [];
  // Slot m initially holds card (t0 + m) % N; after `steps` shuffles, card 0 is on top.
  const t0Top = (((N - steps) % N) + N) % N;
  const slotOf = new Array<number>(N);
  for (let m = 0; m < N; m++) slotOf[(t0Top + m) % N] = m;
  // Without the opening, the first card is already in place and the rest wait in the park.
  // With no stack no card is in sight: the first waits under the frame, the rest in the park.
  const under: Pose = { ...restOf(0), y: -L.visH / 2 - L.cardH * 0.62, ry: Math.PI, z: 0.4 };
  const before = (j: number): Pose => (stacked ? slotPose(slotOf[j]) : j === 0 ? under : parkPose(j - 1));
  for (let j = 0; j < N; j++) tracks.push(new Track(opening ? before(j) : j === 0 ? restOf(0) : parkPose(j - 1)));
  /** Where each card is on the first frame: where a loop brings it back to. */
  const initial = tracks.map((tr) => tr.end);

  /** Motions that bring the card in from off screen, instead of from the slot beside the stage. */
  const entryOf = (kind: TransitionKind, j: number): Pose | null => {
    if (kind === 'deal') return { ...center, x: stageX + W * 1.35, y: stageY - L.visH * 0.7 - L.cardH * 0.5, z: 0.7, rz: -1.0, s: 0.8 };
    if (kind === 'rise') return { ...restOf(j), y: stageY - L.visH / 2 - L.cardH, z: 0.4 };
    return null;
  };

  // ---- intro shuffle -------------------------------------------------------------------------
  // The top card is tossed out to the side, drops behind the stack while nothing overlaps it,
  // then slides back in underneath. The rest of the stack steps forward.
  // Sideways in a tall video, upwards in a wide one, a card and a bit clear of the second.
  const tossed: Pose = wide
    ? { ...slotPose(1), y: slotPose(1).y + stackH * 1.2, z: 0.6, rz: -0.07 }
    : { ...slotPose(1), x: slotPose(1).x + introScale * W * 1.2, z: 0.6, rz: -0.12 };
  for (let s = 0; s < steps; s++) {
    const ts = SHUFFLE_START + s * SHUFFLE_STEP;
    for (let j = 0; j < N; j++) {
      const m = slotOf[j];
      if (m === 0) {
        const bottom = slotPose(N - 1);
        tracks[j].move(ts, ts + 0.3, tossed);
        tracks[j].move(ts + 0.3, ts + 0.45, { ...tossed, z: bottom.z - 0.1 });
        tracks[j].move(ts + 0.45, ts + SHUFFLE_STEP, bottom);
        slotOf[j] = N - 1;
      } else {
        tracks[j].move(ts + 0.3, ts + SHUFFLE_STEP, slotPose(m - 1));
        slotOf[j] = m - 1;
      }
    }
  }
  const shuffleEnd = template === 'compare' ? COMPARE_LENGTH : beats > 0 ? SHUFFLE_START + beats * SHUFFLE_STEP : SHUFFLE_START;
  /** When the opening starts to leave. */
  const introEnd = shuffleEnd + (opening ? Math.max(0, spec.intro.hold ?? 0) : 0);

  const spreads = wide && opening && template === 'stack';
  /** From the opening starting to leave to the first card setting off. */
  const exitGap = spreads ? SPREAD_MOVE + SPREAD_REST : INTRO_EXIT_GAP;
  for (let j = 0; spreads && j < N; j++) tracks[j].move(introEnd, introEnd + SPREAD_MOVE, spreadPose(slotOf[j]));

  // ---- card transitions ----------------------------------------------------------------------
  const landing: number[] = [];
  const transStart: number[] = [];
  let tCur = opening ? introEnd + exitGap : 0;
  const arrive: number[] = [];
  for (let c = 0; c < N; c++) {
    const kind = c === 0 ? 'flip' : spec.cards[c].transition;
    const still = c === 0 && !opening; // no arrival: its reveal starts on the first frame
    const dur = still ? REVEAL_LEAD : { flip: D_FLIP, swipe: D_SWIPE, deal: D_DEAL, rise: D_RISE }[kind];
    const t0 = tCur;
    const t1 = t0 + dur;
    arrive.push(dur);
    for (let j = 0; !still && j < N; j++) {
      const entry = j === c && c > 0 ? entryOf(kind, c) : null;
      if (entry) {
        tracks[j].jump(t0, entry);
        tracks[j].move(t0, t1, restOf(j), { ease: easeOutCubic });
      } else if (j === c) {
        // The arriving card: lifted clear of everything. The very first card turns late, after the
        // rest of the deck has slid away from under it.
        const opt: MoveOptions =
          kind === 'flip'
            ? { lift: 1.2, tilt: -0.1, ...(c === 0 ? { ryEase: (p: number) => easeInOutCubic(clamp01((p - 0.35) / 0.65)) } : {}) }
            : { lift: 0.9 };
        tracks[j].move(t0, t1, restOf(j), opt);
      } else if (j === c - 1) {
        tracks[j].move(t0, t1, pilePose(0));
      } else if (j < c - 1) {
        tracks[j].move(t0, t1, pilePose(c - 1 - j));
      } else if (c === 0) {
        // The deck slides away to the park, flat and in order.
        tracks[j].move(t0, t0 + 0.85, parkPose(j - 1));
      }
    }
    // While card c holds, the next card slides in from the park and turns to its resting face.
    if (c + 1 < N && !entryOf(spec.cards[c + 1].transition, c + 1)) {
      const n = c + 1;
      const head = headPose(n);
      tracks[n].move(t1 + 0.05, t1 + 0.5, { ...head, ry: Math.PI }, { ease: easeOutCubic });
      // a card that turns to its face on the way swings far back if it is wide: lift it clear of the ground
      const swing = spec.cards[n].transition === 'swipe' ? Math.max(0, (W * NEIGHBOR_SCALE) / 2 - 1.7) : 0;
      tracks[n].move(t1 + 0.5, t1 + 1.1, head, { lift: swing });
    }
    transStart.push(t0);
    landing.push(t1);
    tCur = t1 + holdOf(c);
  }

  // ---- pull-back to grid ---------------------------------------------------------------------
  const tp = tCur;
  const ending = spec.outro.template ?? 'grid';
  const points = ending === 'recap' ? (spec.outro.points ?? []) : [];
  // a long deck's cards would be too small in a grid: its closing is a wall that drifts instead
  const walled = closing && ending === 'grid' && N >= WALL_FROM;
  const gathers = closing && ending === 'grid' && !walled;
  const grid = gathers ? gridPoses(N, N - 1, L, (j) => (j === N - 1 ? 0.1 : pilePose(N - 2 - j).z)) : [];
  for (let j = 0; gathers && j < N; j++) {
    const g0 = tp + GRID_STAGGER * (N - 1 - j);
    tracks[j].move(g0, g0 + GRID_MOVE, grid[j], { ease: easeInOutCubic });
  }
  // the other looks have the frame to themselves: the pile leaves, and the last card turns or drops away
  for (let j = 0; closing && !gathers && j < N; j++) {
    const from = tracks[j].end;
    const away = -(L.visW / 2 + W / 2 + 0.6) * 1.2;
    if (j < N - 1) tracks[j].move(tp, tp + 0.55, { ...from, x: away - (N - 2 - j) * W * 0.05 }, { ease: easeInOutCubic });
    else {
      const out = { ...from, x: away, ry: from.ry };
      if (ending === 'contact') {
        tracks[j].move(tp, tp + TURN, { ...from, ry: from.ry + Math.PI / 2 }, { ease: easeInCubic });
        tracks[j].jump(tp + TURN, out);
      } else {
        tracks[j].move(tp, tp + 0.55, { ...from, y: from.y - L.visH - L.cardH }, { ease: easeInOutCubic });
        tracks[j].jump(tp + 0.55, out);
      }
    }
  }
  /** When the closing has everything in place. */
  const gridDone =
    tp + (walled ? WALL_LEAD : ending === 'contact' ? 2 * TURN : ending === 'recap' ? POINT_AT + points.length * POINT_STEP + POINT_IN : GRID_STAGGER * (N - 1) + GRID_MOVE);
  const played = closing ? gridDone + spec.outro.hold : tp;

  // ---- back to the start ---------------------------------------------------------------------
  // The last frame leads into the first: same places, same faces, no words but the header.
  const looping = !!spec.loop && (N > 1 || (opening && closing));
  const back = looping ? loopLength(opening, closing, spec.cards[0].transition) : 0;
  const duration = played + back;
  const reset = new Array<number>(N).fill(duration);
  if (looping && opening && gathers) {
    // each card turns to its back where it is, taking the depth it has in the fan, and only then do
    // they all gather: parallel cards at their own depths never cross
    const stagger = N > 1 ? Math.min(GRID_STAGGER, 0.3 / (N - 1)) : 0;
    for (let j = 0; j < N; j++) {
      const from = grid[j];
      const to = initial[j];
      const k = (L.camZ - to.z) / (L.camZ - from.z);
      const turn = played + 0.05 + stagger * (N - 1 - j);
      tracks[j].move(turn, turn + 0.45, { x: from.x * k, y: from.y * k, z: to.z, rx: 0, ry: Math.PI, rz: to.rz, s: from.s * k });
      tracks[j].move(played + 0.82, duration, to);
      reset[j] = played + 0.82;
    }
  } else if (looping && !opening && !closing) {
    // cards only: the first comes round again as the next one would, and the rest leave
    const outX = -(L.visW / 2 + W / 2 + 0.6) * 1.2;
    const landed = landing[N - 1];
    const kind = spec.cards[0].transition;
    const entry = entryOf(kind, 0);
    const out = (m: number): Pose => ({ ...pilePose(m), x: outX - m * W * 0.05 });
    tracks[0].move(landed, landed + 0.3, out(N - 2));
    tracks[0].jump(landed + 0.3, parkPose(0));
    reset[0] = landed + 0.3;
    if (entry) {
      tracks[0].jump(played, entry);
      tracks[0].move(played, duration, restOf(0), { ease: easeOutCubic });
    } else {
      const head = headPose(0);
      const swing = kind === 'swipe' ? Math.max(0, (W * NEIGHBOR_SCALE) / 2 - 1.7) : 0;
      tracks[0].move(landed + 0.3, landed + 0.75, { ...head, ry: Math.PI }, { ease: easeOutCubic });
      tracks[0].move(landed + 0.75, landed + 1.2, head, { lift: swing });
      tracks[0].move(played, duration, restOf(0), kind === 'flip' ? { lift: 1.2, tilt: -0.1 } : { lift: 0.9 });
    }
    for (let j = 1; j < N; j++) {
      tracks[j].move(played, duration - 0.01, out(N - 1 - j));
      tracks[j].jump(duration - 0.01, initial[j]);
      reset[j] = duration;
    }
  } else if (looping) {
    // with one end hidden: all leave downwards as they are, and come up as they began
    const drop = (L.visH + L.cardH) * 1.3;
    for (let j = 0; j < N; j++) {
      const from = tracks[j].end;
      tracks[j].move(played + 0.02, played + 0.66, { ...from, y: from.y - drop });
      tracks[j].jump(played + 0.68, { ...initial[j], y: initial[j].y - drop });
      tracks[j].move(played + 0.7, duration, initial[j]);
      reset[j] = played + 0.68;
    }
  }

  // ---- shell (header / captions / intro + outro text) ---------------------------------------
  const captionAlpha = (c: number, t: number): number => {
    const tNext = c < N - 1 ? transStart[c + 1] : tp;
    const fadeIn = easeOutCubic(win(t, landing[c], landing[c] + 0.35));
    // with no closing, the last caption stays until the video ends, unless a loop leads on from it
    const fadeOut = c === N - 1 && !closing && !looping ? 1 : 1 - win(t, tNext - 0.3, tNext);
    return Math.min(fadeIn, fadeOut);
  };

  const coverAt = (t: number): number => {
    if (!opening || stacked) return 0;
    const out = 1 - easeInOutCubic(win(t, introEnd - 0.1, introEnd - 0.1 + COVER_OUT));
    // a loop ends on the picture it began with
    return looping && t > played ? Math.max(out, easeInOutCubic(win(t, played + 0.4, duration))) : out;
  };

  const tintAt = (t: number): { intro: number; outro: number } => {
    let intro = opening ? 1 - easeInOutCubic(win(t, introEnd - 0.1, introEnd - 0.1 + TINT_FADE)) : 0;
    let outro = closing ? easeInOutCubic(win(t, tp, tp + TINT_FADE)) : 0;
    // a loop ends in the colors it began with
    if (looping && t > played) {
      if (opening) intro = Math.max(intro, easeInOutCubic(win(t, played + 0.4, duration)));
      outro *= 1 - easeInOutCubic(win(t, played, played + TINT_FADE));
    }
    return { intro, outro };
  };

  const shell = (t: number): ShellState => {
    const introOut = opening ? 1 - win(t, introEnd - 0.5, introEnd - 0.1) : 0;
    // the closing words leave first on the way back
    const leaving = looping ? 1 - win(t, played, played + 0.3) : 1;
    // a before and after has its words from the first frame, so a loop brings them back for it
    const whole = template === 'compare';
    const back = whole && looping && t > played ? easeInOutCubic(win(t, played + 0.4, duration)) : 0;
    /** When a part of the opening's words comes in; four cards are up before them. */
    const comes = (a: number, b: number): number => (whole ? 1 : win(t, a, b));
    const late = template === 'mosaic' ? 1.2 : 0;
    const outroIn = (a: number, b: number): number => (closing ? win(t, a, b) * leaving : 0);
    const captions: ShellState['captions'] = [];
    for (let c = 0; c < N; c++) {
      const a = captionAlpha(c, t);
      if (a > 0.001) captions.push({ ...spec.cards[c].caption, alpha: a });
    }
    // the card that leaves crosses the column beside the stage
    let crossing = 0;
    for (let c = 1; beside && c < N; c++) crossing = Math.max(crossing, Math.min(win(t, transStart[c], transStart[c] + 0.15), 1 - win(t, landing[c], landing[c] + 0.3)));
    if (beside && looping && !opening && !closing) crossing = Math.max(crossing, Math.min(win(t, played, played + 0.15), 1 - win(t, duration - 0.15, duration)));
    // a wide video's opening has its words on the left, so its header starts there
    const first = wide && opening ? 1 : opening ? 0 : beside ? 1 : 0;
    let side = first + ((beside ? 1 : 0) - first) * (opening ? easeInOutCubic(win(t, introEnd, landing[0])) : 1);
    if (closing) side *= 1 - easeInOutCubic(win(t, tp, tp + 0.6));
    // the header goes back to where the first frame has it
    if (looping && t > played) side += (first - side) * easeInOutCubic(win(t, played, duration));
    return {
      header: spec.header,
      headerAlpha: 1 - crossing,
      cover: coverAt(t),
      coverAt: looping && t > played ? 0 : t,
      tint: tintAt(t),
      intro: {
        template,
        kicker: spec.intro.kicker,
        headline: spec.intro.headline,
        kickerAlpha: Math.max(back, Math.min(comes(0.25 + late, 0.65 + late), introOut)),
        headlineAlpha: Math.max(back, Math.min(comes(0.5 + late, 0.9 + late), introOut)),
      },
      captions,
      // with nothing beside the card, the header stays on top
      side,
      outro: {
        template: ending,
        headline: spec.outro.headline,
        headlineAlpha: ending === 'contact' ? outroIn(tp + TURN + 0.2, tp + TURN + 0.6) : ending === 'recap' ? outroIn(tp + 0.3, tp + 0.7) : outroIn(tp + 0.5, tp + 1.0),
        lead: spec.outro.lead,
        url: spec.outro.url,
        ctaAlpha: ending === 'contact' ? outroIn(tp + TURN + 0.4, tp + TURN + 0.85) : ending === 'recap' ? outroIn(gridDone - POINT_IN, gridDone) : outroIn(tp + 1.0, tp + 1.5),
        name: spec.outro.name ?? '',
        qr: spec.outro.qr !== false,
        points,
        turned: ending === 'contact' ? outroIn(tp + TURN, tp + 2 * TURN) : 0,
        arrived: points.map((_, i) => outroIn(tp + POINT_AT + i * POINT_STEP, tp + POINT_AT + i * POINT_STEP + POINT_IN)),
      },
    };
  };

  const backdrop = (t: number): number => {
    if (!opening) return 1;
    const k = easeInOutCubic(win(t, transStart[0], transStart[0] + BLUR_IN));
    // a loop ends on the sharp picture it began with
    return looping && t > played ? k * (1 - easeInOutCubic(win(t, played, duration))) : k;
  };

  const revealAt = landing.map((l) => l - REVEAL_LEAD);
  const holdEnd = landing.map((_, c) => (c < N - 1 ? transStart[c + 1] : tp));
  // the opening with its headline in, each card just before it leaves, the finished grid. For the
  // opening, a moment between two shuffle steps, so that no card is caught in the air.
  const still = introEnd - 0.55;
  const rest = {
    opening: !opening ? null : steps === 0 || still >= shuffleEnd ? Math.max(0.55, still) : shuffleEnd - SHUFFLE_STEP,
    cards: holdEnd.map((end) => end - 0.35),
    closing: closing ? played - 0.05 : null,
  };
  const videos = spec.cards.map((card, c): VideoSlot | null => {
    if (!card.video) return null;
    const grow = landing[c] + leadOf(c);
    const start = grow + VIDEO_GROW;
    return { grow, start, end: start + card.video, back: start + card.video + VIDEO_GROW };
  });
  const fixed = (start: number, end: number, auto: number, least: number, lead: number): Part => ({ start, end, auto, least, lead });
  const openingAuto = shuffleEnd + exitGap;
  const gather = gridDone - tp;
  const parts: Timeline['parts'] = {
    opening: opening ? fixed(0, transStart[0], openingAuto, openingAuto, openingAuto) : null,
    cards: transStart.map((start, c) => {
      const { video } = spec.cards[c];
      const auto = arrive[c] + (video ? holdOf(c) : Math.max(CARD_REST, leastOf(c)));
      return fixed(start, holdEnd[c], auto, video ? auto : arrive[c] + leastOf(c), arrive[c]);
    }),
    closing: closing ? fixed(tp, played, gather + CLOSING_HOLD, Math.max(gather, CLOSING_WORDS), gather) : null,
  };
  const loop = looping ? { start: played, end: duration, reset } : null;
  const wall: Timeline['wall'] = walled
    ? {
        seconds: played - tp + (looping ? WALL_OUT : 0),
        at: (t) => ({
          alpha: easeInOutCubic(win(t, tp, tp + WALL_IN)) * (looping && t > played ? 1 - easeInOutCubic(win(t, played, played + WALL_OUT)) : 1),
          time: Math.max(0, t - tp),
        }),
      }
    : null;
  const coverEnd = opening && !stacked ? introEnd - 0.1 + COVER_OUT : 0;
  return { duration, revealAt, landing, holdEnd, rest, videos, parts, captionAlpha, coverEnd, coverFade: COVER_OUT, loop, wall, poses: (t) => tracks.map((tr) => tr.at(t)), shell, backdrop };
}
