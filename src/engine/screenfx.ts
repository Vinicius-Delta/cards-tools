import * as THREE from 'three';
import type { LiveState, ScreenFx, ScreenSprites } from '../cards/types';

/**
 * Lays a card's screen effect over its front with the deck's own shader: the face is drawn once
 * without it, and each frame only a few numbers change. Off (`hide`), the front is as it was.
 */
export interface FaceFx {
  show(clock: number, live: LiveState): void;
  hide(): void;
  dispose(): void;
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

/** The size of the layer of small pictures: about what a card takes of a large screen. */
const LAYER = { w: 900, h: 1260 };

const SPRITE_VERTEX = `
attribute vec3 aWhere;
attribute vec3 aLook;
uniform vec2 uGrid;
varying vec2 vAt;
varying float vAlpha;
void main() {
  vAt = (aLook.xy + position.xy + 0.5) / uGrid;
  vAlpha = aLook.z;
  // the layer's first row is the card's top
  gl_Position = vec4((aWhere.xy + position.xy * aWhere.z) / vec2(600.0, 840.0) - 1.0, 0.0, 1.0);
}`;

const SPRITE_FRAGMENT = `
uniform sampler2D uAtlas;
varying vec2 vAt;
varying float vAlpha;
void main() {
  vec4 c = texture2D(uAtlas, vAt);
  gl_FragColor = vec4(c.rgb, c.a * vAlpha);
}`;

/** One card's sprites, drawn by the graphics card into a picture of their own. */
function spriteLayer(fx: ScreenFx, sprites: ScreenSprites) {
  const target = new THREE.WebGLRenderTarget(LAYER.w, LAYER.h, { depthBuffer: false });
  const frame = sprites.make();
  const out = new Float32Array(sprites.count * 6);
  const where = new THREE.InstancedBufferAttribute(new Float32Array(sprites.count * 3), 3);
  const look = new THREE.InstancedBufferAttribute(new Float32Array(sprites.count * 3), 3);
  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute('position', quad.getAttribute('position'));
  geometry.setAttribute('aWhere', where);
  geometry.setAttribute('aLook', look);
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    uniforms: { uAtlas: { value: textureOf(`${fx.id} sprites`, sprites.atlas) }, uGrid: { value: new THREE.Vector2(sprites.columns, sprites.rows) } },
    vertexShader: SPRITE_VERTEX,
    fragmentShader: SPRITE_FRAGMENT,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const points = new THREE.Mesh(geometry, material);
  points.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(points);
  const camera = new THREE.Camera();
  const clear = new THREE.Color();
  let pending = false;
  return {
    texture: target.texture,
    step(clock: number, live: LiveState): void {
      const n = frame(clock, live, out);
      for (let i = 0; i < n; i++) {
        where.array.set(out.subarray(i * 6, i * 6 + 3), i * 3);
        look.array.set(out.subarray(i * 6 + 3, i * 6 + 6), i * 3);
      }
      where.needsUpdate = look.needsUpdate = true;
      geometry.instanceCount = n;
      pending = true;
    },
    draw(renderer: THREE.WebGLRenderer): void {
      if (!pending) return;
      pending = false;
      const before = renderer.getRenderTarget();
      const alpha = renderer.getClearAlpha();
      const { autoClear } = renderer;
      renderer.getClearColor(clear);
      renderer.setRenderTarget(target);
      renderer.setClearColor(0x000000, 1);
      renderer.autoClear = true;
      renderer.render(scene, camera);
      renderer.setRenderTarget(before);
      renderer.setClearColor(clear, alpha);
      renderer.autoClear = autoClear;
    },
    dispose(): void {
      target.dispose();
      geometry.dispose();
      quad.dispose();
      material.dispose();
    },
  };
}

export function attachFx(mesh: THREE.Mesh, fx: ScreenFx): FaceFx {
  const uniforms: Record<string, { value: unknown }> = { uFx: { value: 0 } };
  for (const [name, make] of Object.entries(fx.textures)) uniforms[name] = { value: textureOf(`${fx.id} ${name}`, make) };
  for (const [name, value] of Object.entries(fx.uniforms(0, { drift: 0, x: 0.5, y: 0.5, lift: 0 }))) uniforms[name] = { value };
  const layer = fx.sprites ? spriteLayer(fx, fx.sprites) : null;
  if (layer) {
    uniforms[fx.sprites!.uniform] = { value: layer.texture };
    // drawn just before the card that reads it
    mesh.onBeforeRender = (renderer) => layer.draw(renderer);
  }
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
      layer?.step(clock, live);
      uniforms.uFx.value = 1;
    },
    hide() {
      uniforms.uFx.value = 0;
    },
    dispose() {
      layer?.dispose();
    },
  };
}
