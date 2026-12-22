import * as THREE from 'three';

/**
 * A paper sticker lying on a card face that peels away from one corner.
 *
 * The sheet is a subdivided plane. In the vertex shader every point is placed by its distance `s`
 * behind a moving fold line: the first stretch wraps around a cylinder of radius R (the curl),
 * the rest continues straight along the tangent at the end of the curl, so the freed part stands
 * up and back over the sheet. The back of the paper is shaded differently (gl_FrontFacing).
 * Once the fold has crossed the sheet it lifts off and fades.
 */
export interface Sticker {
  mesh: THREE.Mesh;
  /** 0 = flat on the card, 1 = gone. A pure function of p. */
  setPeel(p: number): void;
}

const vert = /* glsl */ `
uniform float uFold;
uniform float uRadius;
uniform float uMaxAngle;
uniform vec2 uDir;
uniform vec2 uCorner;
uniform float uLift;
varying vec2 vUv;
varying vec3 vN;

void main() {
  vUv = uv;
  vec2 p = position.xy;
  float u = dot(p - uCorner, uDir);
  vec2 perp = (p - uCorner) - uDir * u;
  float s = uFold - u;
  vec3 pos = vec3(p, 0.0);
  vec3 n = vec3(0.0, 0.0, 1.0);
  if (s > 0.0) {
    float th = min(s / uRadius, uMaxAngle);
    float extra = max(0.0, s - uMaxAngle * uRadius);
    // position along the peel direction (relative to the corner) and height above the card
    float nu = uFold - uRadius * sin(th) - extra * cos(uMaxAngle);
    float z = uRadius * (1.0 - cos(th)) + extra * sin(uMaxAngle);
    pos = vec3(uCorner + uDir * nu + perp, z);
    n = vec3(uDir * sin(th), cos(th));
  }
  // lift-off at the end: rises toward the camera and drifts along the peel direction
  pos.z += uLift * 1.1;
  pos.xy += uDir * uLift * 0.9;
  vN = normalMatrix * n;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

const frag = /* glsl */ `
uniform sampler2D map;
uniform float uAlpha;
varying vec2 vUv;
varying vec3 vN;

void main() {
  vec4 c = texture2D(map, vUv);
  if (c.a < 0.01) discard;
  vec3 n = normalize(vN);
  vec3 col = c.rgb;
  if (!gl_FrontFacing) {
    n = -n;
    col = mix(vec3(0.94, 0.925, 0.9), c.rgb, 0.12);
  }
  float l = clamp(dot(n, normalize(vec3(-0.25, 0.45, 0.85))), 0.0, 1.0);
  col *= clamp(1.0 + 0.3 * (l - 0.86), 0.78, 1.05); // 1.0 when lying flat facing the camera
  gl_FragColor = vec4(col, c.a * uAlpha);
}
`;

export interface StickerOptions {
  /** Size in world units. */
  width: number;
  height: number;
  /** Sticker art (straight alpha, outside the rounded shape transparent); read as raw display values. */
  texture: THREE.Texture;
  /** Curl radius in world units. */
  radius?: number;
}

const smooth = (x: number): number => x * x * (3 - 2 * x);

export function createSticker(opts: StickerOptions): Sticker {
  const { width: w, height: h } = opts;
  const radius = opts.radius ?? 0.2;
  const geo = new THREE.PlaneGeometry(w, h, 64, 64);

  // Peel from the bottom-right corner toward the top-left.
  const dir = new THREE.Vector2(-w, h * 0.85).normalize();
  const corner = new THREE.Vector2(w / 2, -h / 2);
  const length = new THREE.Vector2(-w, h).dot(dir); // distance from the corner to the far corner

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: opts.texture },
      uFold: { value: 0 },
      uRadius: { value: radius },
      uMaxAngle: { value: 2.35 },
      uDir: { value: dir },
      uCorner: { value: corner },
      uLift: { value: 0 },
      uAlpha: { value: 1 },
    },
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.visible = true;

  const FOLD_END = 0.74; // portion of the timeline spent curling; the rest is lift-off
  return {
    mesh,
    setPeel(p: number): void {
      const u = mat.uniforms;
      if (p >= 1) {
        mesh.visible = false;
        return;
      }
      mesh.visible = true;
      const curl = Math.min(1, p / FOLD_END);
      // slow start (the corner has to catch), then steady
      // the fold travels past the far corner so the whole sheet ends up curled off the card
      u.uFold.value = (smooth(curl) * 0.85 + curl * 0.15) * (length + 0.45);
      const lift = Math.max(0, (p - FOLD_END) / (1 - FOLD_END));
      u.uLift.value = lift * lift;
      u.uAlpha.value = 1 - smooth(lift);
    },
  };
}
