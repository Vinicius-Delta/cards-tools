/**
 * Regression check: samples the timeline of the demo deck and reports every moment where two
 * cards (modelled as thin oriented boxes) interpenetrate, or a card crosses the shadow-catcher
 * plane. Run: npm run check:clip
 */
import type { Format } from '../src/engine/types';
import * as THREE from 'three';
import { computeLayout, groundZ, type Layout } from '../src/engine/layout';
import { buildTimeline } from '../src/engine/timeline';
import { resolveTimelineSpec } from '../src/cards';
import { DEMO_DECK } from '../src/demo/demo-deck';
import type { Pose } from '../src/engine/pose';
import { TRANSITIONS, type TimelineSpec, type TransitionKind } from '../src/engine/types';

const HALF_T = 0.0485; // half thickness incl. face planes (see card.ts)
const TOL = 0.004; // ignore touching / depth-buffer-level contact
const FPS = 60;
/** Optional safety margin (world units) added to every half extent: CLEAR=0.03 npm run check:clip */
const CLEAR = Number(process.env.CLEAR ?? 0);

interface Obb {
  c: THREE.Vector3;
  axes: THREE.Vector3[];
  h: [number, number, number];
}

function obb(p: Pose, size: Pick<Layout, 'cardW' | 'cardH'>): Obb {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(p.x, p.y, p.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx, p.ry, p.rz, 'XYZ')),
    new THREE.Vector3(1, 1, 1),
  );
  const e = m.elements;
  return {
    c: new THREE.Vector3(p.x, p.y, p.z),
    axes: [
      new THREE.Vector3(e[0], e[1], e[2]),
      new THREE.Vector3(e[4], e[5], e[6]),
      new THREE.Vector3(e[8], e[9], e[10]),
    ],
    h: [(size.cardW / 2) * p.s + CLEAR, (size.cardH / 2) * p.s + CLEAR, HALF_T * p.s + CLEAR],
  };
}

/** Minimum penetration depth over all 15 SAT axes; <= 0 means separated. */
function penetration(a: Obb, b: Obb): number {
  const d = b.c.clone().sub(a.c);
  const axes: THREE.Vector3[] = [...a.axes, ...b.axes];
  for (const x of a.axes) for (const y of b.axes) axes.push(new THREE.Vector3().crossVectors(x, y));
  let min = Infinity;
  for (const ax of axes) {
    if (ax.lengthSq() < 1e-9) continue;
    const n = ax.clone().normalize();
    const ra = a.axes.reduce((s, v, i) => s + a.h[i] * Math.abs(v.dot(n)), 0);
    const rb = b.axes.reduce((s, v, i) => s + b.h[i] * Math.abs(v.dot(n)), 0);
    const overlap = ra + rb - Math.abs(d.dot(n));
    if (overlap <= 0) return 0;
    min = Math.min(min, overlap);
  }
  return min;
}

/** Lowest z of a card's corners (for the shadow-catcher plane). */
function minZ(p: Pose, size: Layout): number {
  const o = obb(p, size);
  return o.c.z - o.axes.reduce((s, v, i) => s + o.h[i] * Math.abs(v.z), 0);
}

interface Hit { key: string; t0: number; t1: number; max: number; tMax: number }

