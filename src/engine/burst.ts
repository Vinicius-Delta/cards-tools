/**
 * A card that goes up a rarity as it arrives: it shrinks, a white glow lights up behind it, shards
 * fly and it lands a size too big. The glow and the shards are in the scene, around the card, so a
 * video has them as the screen does.
 */
import * as THREE from 'three';
import { rng } from '../cards/kit';

/** When in the card's time it bursts, and how long the pieces take to be gone. */
export const HIT = 0.18;
const FLY = 0.9;

/** The card's size at local time `t`: it gives way, then lands too big and settles. */
export const popAt = (t: number): number =>
  t <= 0 ? 1 : t < HIT ? 1 - 0.14 * Math.sin((Math.PI / 2) * (t / HIT)) : 1 + 0.16 * Math.exp(-(t - HIT) * 6) * Math.cos((t - HIT) * 13);

const SHARDS = (() => {
  const r = rng(63);
  return Array.from({ length: 46 }, () => ({ a: r() * 6.28, v: 0.5 + r() * 1.1, s: 0.01 + r() * r() * 0.07, spin: (r() - 0.5) * 9 }));
})();

export interface Burst {
  /** At the card's place, its size being the card's without the pop. */
  group: THREE.Group;
  /** Sets the picture for local time `t`. */
  set(t: number): void;
  dispose(): void;
}

/**
 * White laid as CSS "overlay" lays it: over a dark page it brightens what is there in proportion to
 * it, over a light one it takes the page toward white.
 */
const glowMaterial = (light: boolean): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    uniforms: { uAlpha: { value: 0 } },
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader:
      'uniform float uAlpha; varying vec2 vAt; void main() { float d = length(vAt); float a = d < 0.5 ? 1.0 - 0.4 * d : 1.6 * (1.0 - d); gl_FragColor = vec4(vec3(clamp(a, 0.0, 1.0) * uAlpha), 1.0); }',
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: light ? THREE.OneMinusDstColorFactor : THREE.DstColorFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });

/** `width`: the card's, in world units; `x`, `y`: the middle of its solid part from the card's. */
export function createBurst(color: string, width: number, x: number, y: number, light: boolean): Burst {
  const group = new THREE.Group();

  const glow = new THREE.Mesh(new THREE.PlaneGeometry(width * 2.7, width * 2.7), glowMaterial(light));
  glow.position.set(x, y, -0.06);
  group.add(glow);

  const points = new Float32Array(SHARDS.length * 9);
  const colors = new Float32Array(SHARDS.length * 9);
  const tint = new THREE.Color(color);
  const white = new THREE.Color(0xffffff);
  SHARDS.forEach((p, i) => {
    const c = p.v > 1 ? white : tint;
    for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], i * 9 + k * 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  const shards = new THREE.Mesh(geometry, material);
  shards.position.set(x, y, 0.1);
  shards.renderOrder = 10;
  shards.frustumCulled = false;
  group.add(shards);

  return {
    group,
    set(t) {
      const v = t - HIT;
      const flash = t <= 0 ? 0 : v < 0 ? 1 + v / HIT : Math.max(0, 1 - v / 0.55);
      glow.visible = flash > 0;
      (glow.material as THREE.ShaderMaterial).uniforms.uAlpha.value = flash;
      shards.visible = v > 0 && v < FLY;
      if (!shards.visible) return;
      material.opacity = 1 - v / FLY;
      SHARDS.forEach((p, i) => {
        const d = width * (0.25 + p.v * (1 - Math.exp(-v * 3.2)));
        const cx = Math.cos(p.a) * d;
        const cy = -(Math.sin(p.a) * d * 1.2 + v * v * width * 0.4);
        const turn = p.a + v * p.spin;
        const s = p.s * width;
        [[0, -1], [0.5, 0.6], [-0.4, 0.3]].forEach(([px, py], k) => {
          const at = i * 9 + k * 3;
          points[at] = cx + (px * Math.cos(turn) - py * Math.sin(turn)) * s;
          points[at + 1] = cy - (px * Math.sin(turn) + py * Math.cos(turn)) * s;
          points[at + 2] = 0;
        });
      });
      geometry.attributes.position.needsUpdate = true;
    },
    dispose() {
      glow.geometry.dispose();
      (glow.material as THREE.Material).dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
