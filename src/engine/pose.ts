import { easeInOutCubic } from './ease';

export interface Pose {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  s: number;
}

export interface MoveOptions {
  ease?: (x: number) => number;
  /** Separate easing for y-rotation only (e.g. delay a turn until the card has moved away). */
  ryEase?: (x: number) => number;
  /** Extra z (toward camera) at mid-move: lift * sin(pi * p). */
  lift?: number;
  /** Extra x-rotation at mid-move: tilt * sin(pi * p). */
  tilt?: number;
}

interface Seg {
  t0: number;
  t1: number;
  from: Pose;
  to: Pose;
  opt: MoveOptions;
}

/**
 * A card's motion as an ordered list of eased moves. Between moves the card holds the
 * last pose. `at(t)` is a pure function of t.
 */
export class Track {
  private readonly segs: Seg[] = [];
  private cur: Pose;
  private readonly start: Pose;

  constructor(start: Pose) {
    this.start = start;
    this.cur = start;
  }

  get end(): Pose {
    return this.cur;
  }

  move(t0: number, t1: number, to: Pose, opt: MoveOptions = {}): this {
    const last = this.segs[this.segs.length - 1];
    if (last && t0 < last.t1 - 1e-9) throw new Error(`Overlapping moves: ${t0} < ${last.t1}`);
    this.segs.push({ t0, t1, from: this.cur, to, opt });
    this.cur = to;
    return this;
  }

  /** Puts the card somewhere else at time t, without travelling there (it is off screen). */
  jump(t: number, to: Pose): this {
    return this.move(t, t, to);
  }

  at(t: number): Pose {
    let prev = this.start;
    for (const seg of this.segs) {
      if (t < seg.t0) return prev;
      if (t <= seg.t1) {
        const p = seg.t1 > seg.t0 ? (t - seg.t0) / (seg.t1 - seg.t0) : 1;
        const e = (seg.opt.ease ?? easeInOutCubic)(p);
        const eRy = (seg.opt.ryEase ?? seg.opt.ease ?? easeInOutCubic)(p);
        const arc = Math.sin(Math.PI * p);
        const a = seg.from;
        const b = seg.to;
        return {
          x: a.x + (b.x - a.x) * e,
          y: a.y + (b.y - a.y) * e,
          z: a.z + (b.z - a.z) * e + (seg.opt.lift ?? 0) * arc,
          rx: a.rx + (b.rx - a.rx) * e + (seg.opt.tilt ?? 0) * arc,
          ry: a.ry + (b.ry - a.ry) * eRy,
          rz: a.rz + (b.rz - a.rz) * e,
          s: a.s + (b.s - a.s) * e,
        };
      }
      prev = seg.to;
    }
    return prev;
  }
}
