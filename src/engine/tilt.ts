/**
 * The card under the pointer leans away from it, on screen only: a soft spring for where the pointer
 * is on the card and for how far it has taken hold.
 */
export interface TiltState {
  /** The card the pointer has, or had. */
  card: number;
  /** Where on the card, 0 to 1. */
  x: number;
  y: number;
  /** 0: as the video has it; 1: wholly in the pointer's hand. */
  lift: number;
}

/** How far the card leans at its edge, in radians. */
const LEAN = (14 * Math.PI) / 180;

export class Tilt {
  private state: TiltState | null = null;
  private speed = { x: 0, y: 0, lift: 0 };
  private goal: { x: number; y: number } | null = null;

  /** The pointer is on card `card` at (x, y); null: it has left. */
  point(at: { card: number; x: number; y: number } | null): void {
    if (at && at.card !== this.state?.card) {
      this.state = { card: at.card, x: at.x, y: at.y, lift: 0 };
      this.speed = { x: 0, y: 0, lift: 0 };
    }
    this.goal = at ? { x: at.x, y: at.y } : null;
  }

  /** Moves the springs on by `dt` seconds; true while there is anything to draw anew. */
  step(dt: number): boolean {
    const s = this.state;
    if (!s) return false;
    const over = this.goal !== null;
    const goal = { x: this.goal?.x ?? 0.5, y: this.goal?.y ?? 0.5, lift: over ? 1 : 0 };
    const stiff = over ? 170 : 90;
    const damp = over ? 24 : 17;
    const h = Math.min(0.05, dt) / 4;
    for (let i = 0; i < 4; i++) {
      for (const key of ['x', 'y', 'lift'] as const) {
        this.speed[key] += (stiff * (goal[key] - s[key]) - damp * this.speed[key]) * h;
        s[key] += this.speed[key] * h;
      }
    }
    if (!over && s.lift < 0.002 && Math.abs(this.speed.lift) < 0.01) this.state = null;
    return true;
  }

  /** How card i stands now: what the pointer has added to it. */
  of(i: number): (TiltState & { rx: number; ry: number; scale: number }) | null {
    const s = this.state;
    if (!s || s.card !== i) return null;
    const lift = Math.min(1, Math.max(0, s.lift));
    // the side under the pointer goes away from the viewer
    return { ...s, lift, rx: (s.y - 0.5) * 2 * LEAN * 0.85 * lift, ry: (s.x - 0.5) * 2 * LEAN * lift, scale: 1 + 0.04 * lift };
  }
}
