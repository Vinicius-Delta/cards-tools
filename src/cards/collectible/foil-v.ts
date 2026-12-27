/**
 * The spell card's second foil, the "V" style: a holo over the whole finished card, words included.
 * Two sets of thin laminated lines slide against each other, odd and even lines taking turns, level
 * rainbow bands under them give their color, sparkle grain shows on the lit lines, and a glare
 * follows the light. In a 5 s loop the light draws a figure eight and then rests.
 *
 * Ten blends over the whole card are too slow for canvas 2D on every frame, so a fragment shader
 * does them: it takes the card as it stands and hands it back with the holo on. Our own code.
 */
import { rng } from '../kit';

const W = 1200;
const H = 1680;
/** How strong the holo is while the light rests. */
const REST = 0.22;
/** The loop; a picture of the card shows it `still`, with the light in the middle. */
export const FOIL_V = { seconds: 5, from: 0.2, to: 3.6, still: 1.9 };

/** Where the light is at a moment of the loop, on the card from 0 to 1, and how strong. */
function pointer(clock: number): { px: number; py: number; k: number } {
  const p = Math.min(1, Math.max(0, ((clock % FOIL_V.seconds) - FOIL_V.from) / (FOIL_V.to - FOIL_V.from)));
  const e = 0.5 * p + 0.5 * (0.5 - 0.5 * Math.cos(Math.PI * p));
  return {
    px: 0.5 + 0.44 * Math.sin(2 * Math.PI * e),
    py: 0.5 + 0.36 * Math.sin(4 * Math.PI * e),
    k: REST + (1 - REST) * Math.sqrt(Math.max(0, Math.sin(Math.PI * p))),
  };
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

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uCard;
uniform sampler2D uGrain;
uniform vec2 uSize;
uniform vec2 uLight;
uniform float uK;
out vec4 color;

const vec2 CARD = vec2(1200.0, 1680.0);
const float PI = 3.14159265;
const float ANGLE = 42.0 * PI / 180.0;

vec3 hues(float u) {
  const vec3 H[7] = vec3[7](
    vec3(232, 119, 196), vec3(224, 179, 134), vec3(207, 224, 126), vec3(98, 224, 168),
    vec3(102, 200, 240), vec3(160, 140, 240), vec3(232, 119, 196));
  float x = fract(u) * 6.0;
  int i = int(min(floor(x), 5.0));
  return mix(H[i], H[i + 1], x - float(i)) / 255.0;
}

/* one set of thin lines, \`period\` apart; neighbours take turns lighting up */
float lines(vec2 p, float period, float halfWidth, float shift, float phase) {
  float t = dot(p, vec2(sin(ANGLE), cos(ANGLE)));
  float first = floor(t / period - shift) - 1.0;
  float sum = 0.0;
  for (int n = 0; n < 4; n++) {
    float i = first + float(n);
    float s = (t - (i + shift) * period) / (2.0 * halfWidth) + 0.5;
    if (s <= 0.0 || s >= 1.0) continue;
    float e = 0.5 - abs(s - 0.5);
    float profile = e < 0.34 ? e / 0.34 * 0.3 : 0.3 + (e - 0.34) / 0.16 * 0.7;
    float turn = max(0.0, cos(2.0 * PI * (phase + i / 2.0)));
    sum += profile * (0.07 + 0.93 * turn * turn);
  }
  return min(1.0, sum);
}

vec3 softLight(vec3 b, vec3 s) {
  vec3 d = mix(sqrt(b), ((16.0 * b - 12.0) * b + 4.0) * b, step(b, vec3(0.25)));
  return mix(b + (2.0 * s - 1.0) * (d - b), b - (1.0 - 2.0 * s) * b * (1.0 - b), step(s, vec3(0.5)));
}
float dodge1(float b, float s) { return b <= 0.0 ? 0.0 : s >= 1.0 ? 1.0 : min(1.0, b / (1.0 - s)); }
vec3 dodge(vec3 b, vec3 s) { return vec3(dodge1(b.r, s.r), dodge1(b.g, s.g), dodge1(b.b, s.b)); }
vec3 screen(vec3 b, vec3 s) { return b + s - b * s; }
vec3 overlay(vec3 b, vec3 s) { return mix(screen(s, 2.0 * b - 1.0), 2.0 * s * b, step(b, vec3(0.5))); }

/* lights bend above 196 and stop near 238; what the card already had as white stays */
float holdWhite(float c, float was) {
  float v = c * 255.0;
  if (v <= 196.0) return c;
  return max(196.0 + 42.0 * tanh((v - 196.0) / 42.0), min(was * 255.0, v)) / 255.0;
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / uSize.x, 1.0 - gl_FragCoord.y / uSize.y);
  vec4 card = texture(uCard, uv);
  vec2 p = uv * CARD;
  float px = uLight.x, py = uLight.y, k = uK;
  float tilt = (px - 0.5) * 1.5 + (py - 0.5) * 0.9;
  float away = length(p - uLight * CARD);
  float near = mix(1.0, 90.0 / 255.0, clamp((away - 100.0) / 1500.0, 0.0, 1.0));
  vec3 c = card.rgb;

  vec3 wash = hues(dot(p, vec2(sin(ANGLE), cos(ANGLE))) / 1180.0 - tilt);
  c = mix(c, softLight(c, wash), 0.34 * k);

  float wide = lines(p, 210.0, 105.0, tilt * 1.7, tilt * 0.95);
  vec3 set = wide * hues(p.y / 760.0 - py * 1.3) * near;
  c = mix(c, dodge(c, set), 0.85 * k);
  c = mix(c, screen(c, set), 0.24 * k);
  set = lines(p, 150.0, 55.0, -tilt * 2.4, -tilt * 1.3 + 0.25) * hues(p.y / 760.0 - (-py * 0.9 + 0.4)) * near;
  c = mix(c, dodge(c, set), 0.6 * k);
  c = mix(c, softLight(c, set), 0.5 * k);

  vec2 slip = vec2(mod(px * 23.0, 8.0), mod(py * 29.0, 8.0));
  vec3 sparkle = wide * texture(uGrain, (p + slip) / CARD).r * hues(p.y / 760.0 - py * 1.3);
  c = mix(c, dodge(c, sparkle), 0.9 * k);
  c = mix(c, screen(c, sparkle), 0.55 * k);

  float d = clamp(away / 1500.0, 0.0, 1.0);
  vec3 glare = d < 0.42
    ? mix(vec3(236, 240, 255), vec3(128), d / 0.42) / 255.0
    : mix(vec3(128), vec3(46, 46, 52), (d - 0.42) / 0.58) / 255.0;
  c = mix(c, overlay(c, glare), 0.6 * k);
  float m = clamp(away / 1100.0, 0.0, 1.0);
  vec3 milk = mix(vec3(255), vec3(210, 220, 255), m) / 255.0;
  c = mix(c, screen(c, milk), mix(0.5, 0.12, m) * 0.45 * k);

  c = vec3(holdWhite(c.r, card.r), holdWhite(c.g, card.g), holdWhite(c.b, card.b));
  color = vec4(c * card.a, card.a);
}`;

interface Painter {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  light: WebGLUniformLocation;
  k: WebGLUniformLocation;
  size: WebGLUniformLocation;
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
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, grain());
  texture(0, gl.CLAMP_TO_EDGE);
  gl.uniform1i(gl.getUniformLocation(program, 'uCard'), 0);
  gl.uniform1i(gl.getUniformLocation(program, 'uGrain'), 1);
  return {
    canvas,
    gl,
    light: gl.getUniformLocation(program, 'uLight')!,
    k: gl.getUniformLocation(program, 'uK')!,
    size: gl.getUniformLocation(program, 'uSize')!,
  };
}

/** Lays the holo over all that `g`'s canvas holds, as it is at moment `clock` of the loop. */
export function foilV(g: CanvasRenderingContext2D, clock: number): void {
  if (!painter || painter.gl.isContextLost()) painter = build();
  if (!painter) return;
  const { canvas, gl } = painter;
  const { width, height } = g.canvas;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const { px, py, k } = pointer(clock);
  gl.viewport(0, 0, width, height);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, g.canvas);
  gl.uniform2f(painter.size, width, height);
  gl.uniform2f(painter.light, px, py);
  gl.uniform1f(painter.k, k);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'copy';
  g.drawImage(canvas, 0, 0);
  g.restore();
}
