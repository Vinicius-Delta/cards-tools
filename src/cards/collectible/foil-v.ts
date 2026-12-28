/**
 * The spell card's second foil, the "V" style: a holo over the whole finished card, words included.
 * A few thin diagonal lines glide across it in opposite directions, level rainbow bands under them
 * give their color, sparkle grain shows on them, a glare follows the light, and specks flash here and
 * there (foil-sparkles.ts). Little of it reaches the panels that carry the words.
 *
 * On screen the motion never comes round again, and the light follows the pointer over the card
 * (engine/tilt.ts). A video or a picture of the card takes a 5 s loop with no seam.
 *
 * Ten blends over the whole card are too slow for canvas 2D on every frame, so a shader does them.
 * For a video or a picture it takes the card as drawn and hands it back with the holo on (`foilV`).
 * On the editor's screen the deck's own shader does the same work (`FOIL_V_SCREEN`), and the card is
 * not drawn or sent to the graphics card again while the holo moves. Our own code.
 */
import { rng } from '../kit';
import type { LiveState, ScreenFx } from '../types';
import { screenSparkles, sparklesOfLoop } from './foil-sparkles';

const W = 1200;
const H = 1680;
/** The loop; it moves all through it, and a picture of the card shows it `still`. */
export const FOIL_V = { seconds: 5, from: -1, to: 6, still: 1.9 };
/** How fast the motion on screen runs, how strong the lines and the glare are. */
const TEMPO = 0.5;
const FOIL = 0.95;
const GLARE = 0.4;
const ANGLE = (42 * Math.PI) / 180;
const SPAN = W * Math.sin(ANGLE) + H * Math.cos(ANGLE);

const smooth = (v: number): number => {
  const x = Math.min(1, Math.max(0, v));
  return x * x * (3 - 2 * x);
};
const frac = (v: number): number => v - Math.floor(v);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const hash = (n: number, seed: number): number => {
  let h = Math.imul(n ^ seed, 0x27d4eb2d);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return (h ^ (h >>> 13)) >>> 0;
};
/** A smooth random value in 0..1 that drifts with x and does not come round again. */
function noise(x: number, seed: number): number {
  const i = Math.floor(x);
  return mix(hash(i, seed) / 4294967296, hash(i + 1, seed) / 4294967296, smooth(x - i));
}

/** A line as the shader takes it: where across the card, half its width and how bright. */
type Line = [at: number, half: number, bright: number];
interface Moment {
  x: number;
  y: number;
  /** The brightness of it all. */
  k: number;
  /** How far the light has pushed the lines, in card crossings. */
  push: number;
  hue: number;
  broad: Line[];
  thin: Line[];
}

const pushOf = (x: number, y: number): number => ((x - 0.5) * 1.5 + (y - 0.5) * 0.9) * 0.22;
const lineAt = (u: number, half: number, bright: number): Line => [-160 + u * (SPAN + 320), half, bright];

/** The moment on screen: nothing in it repeats. The pointer takes the light over as it takes hold. */
function onScreen(clock: number, live: LiveState): Moment {
  const T = (clock + live.drift) * TEMPO;
  const x = mix(0.08 + 0.84 * noise(T * 0.3, 11), live.x, live.lift);
  const y = mix(0.1 + 0.8 * noise(T * 0.23, 29), live.y, live.lift);
  const push = pushOf(x, y);
  // three broad lines one way and a thin one the other, each at a pace that keeps changing
  const set = (count: number, s: number): Line[] =>
    Array.from({ length: count }, (_, i) => {
      const seed = 101 + s * 17 + i * 5;
      const u = (i + 0.6 * (hash(i, seed) / 4294967296)) / count + s * 0.37 + 0.095 * T + 0.25 * (noise(T * 0.23, seed) - 0.5);
      const travelled = s === 0 ? u + push : -(u + push * 1.35);
      // past the end of the card, out of sight, it comes back as a different line
      const own = hash(Math.floor(travelled), seed);
      const shown = frac(travelled);
      const breath = 0.15 + 1.3 * noise(T * 0.45, own);
      return lineAt(shown, (s === 0 ? 105 : 55) * (0.75 + 0.55 * (own / 4294967296)), smooth(Math.min(shown, 1 - shown) / 0.14) * Math.min(1, breath));
    });
  return { x, y, k: mix(0.7 + 0.3 * noise(T * 0.35, 47), 1, live.lift), push, hue: noise(T * 0.05, 7) * 2, broad: set(3, 0), thin: set(1, 1) };
}

