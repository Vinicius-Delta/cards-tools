import * as THREE from 'three';
import { createHoloMaterial } from './holo';
import { createSticker, type Sticker } from './sticker';

export interface CardOptions {
  width: number;
  height: number;
  radius: number;
  /** Core thickness (world units), excluding bevel. */
  depth: number;
  /** Texture for the front face (sRGB). */
  front: THREE.Texture;
  /** Transparent overlay drawn over the holographic back (NoColorSpace). */
  backOverlay: THREE.Texture;
  /** Optional peeling sticker laid on the front face. `rect` is in face pixels (top-left origin). */
  sticker?: { texture: THREE.Texture; rect: { x: number; y: number; w: number; h: number }; faceW: number; faceH: number };
}

export interface Card {
  group: THREE.Group;
  holo: THREE.ShaderMaterial;
  sticker: Sticker | null;
}

function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const x = -w / 2;
  const y = -h / 2;
  const s = new THREE.Shape();
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

function faceGeometry(w: number, h: number, r: number): THREE.BufferGeometry {
  const geo = new THREE.ShapeGeometry(roundedRect(w, h, r), 24);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * A thick rounded card: dark extruded core (gives the edge-on thickness) with a
 * textured front face and a holographic back face sitting just outside it.
 */
export function createCard(opts: CardOptions): Card {
  const { width: w, height: h, radius: r, depth: d } = opts;
  const bevel = 0.012;
  const group = new THREE.Group();

  const coreGeo = new THREE.ExtrudeGeometry(roundedRect(w - bevel * 2, h - bevel * 2, r), {
    depth: d,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 24,
  });
  coreGeo.translate(0, 0, -d / 2);
  const core = new THREE.Mesh(
    coreGeo,
    new THREE.MeshStandardMaterial({ color: 0x1b1c24, roughness: 0.55, metalness: 0.1 }),
  );
  core.castShadow = true;
  group.add(core);

  const zFace = d / 2 + bevel + 0.0015;

  const front = new THREE.Mesh(
    faceGeometry(w, h, r),
    new THREE.MeshBasicMaterial({ map: opts.front }),
  );
  front.position.z = zFace;
  group.add(front);

  const holo = createHoloMaterial(opts.backOverlay);
  const backGeo = faceGeometry(w, h, r);
  backGeo.rotateY(Math.PI); // UVs were computed pre-rotation so the overlay reads correctly from behind
  const back = new THREE.Mesh(backGeo, holo);
  back.position.z = -zFace;
  group.add(back);

  let sticker: Sticker | null = null;
  if (opts.sticker) {
    const { rect, faceW, faceH, texture } = opts.sticker;
    const k = w / faceW; // world units per face pixel
    sticker = createSticker({ width: rect.w * k, height: rect.h * k, texture, radius: 0.18 });
    sticker.mesh.position.set((rect.x + rect.w / 2 - faceW / 2) * k, (faceH / 2 - (rect.y + rect.h / 2)) * k, zFace + 0.004);
    group.add(sticker.mesh);
  }

  return { group, holo, sticker };
}
