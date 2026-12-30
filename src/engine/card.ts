import * as THREE from 'three';
import { createSticker, type Sticker } from './sticker';

export interface CardOptions {
  width: number;
  height: number;
  radius: number;
  /** Core thickness (world units), excluding bevel. */
  depth: number;
  /** Texture for the front face (sRGB). */
  front: THREE.Texture;
  /** Texture for the back face (sRGB). */
  back: THREE.Texture;
  /**
   * The solid part of a card whose front is see-through around it: its middle, from the card's, and
   * its size, in world units. The core and the back cover this part alone.
   */
  body?: { x: number; y: number; w: number; h: number; radius: number };
  /** Optional peeling sticker laid on the front face. `rect` is in face pixels (top-left origin). */
  sticker?: { texture: THREE.Texture; rect: { x: number; y: number; w: number; h: number }; faceW: number; faceH: number };
}

export interface Card {
  group: THREE.Group;
  /** The front face, to tell where on the card a pointer is. */
  face: THREE.Mesh;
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
 * The shapes of a card of one size, built once: a deck is rebuilt on every edit, and extruding sixty
 * cores again is what an edit waited for. Disposing a scene frees their GPU copy only; they are sent
 * again by whoever draws them next.
 */
const shapes = new Map<string, THREE.BufferGeometry>();
function shaped(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let geo = shapes.get(key);
  if (!geo) {
    if (shapes.size >= 60) shapes.clear();
    shapes.set(key, (geo = make()));
  }
  return geo;
}

/**
 * A thick rounded card: dark extruded core (gives the edge-on thickness) with a
 * textured front and back faces sitting just outside it.
 */
export function createCard(opts: CardOptions): Card {
  const { width: w, height: h, radius: r, depth: d } = opts;
  const bevel = 0.012;
  const group = new THREE.Group();
  const body = opts.body ?? { x: 0, y: 0, w, h, radius: r };

  const coreGeo = shaped(`core ${body.x} ${body.y} ${body.w} ${body.h} ${body.radius} ${d}`, () => {
    const geo = new THREE.ExtrudeGeometry(roundedRect(body.w - bevel * 2, body.h - bevel * 2, body.radius), {
      depth: d,
      bevelEnabled: true,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 3,
      curveSegments: 24,
    });
    return geo.translate(body.x, body.y, -d / 2);
  });
  const core = new THREE.Mesh(
    coreGeo,
    new THREE.MeshStandardMaterial({ color: 0x1b1c24, roughness: 0.55, metalness: 0.1 }),
  );
  core.castShadow = true;
  group.add(core);

  const zFace = d / 2 + bevel + 0.0015;

  const front = new THREE.Mesh(
    shaped(`front ${w} ${h} ${r}`, () => faceGeometry(w, h, r)),
    // (what is see-through must not hide what is behind it)
    new THREE.MeshBasicMaterial({ map: opts.front, ...(opts.body ? { transparent: true, depthWrite: false } : {}) }),
  );
  front.position.z = zFace;
  group.add(front);

  const backGeo = shaped(`back ${body.x} ${body.y} ${body.w} ${body.h} ${body.radius}`, () => {
    // UVs were computed pre-rotation so the overlay reads correctly from behind
    return faceGeometry(body.w, body.h, body.radius).rotateY(Math.PI).translate(body.x, body.y, 0);
  });
  const back = new THREE.Mesh(backGeo, new THREE.MeshBasicMaterial({ map: opts.back }));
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

  return { group, face: front, sticker };
}