/** The lines of the loop: each is born, glides a way and fades out once every 5 s, at its own moment. */
const LOOPED: [offset: number, start: number, travel: number, wide: number][] = [
  [0, 0.24, 0.27, 1.1],
  [0.36, 0.58, 0.22, 0.8],
  [0.68, 0.81, 0.3, 1.25],
  [0.52, 0.42, -0.26, 1],
];

/** The moment of the loop, for video and pictures: the same again every 5 s, with no seam. */
function looped(clock: number): Moment {
  const turn = frac(clock / FOIL_V.seconds);
  const wave = (times: number, shift: number): number => Math.sin(2 * Math.PI * times * turn + shift);
  const x = 0.5 + 0.3 * wave(1, 0) + 0.1 * wave(2, 1.3);
  const y = 0.5 + 0.28 * wave(1, 2.1) + 0.1 * wave(3, 0);
  const push = pushOf(x, y);
  const lines = LOOPED.map(([offset, start, travel, wide], i) => {
    const life = frac(turn + offset);
    const u = start + travel * (life - 0.5) + (i === 3 ? -push * 0.35 : push);
    const bright = smooth(Math.min(life, 1 - life) / 0.25) * (0.8 + 0.2 * wave(2 + (i % 2), i * 1.9));
    return lineAt(u, (i === 3 ? 55 : 105) * wide, bright);
  });
  return { x, y, k: 0.85 + 0.15 * wave(1, 0.7), push, hue: 1 + 0.15 * wave(1, 0), broad: lines.slice(0, 3), thin: lines.slice(3) };
}

