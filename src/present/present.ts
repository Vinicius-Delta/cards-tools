/**
 * The deck presented: the web page's player (player/player.ts) on the whole screen, with cards that
 * lean with the pointer, pictures that open up close, all the cards on one sheet, and the keys a
 * presenter's clicker sends.
 */
import '../renderer/fonts';
import './present.css';
import { ASSET_REF } from '../player/data';
import { mountPlayer, type Player } from '../player/player';

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif' };
/** How much of the foot of a video is its controls: a click there is theirs. */
const CONTROLS = 60;

/** The deck with every picture's name replaced by where its bytes now are. */
function resolve(value: unknown, urls: Map<string, string>): unknown {
  if (typeof value === 'string') return value.startsWith(ASSET_REF) ? (urls.get(value.slice(ASSET_REF.length)) ?? '') : value;
  if (Array.isArray(value)) return value.map((v) => resolve(v, urls));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v, urls)]));
  return value;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement, text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  parent.appendChild(node);
  return node;
};

const button = (className: string, label: string, parent: HTMLElement, html: string, press: () => void): HTMLButtonElement => {
  const b = el('button', className, parent);
  b.type = 'button';
  b.title = label;
  b.setAttribute('aria-label', label);
  b.innerHTML = html;
  b.onclick = () => {
    b.blur();
    press();
  };
  return b;
};

const ICON = {
  grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/></svg>',
  screen: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v12H3zM9 20h6M12 16v4"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg>',
};