/** Samples one timeline for one aspect; returns the intersection intervals found. */
function scan(spec: TimelineSpec, aspect: number, fps: number, format?: Format): Hit[] {
  const layout = computeLayout(aspect, format);
  const tl = buildTimeline(spec, layout);
  const GROUND_Z = groundZ(spec.cards.length);
  const open = new Map<string, Hit>();
  const hits: Hit[] = [];
  const n = Math.round(tl.duration * fps);
  const touch = (key: string, t: number, depth: number) => {
    const h = open.get(key);
    if (h) {
      h.t1 = t;
      if (depth > h.max) { h.max = depth; h.tMax = t; }
    } else {
      const nh = { key, t0: t, t1: t, max: depth, tMax: t };
      open.set(key, nh);
      hits.push(nh);
    }
  };
  for (let i = 0; i <= n; i++) {
    const t = i / fps;
    const poses = tl.poses(t);
    const boxes = poses.map((p) => obb(p, layout));
    const active = new Set<string>();
    for (let a = 0; a < boxes.length; a++) {
      if (minZ(poses[a], layout) < GROUND_Z) {
        active.add(`card ${a} x ground`);
        touch(`card ${a} x ground`, t, GROUND_Z - minZ(poses[a], layout));
      }
      for (let b = a + 1; b < boxes.length; b++) {
        const pen = penetration(boxes[a], boxes[b]);
        if (pen > TOL * Math.max(poses[a].s, poses[b].s)) {
          active.add(`card ${a} x card ${b}`);
          touch(`card ${a} x card ${b}`, t, pen);
        }
      }
    }
    for (const k of [...open.keys()]) if (!active.has(k)) open.delete(k);
  }
  return hits.sort((x, y) => x.t0 - y.t0);
}

const show = (hits: Hit[]): void => {
  for (const h of hits)
    console.log(`  ${h.key.padEnd(18)} ${h.t0.toFixed(2)}s - ${h.t1.toFixed(2)}s  max ${h.max.toFixed(3)} @${h.tMax.toFixed(2)}s`);
};

let problems = 0;
if (process.env.MATRIX) {
  // Decks the editor can produce: any size, any mix of transitions, short and long card animations.
  const sizes = (process.env.SIZES ?? '1,2,3,4,5,6,8,10,12,16').split(',').map(Number);
  const patterns: [string, (i: number) => TransitionKind][] = [
    ['mixed', (i) => TRANSITIONS[i % TRANSITIONS.length]],
    ...TRANSITIONS.map((m): [string, () => TransitionKind] => [`all ${m}`, () => m]),
  ];
  for (const n of sizes) {
    for (const [pname, pick] of patterns) {
    for (const [ends, noIntro, noOutro, loop] of [
      ['full', false, false, false],
      ['no opening', true, false, false],
      ['no closing', false, true, false],
      ['loop', false, false, true],
      ['loop no open', true, false, true],
      ['loop no close', false, true, true],
      ['loop cards', true, true, true],
    ] as const) {
      const spec: TimelineSpec = {
        loop,
        header: { brand: 'b', suffix: 's', footer: 'f' },
        intro: { kicker: 'k', headline: 'h', hidden: noIntro },
        outro: { headline: 'h', lead: 'l', url: 'u', hold: 2, hidden: noOutro },
        cards: Array.from({ length: n }, (_, i) => ({
          transition: pick(i),
          duration: [1, 2.7, 4.5][i % 3],
          hold: i % 4 === 3 ? 3 : undefined,
          caption: { kicker: '', line: '' },
        })),
      };
      for (const [aname, aspect] of [['9:16', 9 / 16], ['16:9', 16 / 9], ['4:5', 4 / 5]] as const) {
        try {
          const hits = scan(spec, aspect, 20, aname);
          problems += hits.length;
          console.log(`n=${String(n).padStart(2)} ${pname.padEnd(11)} ${ends.padEnd(13)} ${aname}: ${hits.length ? hits.length + ' interval(s)' : 'ok'}`);
          show(hits.slice(0, 6));
        } catch (err) {
          problems++;
          console.log(`n=${String(n).padStart(2)} ${pname.padEnd(11)} ${ends.padEnd(10)} ${aname}: THROWS ${String(err)}`);
        }
      }
    }
    }
  }
} else {
  for (const [name, aspect] of [['9:16', 9 / 16], ['16:9', 16 / 9], ['4:5', 4 / 5]] as const) {
    for (const motion of TRANSITIONS) {
      const deck = { ...DEMO_DECK, cards: DEMO_DECK.cards.map((c) => ({ ...c, transition: motion })) };
      const hits = scan(resolveTimelineSpec(deck), aspect, FPS, name);
      console.log(`${name} ${motion}: ${hits.length} intersection interval(s)`);
      show(hits);
      problems += hits.length;
    }
  }
}
process.exitCode = problems ? 1 : 0;