/** Fine sparkle grain: mostly nothing, a few bright specks. */
function grain(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const r = rng(41);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 70000; i++) {
    const v = Math.floor(60 + r() * r() * 195);
    g.fillStyle = `rgb(${v},${v},${v})`;
    const s = r() < 0.04 ? 4 : 2;
    g.fillRect(r() * W, r() * H, s, s);
  }
  return canvas;
}

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** The holo itself, the same for the screen and for the file: `screenFx(color, p)`. */
const HOLO = `uniform sampler2D uGrain;
uniform sampler2D uSparkle;
uniform vec2 uLight;
uniform float uK;
uniform float uPush;
uniform float uHue;
uniform vec3 uBroad[3];
uniform vec3 uThin[1];

const vec2 CARD = vec2(1200.0, 1680.0);
const float ANGLE = 42.0 * 3.14159265 / 180.0;
const float FOIL = ${FOIL.toFixed(3)};
const float GLARE = ${GLARE.toFixed(3)};

vec3 hues(float u) {
  const vec3 H[7] = vec3[7](
    vec3(232, 119, 196), vec3(224, 179, 134), vec3(207, 224, 126), vec3(98, 224, 168),
    vec3(102, 200, 240), vec3(160, 140, 240), vec3(232, 119, 196));
  float x = fract(u) * 6.0;
  int i = int(min(floor(x), 5.0));
  return mix(H[i], H[i + 1], x - float(i)) / 255.0;
}

/* one thin line: \`line\` is where it is across the card, half its width and how bright */
float line(float t, vec3 line) {
  float s = (t - line.x) / (2.0 * line.y) + 0.5;
  if (s <= 0.0 || s >= 1.0) return 0.0;
  float e = 0.5 - abs(s - 0.5);
  return line.z * (e < 0.34 ? e / 0.34 * 0.3 : 0.3 + (e - 0.34) / 0.16 * 0.7);
}

/* how much of a point is inside a panel that carries words, its corners rounded by r */
float panel(vec2 p, vec4 box, float r) {
  vec2 q = abs(p - box.xy - box.zw * 0.5) - box.zw * 0.5 + r;
  return clamp(0.5 - (length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r), 0.0, 1.0);
}

vec3 softLight(vec3 b, vec3 s) {
  vec3 d = mix(sqrt(b), ((16.0 * b - 12.0) * b + 4.0) * b, step(b, vec3(0.25)));
  return mix(b + (2.0 * s - 1.0) * (d - b), b - (1.0 - 2.0 * s) * b * (1.0 - b), step(s, vec3(0.5)));
}
float dodge1(float b, float s) { return b <= 0.0 ? 0.0 : s >= 1.0 ? 1.0 : min(1.0, b / (1.0 - s)); }
vec3 dodge(vec3 b, vec3 s) { return vec3(dodge1(b.r, s.r), dodge1(b.g, s.g), dodge1(b.b, s.b)); }
vec3 screen(vec3 b, vec3 s) { return b + s - b * s; }
vec3 overlay(vec3 b, vec3 s) { return mix(screen(s, 2.0 * b - 1.0), 2.0 * s * b, step(b, vec3(0.5))); }

vec3 screenFx(vec3 base, vec2 p) {
  float px = uLight.x, py = uLight.y;
  float tilt = (px - 0.5) * 1.5 + (py - 0.5) * 0.9;
  float away = length(p - uLight * CARD);
  float near = mix(1.0, 90.0 / 255.0, clamp((away - 100.0) / 1500.0, 0.0, 1.0));
  /* name bar, type bar and rules box get little of the light */
  float words = max(max(panel(p, vec4(78, 78, 1044, 108), 30.0), panel(p, vec4(78, 944, 1044, 96), 30.0)), panel(p, vec4(100, 1056, 1000, 486), 6.0));
  float reach = 1.0 - 0.7 * words;
  float t = dot(p, vec2(sin(ANGLE), cos(ANGLE)));
  vec3 c = base;

  #define PUT(mode, amount) c = mix(c, mode(c, src), min(1.0, (amount) * uK * level) * reach)
  float level = FOIL;
  vec3 src = hues(t / 1180.0 - tilt);
  PUT(softLight, 0.34);

  float broad = 0.0, thin = 0.0;
  for (int i = 0; i < 3; i++) broad += line(t, uBroad[i]);
  thin = line(t, uThin[0]);
  broad = min(1.0, broad);
  float shift = uPush * 1.6 + uHue;
  src = broad * hues(p.y / 760.0 - shift) * near;
  PUT(dodge, 0.85);
  PUT(screen, 0.24);
  src = min(1.0, thin) * hues(p.y / 760.0 - (-uPush * 1.2 + 0.4 - uHue)) * near;
  PUT(dodge, 0.6);
  PUT(softLight, 0.5);
  src = broad * texture(uGrain, (p + uLight * 6.0) / (CARD + 6.0)).r * hues(p.y / 760.0 - shift);
  PUT(dodge, 0.9);
  PUT(screen, 0.55);

  level = GLARE;
  float d = clamp(away / 1500.0, 0.0, 1.0);
  src = d < 0.42
    ? mix(vec3(236, 240, 255), vec3(128), d / 0.42) / 255.0
    : mix(vec3(128), vec3(46, 46, 52), (d - 0.42) / 0.58) / 255.0;
  PUT(overlay, 0.6);
  float m = clamp(away / 1100.0, 0.0, 1.0);
  src = mix(vec3(255), vec3(210, 220, 255), m) / 255.0;
  PUT(screen, mix(0.5, 0.12, m) * 0.45);

  c = min(c + texture(uSparkle, p / CARD).rgb, 1.0);
  /* nothing gets brighter than a soft white, or than the card already was */
  c = min(c, max(base, vec3(234.0 / 255.0)));
  #undef PUT
  return c;
}
`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uCard;
uniform vec2 uSize;
out vec4 color;
${HOLO}
void main() {
  vec2 uv = vec2(gl_FragCoord.x / uSize.x, 1.0 - gl_FragCoord.y / uSize.y);
  vec4 card = texture(uCard, uv);
  color = vec4(screenFx(card.rgb, uv * vec2(1200.0, 1680.0)) * card.a, card.a);
}`;

interface Painter {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  at: (name: string) => WebGLUniformLocation | null;
}

let painter: Painter | null = null;

function build(): Painter | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('V foil shader:', gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);
  // the card in the first texture, the grain (uploaded once) in the second
  const texture = (unit: number, wrap: number): void => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  };
  texture(1, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, grainOnce());
  // the sparkles, drawn anew for each frame, in the third
  texture(2, gl.CLAMP_TO_EDGE);
  texture(0, gl.CLAMP_TO_EDGE);
  gl.uniform1i(gl.getUniformLocation(program, 'uSparkle'), 2);
  gl.uniform1i(gl.getUniformLocation(program, 'uCard'), 0);
  gl.uniform1i(gl.getUniformLocation(program, 'uGrain'), 1);
  const places = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string): WebGLUniformLocation | null => {
    if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
    return places.get(name)!;
  };
  return { canvas, gl, at };
}

const uniformsOf = (m: Moment): Record<string, number | number[]> => ({
  uLight: [m.x, m.y],
  uK: m.k,
  uPush: m.push,
  uHue: m.hue,
  uBroad: m.broad.flat(),
  uThin: m.thin.flat(),
});

let speckle: HTMLCanvasElement | null = null;
const grainOnce = (): HTMLCanvasElement => (speckle ??= grain());

// ---- the holo coming onto a card that has just turned over -----------------------------------------
/** When it sweeps across, in the card's content time, and how soft the edge behind the front is. */
const SWEEP_FROM = 0.63;
const SWEEP_TO = 1.43;
const SWEEP_SOFT = 220;
/** How bright the light on the front is at the most. */
const SWEEP_LIGHT = 0.7;
const sweptAt = (t: number): number => Math.min(1, Math.max(0, (t - SWEEP_FROM) / (SWEEP_TO - SWEEP_FROM)));
/** How far the holo has got along its slant, in face pixels: far beyond the card once it is all in. */
function frontAt(t: number): number {
  const p = sweptAt(t);
  if (p >= 1) return 1e5;
  const eased = p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
  return eased * (SPAN + 560) - 140;
}

let swept: HTMLCanvasElement | null = null;

/**
 * The holo on the face at content time `t`: none before the sweep, then from the top left up to a
 * bright front, then everywhere. On the editor's `screen` only the front's light is drawn here, and
 * the deck's shader lays the holo up to it (`FOIL_V_SCREEN`).
 */
export function foilSweep(g: CanvasRenderingContext2D, t: number, clock: number, screen: boolean, radius: number): void {
  const p = sweptAt(t);
  if (p <= 0) return;
  if (p >= 1) {
    if (!screen) foilV(g, clock);
    return;
  }
  const { width, height } = g.canvas;
  const k = width / W;
  const front = frontAt(t);
  const across = (c: CanvasRenderingContext2D, from: number, to: number): CanvasGradient =>
    c.createLinearGradient(Math.sin(ANGLE) * from * k, Math.cos(ANGLE) * from * k, Math.sin(ANGLE) * to * k, Math.cos(ANGLE) * to * k);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (!screen) {
    swept ??= document.createElement('canvas');
    swept.width = width;
    swept.height = height;
    const f = swept.getContext('2d')!;
    f.drawImage(g.canvas, 0, 0);
    foilV(f, clock);
    f.globalCompositeOperation = 'destination-in';
    const mask = across(f, front - SWEEP_SOFT, front);
    mask.addColorStop(0, '#000');
    mask.addColorStop(1, 'rgba(0,0,0,0)');
    f.fillStyle = mask;
    f.fillRect(0, 0, width, height);
    g.drawImage(swept, 0, 0);
  }
  const light = across(g, front - 340, front + 40);
  ['rgba(255,90,200,0)', 'rgba(255,90,200,0.55)', 'rgba(255,225,110,0.75)', 'rgba(255,255,255,0.8)', 'rgba(100,230,255,0.7)', 'rgba(150,110,255,0)'].forEach((color, i, all) => light.addColorStop(i / (all.length - 1), color));
  g.beginPath();
  g.roundRect(0, 0, width, height, radius * k);
  g.globalCompositeOperation = 'screen';
  g.globalAlpha = Math.min(SWEEP_LIGHT, 1.4 * SWEEP_LIGHT * Math.sin(Math.PI * p));
  g.fillStyle = light;
  g.fill();
  g.restore();
}

/** The holo as the editor's screen shows it: it never repeats, and the pointer takes its light. */
export const FOIL_V_SCREEN: ScreenFx = {
  id: 'foil-v',
  // the same holo, up to the front it has swept to
  glsl: `${HOLO.replace('vec3 screenFx(', 'vec3 holo(')}