function present(player: Player, screens: number): void {
  const { root, holder, video, deck, pages } = player;
  const exit = (): void => void window.api.presentExit();
  const step = (by: number): void => player.go(player.at + by);
  const cardAt = (): number => {
    const p = pages[player.at];
    return p.kind === 'card' ? p.index : -1;
  };
  /** Where a pointer is on the card's picture, 0 to 1 across and down. */
  const on = (e: MouseEvent): [number, number] => {
    const r = holder.getBoundingClientRect();
    return [(e.clientX - r.x) / r.width, (e.clientY - r.y) / r.height];
  };

  // the card leans to the pointer
  holder.addEventListener('pointermove', (e) => {
    const i = cardAt();
    if (i >= 0) deck.pointCard(i, { x: on(e)[0], y: on(e)[1] });
  });
  holder.addEventListener('pointerleave', () => {
    const i = cardAt();
    if (i >= 0) deck.pointCard(i, null);
  });

  // ---- a picture or a video up close -----------------------------------------------------------
  let zoom: HTMLElement | null = null;
  const closeZoom = (): void => {
    const playing = zoom?.querySelector('video');
    if (playing) {
      video.currentTime = playing.currentTime;
      playing.pause();
    }
    zoom?.remove();
    zoom = null;
  };
  const openZoom = (what: HTMLImageElement | HTMLVideoElement): void => {
    closeZoom();
    zoom = el('div', 'cp-zoom', root);
    zoom.setAttribute('role', 'dialog');
    zoom.setAttribute('aria-label', 'Zoomed in');
    zoom.appendChild(what);
    button('cp-close', 'Close', zoom, ICON.close, closeZoom);
    el('small', '', zoom, 'Click outside or Esc to close');
    zoom.addEventListener('click', (e) => {
      if (e.target === zoom) closeZoom();
    });
  };
  const zoomPicture = (src: string): void => {
    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    openZoom(img);
  };
  video.addEventListener(
    'click',
    (e) => {
      if (e.offsetY > video.clientHeight - CONTROLS) return;
      e.preventDefault();
      const big = document.createElement('video');
      big.src = video.src;
      big.controls = true;
      big.playsInline = true;
      big.muted = video.muted;
      big.currentTime = video.currentTime;
      video.pause();
      openZoom(big);
      void big.play().catch(() => undefined);
    },
    true,
  );

  // ---- all the cards ----------------------------------------------------------------------------
  let grid: HTMLElement | null = null;
  const closeGrid = (): void => {
    grid?.remove();
    grid = null;
  };
  const openGrid = (): void => {
    closeZoom();
    const sheet = (grid = el('div', 'cp-grid', root));
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'All cards');
    const head = el('div', 'cp-gridhead', sheet);
    el('h2', '', head, 'All cards');
    el('small', '', head, 'Click a card to jump to it · G or Esc to close');
    const list = el('div', 'cp-tiles', sheet);
    const tiles = pages.flatMap((p, at) => {
      if (p.kind !== 'card') return [];
      const tile = button('cp-tile', `Card ${p.index + 1}`, list, '', () => {
        closeGrid();
        player.go(at);
      });
      if (at === player.at) tile.setAttribute('aria-current', 'true');
      const picture = el('span', '', tile);
      el('b', '', tile, String(p.index + 1));
      return [{ index: p.index, picture }];
    });
    list.querySelector<HTMLButtonElement>('[aria-current]')?.focus();
    // one picture at a time, so that the sheet is there at once and keys still answer
    const draw = (n: number): void => {
      if (grid !== sheet || n >= tiles.length) return;
      tiles[n].picture.appendChild(player.still(tiles[n].index, 540));
      // the sheet moves down to the card on screen once its place is known
      if (n + 1 === tiles.length) list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
      window.setTimeout(() => draw(n + 1), 0);
    };
    window.setTimeout(() => draw(0), 0);
  };
  const toggleGrid = (): void => (grid ? closeGrid() : openGrid());

  const pill = el('nav', 'cp-pill', root);
  button('cp-tool', 'All cards (G)', pill, ICON.grid, toggleGrid);
  if (screens > 1) button('cp-tool', 'Move to the other screen', pill, ICON.screen, () => void window.api.presentSwap());
  button('cp-exit', 'Exit (Esc)', pill, '<kbd>Esc</kbd> Exit', exit);

  // a click on a picture opens it; anywhere else goes on
  root.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (zoom || grid || e.button !== 0 || t.closest('button, video, .cp-pill, .cp-zoom, .cp-grid')) return;
    const i = cardAt();
    if (i >= 0 && holder.contains(t)) {
      const [x, y] = on(e);
      // on a before and after the pointer moves the divider
      if (deck.compareOnCard(i, x, y) !== null) return;
      const src = deck.zoomAt(i, x, y);
      if (src) return zoomPicture(src);
    }
    step(1);
  });

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (zoom) closeZoom();
      else if (grid) closeGrid();
      else exit();
      return;
    }
    if (e.key.toLowerCase() === 'g') return toggleGrid();
    // a focused video or button, and the sheet of cards, keep their own keys
    const t = e.target as HTMLElement;
    if (zoom || grid || t instanceof HTMLVideoElement || (e.key === 'Enter' && t.closest('button'))) return;
    const to =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ' || e.key === 'PageDown' || e.key === 'Enter'
        ? player.at + 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'Backspace'
          ? player.at - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? pages.length - 1
              : null;
    if (to === null) return;
    e.preventDefault();
    player.go(to);
  });
}

async function main(): Promise<void> {
  const data = await window.api.presentData();
  if (!data) return;
  const urls = new Map(
    Object.entries(data.images).map(([name, bytes]) => {
      const type = MIME[name.slice(name.lastIndexOf('.') + 1).toLowerCase()] ?? 'application/octet-stream';
      // the address ends in the file's name, by which the cards tell pictures from videos
      return [name, `${URL.createObjectURL(new Blob([bytes as BlobPart], { type }))}#/${name.slice(name.lastIndexOf('/') + 1)}`];
    }),
  );
  // canvas text does not ask for a font by itself
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => undefined)));
  const player = await mountPlayer(document.body, resolve(data.spec, urls) as typeof data.spec, { keys: false, start: data.start, live: true });
  player.root.classList.add('cp-present');
  present(player, data.screens);
}

void main().catch((err: unknown) => {
  console.error(err);
  const p = el('p', 'cp-failed', document.body, 'The presentation could not be shown. Press Esc to go back.');
  p.setAttribute('role', 'alert');
  window.addEventListener('keydown', (e) => e.key === 'Escape' && void window.api.presentExit());
});
