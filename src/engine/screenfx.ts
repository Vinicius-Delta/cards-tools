import * as THREE from 'three';
import type { LiveState, ScreenFx } from '../cards/types';

/**
 * Lays a card's screen effect over its front with the deck's own shader: the face is drawn once
 * without it, and each frame only a few numbers change. Off (`hide`), the front is as it was.
 */
export interface FaceFx {
  show(clock: number, live: LiveState): void;
  hide(): void;
}

const textures = new Map<string, THREE.Texture>();

function textureOf(name: string, make: () => HTMLCanvasElement): THREE.Texture {
  let t = textures.get(name);
  if (!t) {
    t = new THREE.CanvasTexture(make());
    t.flipY = false;
    t.colorSpace = THREE.NoColorSpace;
    textures.set(name, t);
  }
  return t;
}

export function attachFx(mesh: THREE.Mesh, fx: ScreenFx): FaceFx {
  const uniforms: Record<string, { value: unknown }> = { uFx: { value: 0 } };
  for (const [name, make] of Object.entries(fx.textures)) uniforms[name] = { value: textureOf(`${fx.id} ${name}`, make) };
  for (const [name, value] of Object.entries(fx.uniforms(0, { drift: 0, x: 0.5, y: 0.5, lift: 0 }))) uniforms[name] = { value };
  const material = mesh.material as THREE.MeshBasicMaterial;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    // the effect works on colors as the eye has them, and the shader on linear light
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uFx;
${fx.glsl}
vec3 fxEncode(vec3 c) { return mix(1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, 12.92 * c, step(c, vec3(0.0031308))); }
vec3 fxDecode(vec3 c) { return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045))); }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
if (uFx > 0.5) diffuseColor.rgb = fxDecode(screenFx(fxEncode(diffuseColor.rgb), vec2(vMapUv.x, 1.0 - vMapUv.y) * vec2(1200.0, 1680.0)));`,
      );
  };
  material.customProgramCacheKey = () => fx.id;
  return {
    show(clock, live) {
      for (const [name, value] of Object.entries(fx.uniforms(clock, live))) uniforms[name].value = value;
      uniforms.uFx.value = 1;
    },
    hide() {
      uniforms.uFx.value = 0;
    },
  };
}