uniform float uFront;
vec3 screenFx(vec3 base, vec2 p) {
  float reached = clamp((uFront - dot(p, vec2(sin(ANGLE), cos(ANGLE)))) / ${SWEEP_SOFT.toFixed(1)}, 0.0, 1.0);
  return mix(base, holo(base, p), reached);
}`,
  textures: { uGrain: grainOnce },
  // the screen's clock for the effect is the card's content time
  uniforms: (clock, live) => ({ ...uniformsOf(onScreen(clock, live)), uFront: frontAt(clock) }),
  sprites: screenSparkles((clock, live) => {
    const now = clock + live.drift;
    return { moment: onScreen(clock, live), now, turned: now * TEMPO };
  }),
};

/** How strong the streaks of that picture are. */
const MARK = 0.55;

/**
 * The holo as a very small picture of the card can show it: at that size its fine lines do not read,
 * so one broad streak of its colors, two faint ones and a few stars are laid on top.
 */
export function foilMark(g: CanvasRenderingContext2D): void {
  const dx = Math.sin(ANGLE);
  const dy = Math.cos(ANGLE);
  // across the middle of the art
  const middle = 600 * dx + 640 * dy;
  g.save();
  g.globalCompositeOperation = 'screen';
  for (const [shift, half, strength] of [
    [0, 210, 1],
    [540, 90, 0.7],
    [-500, 70, 0.6],
  ]) {
    const t = middle + shift;
    const across = g.createLinearGradient(dx * (t - half), dy * (t - half), dx * (t + half), dy * (t + half));
    across.addColorStop(0, 'rgba(255,70,180,0)');
    across.addColorStop(0.24, 'rgba(255,70,180,0.8)');
    across.addColorStop(0.4, 'rgba(255,215,90,0.9)');
    across.addColorStop(0.5, 'rgba(255,255,255,0.95)');
    across.addColorStop(0.6, 'rgba(90,225,255,0.9)');
    across.addColorStop(0.76, 'rgba(160,110,255,0.8)');
    across.addColorStop(1, 'rgba(160,110,255,0)');
    g.globalAlpha = strength * MARK;
    g.fillStyle = across;
    g.fillRect(0, 0, W, H);
  }
  g.globalAlpha = 0.8;
  g.fillStyle = '#fff';
  for (const [x, y, r] of [
    [250, 390, 90],
    [950, 330, 62],
    [990, 800, 80],
    [210, 850, 56],
  ]) {
    g.beginPath();
    g.moveTo(x, y - r);
    for (const [px, py] of [
      [x + r, y],
      [x, y + r],
      [x - r, y],
      [x, y - r],
    ])
      g.quadraticCurveTo(x, y, px, py);
    g.fill();
  }
  g.restore();
}

/** Lays the holo over all that `g`'s canvas holds, at moment `clock` of the loop: for a video or a picture. */
export function foilV(g: CanvasRenderingContext2D, clock: number): void {
  if (!painter || painter.gl.isContextLost()) painter = build();
  if (!painter) return;
  const { canvas, gl, at } = painter;
  const { width, height } = g.canvas;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const u = uniformsOf(looped(clock));
  gl.viewport(0, 0, width, height);
  gl.activeTexture(gl.TEXTURE2);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sparklesOfLoop(clock, FOIL_V.seconds, looped));
  gl.activeTexture(gl.TEXTURE0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g.canvas);
  gl.uniform2f(at('uSize'), width, height);
  gl.uniform2fv(at('uLight'), u.uLight as number[]);
  gl.uniform1f(at('uK'), u.uK as number);
  gl.uniform1f(at('uPush'), u.uPush as number);
  gl.uniform1f(at('uHue'), u.uHue as number);
  gl.uniform3fv(at('uBroad[0]'), u.uBroad as number[]);
  gl.uniform3fv(at('uThin[0]'), u.uThin as number[]);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'copy';
  g.drawImage(canvas, 0, 0);
  g.restore();
}
