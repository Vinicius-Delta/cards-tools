import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { booted, whenBooted } from './boot';
import { DrawingNotice } from './DrawingNotice';
import { DeckGrid } from './DeckGrid';
import { FromImages } from './FromImages';
import { FromDocument, IMPORT_NAME, kindOf, type DocumentKind } from './FromDocument';
import { ImportMenu } from './ImportMenu';
import { NewMenu, TemplateGallery } from './NewFromTemplate';
import { fromTemplate } from '../project/deck-templates';
import { PasteText, type PasteMode } from './PasteText';
import { slowsExport } from '../cards';
import { FORMAT_SIZE } from '../engine/types';
import { DEMO_PROJECT } from '../demo/demo-deck';
import type { Example } from './examples';
import { cardName, deckFile, deckName, pngNames } from './names';
import { AssetStore } from '../project/assets';
import { clockText, isVideoName, mediaUrl } from '../project/media';
import { retype, type Retype } from '../project/retype';
import { blankProject, canMerge, emptiedGrids, gridCard, newCard, parseProject, shownCards, toDeckSpec, uid, usedAssets, type Project, type ProjectCard } from '../project/schema';
import { RetypeDialog } from './RetypeDialog';
import { FieldContext } from './Fields';
import { DeckName } from './DeckName';
import { DoneCheck, GridIcon, PauseIcon, PlayIcon, RedoIcon, ReplayIcon, UndoIcon } from './icons';
import { leaveList } from './motion';
import { CardContent, Design, EndContent, Tabs, type Tab } from './Inspector';
import { Sizer, useSizes } from './Sizer';
import { DurationStrip, ExportPanel, FIRST_CHOICE, GifView, HtmlView, PngView, type ExportChoice } from './ExportScreen';
import { exportGif, type GifPlan } from './gif';
import { ASSET_REF } from '../player/data';
import { cardSummary, DeckList, type Selection } from './Panels';
import { CardMenu, type MenuAt } from './CardMenu';
import { MultiPanel, type GroupActions } from './MultiPanel';
import { ReviewList, useReview } from './ReviewList';
import { holds, pickCards, type Held } from './selection';
import { Preview, type PngKind } from './preview';
import { HiddenStill } from './HiddenStill';
import { useHistory } from './history';
import { useThemes } from './useThemes';
import type { ChromeKey } from './limits';
import { PreviewChrome } from './PreviewChrome';
import { AgentBar } from './AgentBar';
import { useAgent } from './useAgent';
import { AgentsButton } from './AgentsButton';

interface Status {
  text: string;
  kind: 'info' | 'error';
}

/** How long after the last change a saved project writes itself. */
const AUTOSAVE_MS = 1200;
const REBUILD_MS = 120;
const hasApi = typeof window.api !== 'undefined';
/** Seconds, or minutes once the video is long. */
const fmtTime = (t: number, of: number): string => (of >= 60 ? clockText(Math.floor(t)) : `${t.toFixed(2)} s`);

/** `focusCard` values for the two ends of the deck (card ids never start with "@"). */
const OPENING = '@opening';
const CLOSING = '@closing';
/** Where the opening's text is fully in and the stack is between two shuffles. */
const OPENING_AT = 1.45;
/** How long the note about a deleted card stays. */
const TOAST_MS = 5000;
/** Where keys are for typing, not for the cards. */
const TEXT_BOXES = 'textarea, input:not([type=range], [type=checkbox], [type=radio]), [contenteditable]';
const NONE: string[] = [];

export function App(): React.JSX.Element {
  const hist = useHistory<Project>(() => structuredClone(DEMO_PROJECT));
  const project = hist.value;
  const assets = useRef(new AssetStore()).current;
  const [dir, setDir] = useState<string | null>(null);
  const [saved, setSaved] = useState<Project>(project);
  const [selection, setSelection] = useState<Selection>({ kind: 'intro' });
  const [tab, setTab] = useState<Tab>('content');
  const [asked, setChoice] = useState<ExportChoice>(FIRST_CHOICE);
  const [gif, setGif] = useState<{ plan: GifPlan; length: number } | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [exporting, setExporting] = useState<{ done: number; total: number; what: 'MP4' | 'GIF' | 'PNGs' | 'web page'; left?: number; slow?: string } | null>(null);
  /** The card just deleted, offered back for a few seconds. */
  const [deleted, setDeleted] = useState<{ gone: { card: ProjectCard; at: number }[]; cut?: boolean } | null>(null);
  useEffect(() => {
    if (!deleted) return;
    const timer = window.setTimeout(() => setDeleted(null), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [deleted]);
  /** The header or footer field being typed in, and one the preview asked for. */
  const [chromeEditing, setChromeEditing] = useState<ChromeKey | null>(null);
  const [chromeWanted, setChromeWanted] = useState<{ key: ChromeKey; all?: boolean } | null>(null);
  const gotChrome = useCallback(() => setChromeWanted(null), []);
  /** The export that just finished, with where it went. */
  const [done, setDone] = useState<{ text: string; path: string } | null>(null);
  /** Cancels the running video or GIF export. */
  const [cancel, setCancel] = useState<AbortController | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  /** A hidden card that was just picked is shown as a still, until the video is played or scrubbed. */
  const [still, setStill] = useState(false);
  /** A type change that would hide content, waiting for the user's answer. */
  const [pending, setPending] = useState<(Retype & { cardId: string; from: string }) | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  /** Card the preview should keep showing (fully revealed) as the deck rebuilds after edits. */
  const focusCard = useRef<string | null>(null);
  const projectRef = useRef(project);
  projectRef.current = project;

  const dirty = project !== saved;
  const say = useCallback((text: string, kind: Status['kind'] = 'info') => setStatus({ text, kind }), []);
  const library = useThemes(
    assets,
    useCallback((text: string) => say(text, 'error'), [say]),
  );

  // ---- preview lifecycle ----------------------------------------------------------------------
  useEffect(() => {
    if (!canvasRef.current || !stageRef.current) return;
    const p = new Preview(canvasRef.current, stageRef.current);
    p.interactive = true;
    // while the splash is up, its cards are drawn at once
    void whenBooted.then(() => (p.inTurns = true));
    setPreview(p);
    return () => {
      p.dispose();
      setPreview(null);
    };
  }, []);

  const showFocusedCard = useCallback(
    (p: Preview) => {
      const id = focusCard.current;
      if (!id || p.isPlaying) return;
      if (id === CLOSING) {
        p.seek(p.duration);
        return;
      }
      if (id === OPENING && !projectRef.current.intro.hidden) {
        // a before and after and four cards have their words and pictures all up later
        const { template } = projectRef.current.intro;
        p.seek(template === 'compare' || template === 'mosaic' ? (p.rest?.opening ?? OPENING_AT) : OPENING_AT);
        return;
      }
      // positions in the video: hidden cards are not in it (and have nothing to seek to)
      const i = id === OPENING ? 0 : shownCards(projectRef.current).findIndex((c) => c.id === id);
      const t = p.cardTimes(i);
      if (t) p.seek(t.revealed);
    },
    [],
  );

  // a new look or picture for either end is shown as soon as it is drawn
  const look = [project.intro.template, project.intro.image, project.intro.before, project.intro.after, project.intro.palette, project.outro.template, project.outro.qr, project.outro.palette].join('|');
  const lastLook = useRef(look);
  useEffect(() => {
    if (lastLook.current === look) return;
    lastLook.current = look;
    if (selection.kind === 'intro') focusCard.current = OPENING;
    else if (selection.kind === 'outro') focusCard.current = CLOSING;
    // only the look matters here: picking another part of the deck seeks by itself
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look]);

  // 4:5 is for a post: it starts on the pictures, which there are one per card, and what was
  // picked for the other formats comes back with them
  const post = project.format === '4:5';
  const [postAs, setPostAs] = useState<ExportChoice['as']>('png');
  const [postShows, setPostShows] = useState<PngKind>('post');
  const choice = useMemo((): ExportChoice => (post ? { ...asked, as: postAs, pngKind: postShows } : asked), [asked, post, postAs, postShows]);
  const onChoice = useCallback(
    (next: ExportChoice) => {
      if (!post) return setChoice(next);
      setPostAs(next.as);
      setPostShows(next.pngKind);
      setChoice((was) => ({ ...next, as: was.as, pngKind: was.pngKind }));
    },
    [post],
  );
  // the styles of the pictures of cards follow the shape of the format
  useEffect(() => {
    document.documentElement.dataset.format = project.format;
  }, [project.format]);
  // on the export screen the player shows the video as it will be written, loop and all
  const previewLoop = tab === 'export' && choice.as === 'mp4' && choice.loopMp4;
  // Rebuild the 3D deck as the project changes, typing included: at once after a quiet moment, and
  // no more often than every REBUILD_MS while changes keep coming.
  const rebuilt = useRef(0);
  // what the splash waits for: the last project read, then its cards drawn once
  const boot = useRef<{ replaced: Project | null } | null>(null);
  const drawn = useRef<Project | null>(null);
  const ready = (): void => {
    if (!hasApi) return;
    // in the next frame the preview has drawn them: its loop asked for that frame first
    let told = false;
    const tell = (): void => {
      if (told) return;
      told = true;
      // what waits for the boot starts once the window has had time to come up
      void window.api.ready().finally(() => window.setTimeout(booted, 500));
    };
    requestAnimationFrame(tell);
    window.setTimeout(tell, 1000);
  };
  const arrived = (of: Project): void => {
    drawn.current = of;
    if (boot.current && of !== boot.current.replaced) ready();
  };
  useEffect(() => {
    if (!preview) return;
    if (shownCards(project).length === 0) {
      preview.clear();
      arrived(project);
      return;
    }
    const handle = window.setTimeout(() => {
      rebuilt.current = performance.now();
      preview
        .setDeck({ ...toDeckSpec(project, (a) => assets.urlOf(a)), loop: previewLoop })
        .then(() => {
          showFocusedCard(preview);
          setStatus((s) => (s?.kind === 'error' ? null : s));
          arrived(project);
        })
        .catch((err: unknown) => {
          arrived(project);
          say(`Preview: ${why(err)}`, 'error');
        });
    }, Math.max(0, rebuilt.current + REBUILD_MS - performance.now()));
    return () => window.clearTimeout(handle);
  }, [preview, project, assets, say, showFocusedCard, previewLoop]);

  useEffect(() => {
    preview?.setFormat(project.format);
  }, [preview, project.format]);

  /** While a picked part comes in: until then the video still shows the one before it. */
  const arriving = useRef<{ from: number; until: number } | null>(null);

  // While the video plays, the list and the Content panel follow the card on screen; pausing leaves
  // the selection where playback stopped.
  useEffect(() => {
    if (!preview) return;
    return preview.subscribe(() => {
      if (!preview.isPlaying || preview.isReplaying) return;
      const coming = arriving.current;
      if (coming && preview.time >= coming.from && preview.time < coming.until) return;
      arriving.current = null;
      const next = onScreen(preview, projectRef.current);
      if (!next) return;
      setStill(false);
      setSelection((s) => (s.kind === next.kind && (s.kind !== 'card' || (next.kind === 'card' && s.id === next.id)) ? s : next));
    });
  }, [preview]);

  // ---- project actions ------------------------------------------------------------------------
  /** True while an agent has its turn: nothing on screen changes the project. */
  const lockedRef = useRef(false);
  const edit = useCallback(
    (produce: (draft: Project) => void, coalesceKey?: string): void => {
      if (!lockedRef.current) hist.edit(produce, coalesceKey);
    },
    [hist.edit],
  );

  /** The cards selected together. One or none means there is only `selection`. */
  const [picks, setPicks] = useState<string[]>([]);
  /** The card a Shift+click starts from. */
  const anchor = useRef<string | null>(null);

  const select = useCallback(
    (s: Selection) => {
      setSelection(s);
      setPicks([]);
      anchor.current = s.kind === 'card' ? s.id : null;
      setStill(true);
      // picking something in the list means working on it
      setTab((t) => (t === 'export' ? 'content' : t));
      const focus = s.kind === 'card' ? s.id : s.kind === 'intro' ? OPENING : s.kind === 'outro' ? CLOSING : null;
      if (focus) {
        focusCard.current = focus;
        if (preview) {
          preview.pause();
          showFocusedCard(preview);
        }
      }
    },
    [preview, showFocusedCard],
  );

  // the footer is on the cards: with none in sight, typing in it shows one
  useEffect(() => {
    if (chromeEditing !== 'footer' || !preview) return;
    const frame = requestAnimationFrame(() => {
      if (preview.chromeAt().some((s) => s.key === 'footer')) return;
      const card = selection.kind === 'card' ? project.cards.find((c) => c.id === selection.id && !c.hidden) : undefined;
      const id = (card ?? shownCards(project)[0])?.id;
      if (id) select({ kind: 'card', id });
    });
    return () => cancelAnimationFrame(frame);
    // on coming into the field only: what is typed there does not move the video
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chromeEditing, preview]);

  /** The selected cards in deck order, when there are several. */
  const some = project.cards.filter((c) => picks.includes(c.id)).map((c) => c.id);
  const picked = some.length > 1 ? some : NONE;

  /** Selects the cards of `ids` together, and shows the first of them. */
  const selectAll = (ids: string[], current = ids[0]): void => {
    select({ kind: 'card', id: current });
    if (ids.length > 1) setPicks(ids);
  };

  /** A click in the list or the grid, with the keys held during it. */
  const choose = (s: Selection, held?: Held): void => {
    if (s.kind !== 'card' || !held || !holds(held)) return select(s);
    const selected = selection.kind === 'card' && project.cards.some((c) => c.id === selection.id) ? [selection.id] : [];
    const next = pickCards(project.cards.map((c) => c.id), picked.length ? picked : selected, anchor.current, s.id, held);
    selectAll(next.picked, next.current);
    anchor.current = next.anchor;
  };

  /** Puts the cards in the deck, after `afterId` or by the selection, and selects them. */
  const insertCards = (added: ProjectCard[], afterId?: string): void => {
    edit((d) => {
      const after = afterId ?? picked[picked.length - 1] ?? (selection.kind === 'card' ? selection.id : null);
      const i = d.cards.findIndex((c) => c.id === after);
      d.cards.splice(i >= 0 ? i + 1 : selection.kind === 'intro' ? 0 : d.cards.length, 0, ...added);
    });
    selectAll(added.map((c) => c.id));
  };
  const insertCard = (card: ProjectCard, afterId?: string): void => insertCards([card], afterId);
  const addCard = (typeId: string, palette: string): void => insertCard({ ...newCard(project, typeId), palette });

  // ---- cards from a text -------------------------------------------------------------------------
  /** The open "Paste text" dialog's starting text; null while it is closed. */
  const [paste, setPaste] = useState<string | null>(null);

  const [fromImages, setFromImages] = useState(false);

  /** The open "From PowerPoint" or "From PDF" dialog, with the file dropped on the window if that opened it. */
  const [doc, setDoc] = useState<{ kind: DocumentKind; file: File | null } | null>(null);
  /** The last import, said with its Undo until something else changes the project. */
  const [imported, setImported] = useState<{ n: number; from: string; at: Project | null } | null>(null);

  /** Cards made several at once, from a text, pictures or slides. */
  const createMany = (cards: ProjectCard[], mode: PasteMode): void => {
    setPaste(null);
    setFromImages(false);
    if (doc) {
      setDoc(null);
      setImported({ n: cards.length, from: doc.kind === 'pdf' ? 'PDF' : 'PowerPoint', at: null });
    }
    edit((d) => {
      if (mode === 'replace') d.cards = cards;
      else d.cards.push(...cards);
    });
    select({ kind: 'card', id: cards[0].id });
  };

  /** The cards cut or copied, and what was put on the system clipboard with them. */
  const [clip, setClip] = useState<{ cards: ProjectCard[]; marker: string } | null>(null);
  const clipRef = useRef(clip);
  clipRef.current = clip;
  const pasteRef = useRef<() => void>(() => undefined);
  const [menu, setMenu] = useState<MenuAt | null>(null);

  useEffect(() => {
    const fn = (e: ClipboardEvent): void => {
      // a paste into a text box is that box's, and nothing opens over another dialog or popover
      if (e.target instanceof HTMLElement && e.target.closest(TEXT_BOXES)) return;
      if (lockedRef.current || document.querySelector('.modal, .pop, .gallery, .cardmenu, .agentspanel')) return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      // a copied card leaves its name on the clipboard: anything else copied since is text for new cards
      // Windows gives the lines back with its own line ends
      if (clipRef.current && (!text.trim() || text.replace(/\r\n/g, '\n') === clipRef.current.marker)) {
        e.preventDefault();
        pasteRef.current();
        return;
      }
      if (!text.trim()) return;
      e.preventDefault();
      setPaste(text);
    };
    window.addEventListener('paste', fn);
    return () => window.removeEventListener('paste', fn);
  }, []);

  useEffect(() => {
    if (imported) setImported(imported.at === null ? { ...imported, at: project } : imported.at === project ? imported : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);

  // a .pptx or a PDF dropped anywhere opens its review
  useEffect(() => {
    const files = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes('Files');
    const busy = (): boolean => lockedRef.current || !!document.querySelector('.modal');
    const over = (e: DragEvent): void => {
      if (files(e) && !e.defaultPrevented && !busy()) e.preventDefault();
    };
    const drop = (e: DragEvent): void => {
      const file = [...(e.dataTransfer?.files ?? [])].find((f) => IMPORT_NAME.test(f.name));
      if (!files(e) || busy()) return;
      if (!file) return;
      e.preventDefault();
      e.stopPropagation();
      setDoc({ kind: kindOf(file.name), file });
    };
    // other files dropped beside the fields that take them are ignored, not opened in place of the app
    const rest = (e: DragEvent): void => {
      if (files(e)) e.preventDefault();
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop, true);
    window.addEventListener('drop', rest);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop, true);
      window.removeEventListener('drop', rest);
    };
  }, []);

  const selectedIndex = selection.kind === 'card' ? project.cards.findIndex((c) => c.id === selection.id) : -1;
  const videoCards = shownCards(project);
  const shown: Selection = selection.kind === 'card' && selectedIndex < 0 ? { kind: 'intro' } : selection;

  const cardById = (id: string): ProjectCard | undefined => projectRef.current.cards.find((c) => c.id === id);
  /** The cards of `ids` as they stand, in deck order. */
  const cardsOf = (ids: string[]): ProjectCard[] => projectRef.current.cards.filter((c) => ids.includes(c.id));
  const copiesOf = (cards: ProjectCard[]): ProjectCard[] => cards.map((c) => ({ ...structuredClone(c), id: uid() }));
  const mergeCards = (ids: string[]): void => {
    const cards = cardsOf(ids);
    if (canMerge(cards)) insertCards([gridCard(projectRef.current, cards.map((c) => c.id))], cards[cards.length - 1].id);
  };
  const duplicateCards = (ids: string[]): void => {
    const cards = cardsOf(ids);
    if (cards.length) insertCards(copiesOf(cards), cards[cards.length - 1].id);
  };
  const copyCards = (ids: string[]): void => {
    const cards = cardsOf(ids);
    if (!cards.length) return;
    const marker = cards.map(cardSummary).join('\n');
    const taken = { cards: structuredClone(cards), marker };
    setClip(taken);
    clipRef.current = taken;
    navigator.clipboard?.writeText(marker).catch(() => undefined);
  };
  /** After `afterId`, or by the selection. */
  const pasteCard = (afterId?: string): void => {
    if (!clipRef.current) return;
    // a card that was cut comes back as itself, so that a grid card that showed it shows it again
    const there = new Set(projectRef.current.cards.map((c) => c.id));
    insertCards(
      clipRef.current.cards.map((c) => ({ ...structuredClone(c), id: there.has(c.id) ? uid() : c.id })),
      afterId,
    );
  };
  pasteRef.current = () => pasteCard();
  /** Hides them all, or shows them all when none is in the video. */
  const toggleHidden = (ids: string[]): void =>
    edit((d) => {
      const cards = d.cards.filter((c) => ids.includes(c.id));
      const hide = cards.some((c) => !c.hidden) ? true : undefined;
      for (const c of cards) c.hidden = hide;
    });
  const paintCards = (ids: string[], palette: string): void =>
    edit((d) => {
      for (const c of d.cards) if (ids.includes(c.id)) c.palette = palette;
    });

  const applyRetype = (cardId: string, typeId: string): void => {
    edit((d) => {
      const i = d.cards.findIndex((c) => c.id === cardId);
      if (i >= 0) d.cards[i] = retype(d.cards[i], typeId).card;
    });
  };

  const changeType = (cardId: string, typeId: string): void => {
    const c = project.cards.find((x) => x.id === cardId);
    if (!c) return;
    const r = retype(c, typeId);
    if (r.hidden.length) setPending({ ...r, cardId: c.id, from: c.type });
    else applyRetype(c.id, typeId);
  };

  /** Cards are playing their way out of the list: they are deleted when they have gone. */
  const leaving = useRef(false);
  const deleteCards = async (ids: string[], cut = false): Promise<void> => {
    const going = cardsOf(ids).map((c) => c.id);
    if (!going.length || leaving.current) return;
    // a grid card with none of its cards left goes with the last of them
    going.push(...emptiedGrids(projectRef.current, new Set(going)));
    leaving.current = true;
    await Promise.all(going.map(leaveList));
    leaving.current = false;
    // other edits may have happened meanwhile: it is these cards that go, from where they are now
    const cards = projectRef.current.cards;
    const gone = cards.map((card, at) => ({ card, at })).filter((x) => going.includes(x.card.id));
    if (!gone.length) return;
    const rest = cards.filter((c) => !going.includes(c.id));
    // the card that moves up into the first gap, or the last one left
    const neighbour = rest[gone[0].at] ?? rest[rest.length - 1];
    edit((d) => {
      d.cards = d.cards.filter((c) => !going.includes(c.id));
    });
    if (going.includes(focusCard.current ?? '')) focusCard.current = neighbour?.id ?? null;
    setSelection((s) => (s.kind === 'card' && going.includes(s.id) ? (neighbour ? { kind: 'card', id: neighbour.id } : { kind: 'intro' }) : s));
    setPicks([]);
    setDeleted({ gone, cut });
  };

  const cutCards = (ids: string[]): void => {
    copyCards(ids);
    void deleteCards(ids, true);
  };

  /** Puts the deleted cards back where they were, whatever was edited meanwhile. */
  const restoreCards = (): void => {
    if (!deleted) return;
    const { gone } = deleted;
    setDeleted(null);
    // Ctrl+Z may have brought them back already
    const missing = gone.filter((x) => !projectRef.current.cards.some((c) => c.id === x.card.id));
    if (!missing.length) return;
    edit((d) => {
      // from the first on, so that each lands in its old place
      for (const { card, at } of missing) d.cards.splice(at, 0, card);
    });
    selectAll(missing.map((x) => x.card.id));
  };

  const groupActions: GroupActions = {
    merge: mergeCards,
    duplicate: duplicateCards,
    copy: copyCards,
    cut: cutCards,
    toggleHidden,
    paint: paintCards,
    remove: (ids) => void deleteCards(ids),
  };

  const moveCard = (delta: number): void => {
    const j = selectedIndex + delta;
    if (selectedIndex < 0 || j < 0 || j >= project.cards.length) return;
    edit((d) => {
      const [m] = d.cards.splice(selectedIndex, 1);
      d.cards.splice(j, 0, m);
    });
  };

  /** The user took over the timeline: stop pinning the preview to the picked item. */
  const release = useCallback((): void => {
    focusCard.current = null;
    arriving.current = null;
    setStill(false);
  }, []);

  /**
   * Play and pause. A part picked in the list is shown still, with all its content in: playing it
   * starts where it comes in, not from that still, where it would be about to leave.
   */
  const togglePlay = useCallback((): void => {
    if (!preview) return;
    const id = preview.isPlaying ? null : focusCard.current;
    const parts = id ? preview.parts : null;
    const shown = shownCards(projectRef.current);
    const i = id === OPENING ? 0 : shown.findIndex((c) => c.id === id);
    const part = !parts ? null : id === CLOSING ? parts.closing : id === OPENING ? (parts.opening ?? parts.cards[0]) : parts.cards[i];
    release();
    if (!part) return preview.toggle();
    if (id !== OPENING) {
      // picked as soon as it is most of the way in, as `onScreen` counts it
      const until = id === CLOSING ? preview.cardTimes(shown.length - 1)?.holdEnd : preview.cardTimes(i)?.landing;
      if (until !== undefined) arriving.current = { from: part.start, until: until + (id === CLOSING ? 0.45 : -0.45) };
    }
    preview.play(part.start);
  }, [preview, release]);

  /** Plays the selected card's dive, from just before it to just after. */
  const playDive = useCallback((): void => {
    const slot = preview?.diveOf(shownCards(projectRef.current).findIndex((c) => selection.kind === 'card' && c.id === selection.id));
    if (!preview || !slot) return;
    release();
    preview.play(slot.start - 0.4, slot.end + 0.3);
  }, [preview, release, selection]);

  /** Whether the project on screen may be replaced: one already saved is saved first, not asked about. */
  const leave = async (): Promise<boolean> => !dirty || (dir ? saveProject(false, true) : window.confirm('Discard unsaved changes?'));

  const loadProject = (p: Project, at: string | null): void => {
    focusCard.current = null;
    setDeleted(null);
    setPicks([]);
    // its pictures are the old project's
    setClip(null);
    setMenu(null);
    hist.replace(p);
    setSaved(p);
    setDir(at);
    setSelection({ kind: 'intro' });
    preview?.seek(0);
    preview?.pause();
  };

  const startProject = async (p: Project, said: string): Promise<void> => {
    if (!(await leave())) return;
    assets.clear();
    loadProject(p, null);
    // on the opening card, once its headline is in
    focusCard.current = OPENING;
    setTab('content');
    preview?.seek(OPENING_AT);
    say(said);
  };
  const newProject = (): Promise<void> => startProject(blankProject(), 'New project');
  const [templates, setTemplates] = useState(false);
  const [grid, setGrid] = useState(false);

  /** Whether a project was opened. */
  const openProject = async (at: string | null = null): Promise<boolean> => {
    if (!hasApi || (at === null && !(await leave()))) return false;
    try {
      const r = await window.api.openProject(at);
      if (!r) return false;
      const p = parseProject(JSON.parse(r.json));
      assets.clear();
      for (const [name, bytes] of Object.entries(r.assets)) assets.load(name, bytes);
      assets.loadVideos(r.media);
      loadProject(p, r.dir);
      say(`Opened ${r.dir}`);
      return true;
    } catch (err) {
      say(`Could not open project: ${why(err)}`, 'error');
      return false;
    }
  };

  /** The last write did not work: changes are not safe on disk, so closing asks. */
  const saveFailed = useRef(false);

  const saveProject = async (saveAs = false, auto = false): Promise<boolean> => {
    if (!hasApi) return false;
    try {
      const p = projectRef.current;
      // a folder project only gets the new pictures; a project file is written whole
      const folder = !!dir && !saveAs && !dir.toLowerCase().endsWith('.cards');
      const written = folder ? assets.unsaved(usedAssets(p)) : assets.all(usedAssets(p));
      const r = await window.api.saveProject({
        dir,
        saveAs,
        name: p.name,
        json: JSON.stringify(p, null, 2),
        assets: written,
        media: [...usedAssets(p)].filter(isVideoName),
      });
      if (!r) return false;
      assets.markSaved(Object.keys(written));
      setDir(r.dir);
      setSaved(p);
      saveFailed.current = false;
      say(auto ? 'Saved automatically' : `Saved to ${r.dir}`);
      return true;
    } catch (err) {
      saveFailed.current = true;
      say(`${auto ? 'Autosave' : 'Save'} failed: ${why(err)}`, 'error');
      return false;
    }
  };

  // ---- autosave -------------------------------------------------------------------------------
  // A project that has a file or folder is written a moment after the last change. A new one is not: it has
  // nowhere to go until the first Save.
  const autosave = useRef<() => void>(() => undefined);
  autosave.current = () => {
    if (dir && dirty) void saveProject(false, true);
  };
  useEffect(() => {
    if (!hasApi || !dir || !dirty) return;
    const timer = window.setTimeout(() => autosave.current(), AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [project, dir, dirty]);

  /** Says an export is done until it is closed: the status line alone is easy to miss. */
  const finished = (text: string, target: string): void => {
    setDone({ text, path: target });
    say(`Exported to ${target}`);
  };

  /**
   * Reports progress, with the time left once the pace is known. `mayBeSlow` names what on the
   * cards can slow frames down: it is said once frames come slower than SLOW_FPS.
   */
  const progress = (what: 'MP4' | 'GIF', mayBeSlow: string | null) => {
    let from: { at: number; done: number } | null = null;
    let mark: { at: number; done: number } | null = null;
    let slow: string | undefined;
    return (done: number, total: number): void => {
      const now = performance.now();
      from ??= { at: now, done };
      mark ??= from;
      // the pace of the last few seconds: the slow cards may be only a part of the video
      if (mayBeSlow && now - mark.at >= SLOW_WINDOW) {
        if (((done - mark.done) / (now - mark.at)) * 1000 < SLOW_FPS) slow = mayBeSlow;
        mark = { at: now, done };
      }
      const made = done - from.done;
      const left = made > 0 && now - from.at > 3000 ? ((now - from.at) / made) * (total - done) : undefined;
      setExporting({ done, total, what, left, slow });
    };
  };

  const exportVideo = async (): Promise<void> => {
    if (!hasApi || !preview) return;
    const { width, height } = FORMAT_SIZE[project.format];
    const out = await window.api.pickExportPath(deckFile(project, 'mp4'));
    if (!out) return;
    const stop = new AbortController();
    setCancel(stop);
    setExporting({ done: 0, total: 1, what: 'MP4' });
    try {
      const spec = { ...toDeckSpec(projectRef.current, (x) => assets.urlOf(x)), loop: choice.loopMp4 };
      await preview.setDeck(spec);
      const res = await preview.exportMp4({ out, width, height, fps: 30 }, progress('MP4', slowsExport(spec.cards)), stop.signal);
      finished(`Video exported (${res.frames} frames)`, out);
    } catch (err) {
      if (stop.signal.aborted) say('Export cancelled');
      else say(`Export failed: ${why(err)}`, 'error');
    } finally {
      setExporting(null);
      setCancel(null);
    }
  };

  const exportPictures = async (kind: PngKind): Promise<void> => {
    if (!hasApi || !preview) return;
    const dir = await window.api.pickPngFolder(`${deckName(project)} - ${project.format.replace(':', 'x')} PNG`);
    if (!dir) return;
    setExporting({ done: 0, total: 1, what: 'PNGs' });
    try {
      await preview.setDeck(toDeckSpec(projectRef.current, (x) => assets.urlOf(x)));
      const n = await preview.exportPngs(kind, FORMAT_SIZE[project.format], window.api.writePng, pngNames(projectRef.current), (done, total) => setExporting({ done, total, what: 'PNGs' }));
      finished(`${n} PNGs exported`, dir);
    } catch (err) {
      say(`Export failed: ${why(err)}`, 'error');
    } finally {
      setExporting(null);
    }
  };

  const exportLoop = async (): Promise<void> => {
    if (!hasApi || !gif) return;
    const one = gif.plan.kind === 'card' ? shownCards(project)[gif.plan.index] : undefined;
    const out = await window.api.pickExportPath(one && gif.plan.kind === 'card' ? `${cardName(project, one, gif.plan.index + 1)}.gif` : deckFile(project, 'gif'));
    if (!out) return;
    const stop = new AbortController();
    setCancel(stop);
    setExporting({ done: 0, total: 1, what: 'GIF' });
    try {
      const { plan } = gif;
      const res = await exportGif(plan, out, progress('GIF', slowsExport(plan.kind === 'card' ? [plan.spec.cards[plan.index]] : plan.spec.cards)), stop.signal);
      finished(`GIF exported (${(res.bytes / 1e6).toFixed(1)} MB)`, out);
    } catch (err) {
      if (stop.signal.aborted) say('Export cancelled');
      else say(`Export failed: ${why(err)}`, 'error');
    } finally {
      setExporting(null);
      setCancel(null);
    }
  };

  /** The deck on a whole screen, from the start or from the card selected. */
  const present = (from: 'start' | 'selected'): void => {
    const p = projectRef.current;
    const cards = shownCards(p);
    if (!hasApi || cards.length === 0) return;
    // pictures go along as their bytes; videos are played from where they are
    const spec = toDeckSpec(p, (a) => (!assets.has(a) ? undefined : isVideoName(a) ? mediaUrl(a) : ASSET_REF + a));
    const lead = p.intro.hidden ? 0 : 1;
    let start = 0;
    if (from === 'selected' && selection.kind === 'outro') start = lead + cards.length;
    else if (from === 'selected' && selection.kind === 'card') {
      // a hidden card is not in it: the next one that is stands for it
      const at = p.cards.findIndex((c) => c.id === selection.id);
      const next = cards.findIndex((c) => p.cards.findIndex((x) => x.id === c.id) >= at);
      start = lead + (next < 0 ? cards.length - 1 : next);
    }
    preview?.pause();
    void window.api.present({ spec, images: assets.all(usedAssets(p)), start }).catch((err: unknown) => say(`Present: ${why(err)}`, 'error'));
  };

  const exportPage = async (): Promise<void> => {
    if (!hasApi) return;
    const out = await window.api.pickExportPath(deckFile(project, 'html'));
    if (!out) return;
    setExporting({ done: 0, total: 1, what: 'web page' });
    try {
      const p = projectRef.current;
      const spec = toDeckSpec(p, (a) => (assets.has(a) ? ASSET_REF + a : undefined));
      const used = usedAssets(p);
      const res = await window.api.savePage({ out, title: p.name, spec, images: assets.all(used), videos: [...used].filter((a) => isVideoName(a) && assets.has(a)) });
      finished(`Web page exported (${(res.bytes / 1e6).toFixed(1)} MB)`, out);
    } catch (err) {
      say(`Export failed: ${why(err)}`, 'error');
    } finally {
      setExporting(null);
    }
  };

  const agent = useAgent({
    dir,
    current: () => projectRef.current,
    save: async () => !dirtyRef.current || saveProject(false, true),
    reload: async () => {
      if (!dir) return null;
      try {
        const r = await window.api.reloadProject(dir);
        const p = parseProject(JSON.parse(r.json));
        // pictures already here stay: undoing may want them back
        for (const [name, bytes] of Object.entries(r.assets)) if (!assets.has(name)) assets.load(name, bytes);
        assets.loadVideos(r.media);
        hist.outside(p);
        setSaved(p);
        projectRef.current = p;
        return p;
      } catch (err) {
        say(`Could not read the project again: ${why(err)}`, 'error');
        return null;
      }
    },
    settle: hist.settle,
  });
  const locked = agent.locked;
  lockedRef.current = locked;
  // what was open to change the project closes; the export screen is left
  useEffect(() => {
    if (!locked) return;
    setMenu(null);
    setPaste(null);
    setFromImages(false);
    setDoc(null);
    setPending(null);
    setTab((t) => (t === 'export' ? 'content' : t));
  }, [locked]);

  /** Puts the project back as it was before the agent's turn. */
  const undoAgent = (): void => {
    const was = agent.undoAll();
    if (!was) return;
    edit((d) => {
      for (const key of Object.keys(d)) delete (d as unknown as Record<string, unknown>)[key];
      Object.assign(d, structuredClone(was));
    });
  };

  /** Goes to where an example text is typed. */
  const fixExample = (where: Example['where']): void => {
    if (where !== 'brand') return select(where);
    setTab('design');
    setChromeWanted({ key: 'brand', all: true });
  };

  const onExport = (): void => {
    setDone(null);
    if (choice.as === 'mp4') void exportVideo();
    else if (choice.as === 'gif') void exportLoop();
    else if (choice.as === 'png') void exportPictures(choice.pngKind);
    else void exportPage();
  };

  const onExportScreen = tab === 'export';
  /** The stage and its controls are for editing and for the MP4; the other exports show their own. */
  const ownView = onExportScreen && choice.as !== 'mp4';
  // the grid of all cards takes the place of the list and the stage; the export screen has its own strip
  const gridOn = grid && !onExportScreen;
  const sizes = useSizes(!onExportScreen && !gridOn);
  useEffect(() => {
    if (ownView) preview?.pause();
  }, [ownView, preview]);

  // Open the last project on start (desktop app only).
  useEffect(() => {
    if (!hasApi) return;
    void (async () => {
      const before = projectRef.current;
      void window.api.loading('Opening your project…', 0.65);
      const args = await window.api.args();
      const d = args.project ?? (await window.api.lastProject());
      const opened = d ? await openProject(d) : false;
      void window.api.loading('Drawing cards…', 0.82);
      // with another project in, the splash waits for its cards and not for the ones it replaced
      boot.current = { replaced: opened ? before : null };
      if (drawn.current && drawn.current !== boot.current.replaced) ready();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const dirRef = useRef<string | null>(null);
  dirRef.current = dir;
  useEffect(() => {
    const fn = (e: BeforeUnloadEvent): void => {
      if (!dirtyRef.current) return;
      // closing within the autosave delay: the write is sent off before the window goes
      if (dirRef.current && !saveFailed.current) {
        autosave.current();
        return;
      }
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', fn);
    return () => window.removeEventListener('beforeunload', fn);
  }, []);

  // ---- keyboard -------------------------------------------------------------------------------
  /** Runs the shortcut for the selected cards, if `e` is one; paste comes in as a paste event. */
  const cardShortcut = (e: KeyboardEvent, ids: string[]): boolean => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (e.shiftKey || e.altKey || e.repeat) return false;
    if (mod && k === 'd') {
      duplicateCards(ids);
      return true;
    }
    if (mod && k === 'g' && ids.length > 1) {
      mergeCards(ids);
      return true;
    }
    // cut, copy and delete only when the keys are on the deck: elsewhere they are that panel's
    const onDeck = e.target === document.body || (e.target instanceof Element && !!e.target.closest('.cards, .deckgrid, .center, .multipanel'));
    if (!onDeck) return false;
    if (mod && (k === 'c' || k === 'x')) {
      // text selected on the page is what gets copied
      if (window.getSelection()?.toString()) return false;
      (k === 'c' ? copyCards : cutCards)(ids);
      return true;
    }
    if (!mod && (e.key === 'Delete' || (navigator.platform.startsWith('Mac') && e.key === 'Backspace'))) {
      void deleteCards(ids);
      return true;
    }
    return false;
  };
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keyHandler.current = (e: KeyboardEvent) => {
    if (exporting) {
      // nothing is opened, undone or played under a running export
      if (e.ctrlKey || e.metaKey) e.preventDefault();
      return;
    }
    if (pending) {
      // the dialog is modal: no shortcuts behind it
      if (e.key === 'Escape') setPending(null);
      else if (e.ctrlKey || e.metaKey) e.preventDefault();
      return;
    }
    if (paste !== null || fromImages || doc) {
      // modal too, but its text boxes keep the editing shortcuts
      if (e.key === 'Escape') {
        setPaste(null);
        setFromImages(false);
        setDoc(null);
      }
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    // while an agent edits: look, play and open, nothing that writes or changes
    if (locked && mod && ['s', 'z', 'y', 'd', 'g', 'x', 'v'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      return;
    }
    if (e.key === 'F5' && !mod && !e.altKey) {
      e.preventDefault();
      present(e.shiftKey ? 'selected' : 'start');
      return;
    }
    const onButton = e.target instanceof HTMLElement && e.target.tagName === 'BUTTON';
    // nothing open over the deck, which has its own keys
    const onTop = !onExportScreen && !document.querySelector('.modal, .pop, .gallery, .cardmenu, .agentspanel');
    const inText = e.target instanceof HTMLElement && !!e.target.closest(TEXT_BOXES);
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void saveProject(e.shiftKey);
    } else if (mod && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      void openProject();
    } else if (mod && !typing && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) hist.redo();
      else hist.undo();
    } else if (mod && !typing && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      hist.redo();
    } else if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a' && !inText && onTop) {
      e.preventDefault();
      const ids = project.cards.map((c) => c.id);
      if (ids.length) selectAll(ids, selectedCard?.id);
    } else if (!typing && onTop && !locked && (picked.length || selectedIndex >= 0) && cardShortcut(e, picked.length ? picked : [project.cards[selectedIndex].id])) {
      e.preventDefault();
    } else if (e.key === 'Escape' && picked.length && !inText && onTop) {
      setPicks([]);
    } else if (e.key === 'Escape' && gridOn && !typing) {
      setGrid(false);
    } else if (!typing && !onButton && !mod && e.key === ' ' && !ownView) {
      e.preventDefault();
      togglePlay();
    }
  };
  useEffect(() => {
    const fn = (e: KeyboardEvent): void => keyHandler.current(e);
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, []);

  const fieldCtx = useMemo(
    () => ({
      urlOf: (a: string) => assets.urlOf(a),
      videoInfo: (a: string) => assets.videoInfo(a),
      addImage: async (file: File) => {
        if (!isVideoName(file.name)) return assets.addFile(file);
        // one the app has to convert takes a while
        say(`Reading ${file.name}…`);
        try {
          const name = await assets.addFile(file);
          say(`Added ${file.name}`);
          return name;
        } catch (err) {
          say(`Could not add ${file.name}: ${why(err)}`, 'error');
          throw err;
        }
      },
    }),
    [assets, say],
  );

  const warned = useReview(project, fieldCtx.urlOf);
  // on the editor's screen, the words with too little contrast are outlined on their card
  useEffect(() => {
    preview?.mark(
      new Map(
        shownCards(projectRef.current).flatMap((c, i) => {
          const w = warned[c.id]?.find((x) => x.box);
          return w?.box ? [[i, { ...w.box, label: `${w.ratio!.toFixed(1)}:1` }] as const] : [];
        }),
      ),
    );
  }, [preview, warned]);

  const selectedCard = selectedIndex >= 0 ? project.cards[selectedIndex] : null;
  const hiddenStill = still && selectedCard?.hidden ? selectedCard : null;

  return (
    <FieldContext.Provider value={fieldCtx}>
      <div
        className={`${onExportScreen ? 'app exporting-view' : gridOn ? 'app grid-view' : 'app'}${locked ? ' agent-editing' : ''}`}
        style={{ '--left': `${sizes.left}px`, '--right': `${sizes.right}px`, '--grow': `${sizes.grow}px` } as React.CSSProperties}
      >
        <header className="topbar" inert={!!exporting}>
          <div className="lead">
            <div className="title" inert={locked}>
              <button type="button" className="aboutbtn" title="About cards" disabled={!hasApi} onClick={() => void window.api.about()}>
                <b>cards</b>
              </button>
              <span className="sep" aria-hidden="true">
                ·
              </span>
              <DeckName value={project.name} snapshot={project} onChange={(v) => edit((d) => (d.name = v), 'name')} onRevert={hist.restore} />
              {dirty ? <i title="Unsaved changes">●</i> : null}
            </div>
            <div className="actions">
              <NewMenu onBlank={() => void newProject()} onTemplates={() => setTemplates(true)} />
              <ImportMenu
                disabled={locked}
                onImages={() => setFromImages(true)}
                onPowerPoint={() => setDoc({ kind: 'pptx', file: null })}
                onPdf={() => setDoc({ kind: 'pdf', file: null })}
                onText={() => setPaste('')}
              />
              <button onClick={() => void openProject()} disabled={!hasApi} title={hasApi ? 'Open a project (Ctrl+O)' : 'Needs the desktop app'}>
                Open…
              </button>
              <button onClick={() => void saveProject(false)} disabled={!hasApi || locked} title={hasApi ? 'Save (Ctrl+S)' : 'Needs the desktop app'}>
                Save
              </button>
              <button onClick={() => void saveProject(true)} disabled={!hasApi || locked} title="Save as a new file (Ctrl+Shift+S)">
                Save as…
              </button>
            </div>
          </div>
          <div className="history">
            <button className="icon" onClick={hist.undo} disabled={!hist.canUndo || locked} title="Undo (Ctrl+Z)" aria-label="Undo">
              <UndoIcon />
            </button>
            <button className="icon" onClick={hist.redo} disabled={!hist.canRedo || locked} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
              <RedoIcon />
            </button>
          </div>
          <div className="end">
            <div className={`status ${status?.kind ?? ''}`} title={status?.text}>
              {status?.text ?? (dir ? dir : 'Unsaved project')}
            </div>
            <AgentsButton editing={locked} />
            <button className="presentbtn" onClick={() => present('selected')} disabled={!hasApi || shownCards(project).length === 0} title="Present (F5 from the start, Shift+F5 from this card)">
              <PlayIcon />
              Present
            </button>
            <button className="primary" onClick={() => setTab('export')} title="Export options" disabled={locked}>
              Export
            </button>
          </div>
        </header>

        <aside className="left" hidden={onExportScreen || gridOn} inert={!!exporting}>
          <DeckList project={project} selection={shown} picked={picked} onSelect={choose} onClear={() => setPicks([])} edit={edit} addCard={addCard} onFromText={() => setPaste('')} onFromImages={() => setFromImages(true)} onFromPptx={() => setDoc({ kind: 'pptx', file: null })} onMenu={(at) => !locked && setMenu(at)} locked={locked} marked={agent.state.phase === 'editing' ? agent.state.changed?.id : undefined} warned={warned} />
        </aside>
        <Sizer kind="left" hidden={onExportScreen || gridOn} />

        <main className="center" inert={!!exporting}>
          <div className="stage" ref={stageRef} hidden={ownView || gridOn}>
            <canvas ref={canvasRef} />
            {preview && canvasRef.current ? (
              <PreviewChrome
                preview={preview}
                canvas={canvasRef.current}
                editing={chromeEditing}
                off={locked || !!hiddenStill || !!exporting || ownView || gridOn || project.cards.length === 0}
                onPick={(key) => {
                  setTab('design');
                  setChromeWanted({ key });
                }}
              />
            ) : null}
            {preview && canvasRef.current ? <DrawingNotice preview={preview} canvas={canvasRef.current} /> : null}
            {project.cards.length === 0 ? <div className="empty">No cards yet.<br />Use “+ Add card” on the left.</div> : null}
            {hiddenStill ? <HiddenStill project={project} position={selectedIndex} /> : null}
            {!hiddenStill && project.cards.length > 0 && videoCards.length === 0 ? (
              <div className="empty">Every card is hidden.<br />Turn one on with its eye on the left.</div>
            ) : null}
          </div>
          {preview && gridOn ? (
            <DeckGrid
              project={project}
              preview={preview}
              urlOf={fieldCtx.urlOf}
              selection={shown}
              picked={picked}
              edit={edit}
              onSelect={choose}
              onClear={() => setPicks([])}
              onMenu={(at) => !locked && setMenu(at)}
              locked={locked}
              onOpen={(s) => {
                setGrid(false);
                select(s);
              }}
            />
          ) : null}
          {preview && !ownView ? (
            <Transport
              preview={preview}
              selectedIndex={videoCards.findIndex((c) => c.id === selectedCard?.id)}
              onUserSeek={release}
              onToggle={togglePlay}
              grid={gridOn}
              onGrid={onExportScreen ? undefined : () => setGrid((g) => !g)}
            />
          ) : null}
          {preview && onExportScreen ? (
            choice.as === 'mp4' ? (
              <DurationStrip project={project} preview={preview} urlOf={fieldCtx.urlOf} edit={edit} onSeek={release} />
            ) : choice.as === 'gif' ? (
              <GifView project={project} preview={preview} urlOf={fieldCtx.urlOf} selected={selectedCard?.id ?? null} choice={choice} onChoice={onChoice} onGif={setGif} />
            ) : choice.as === 'png' ? (
              <PngView project={project} urlOf={fieldCtx.urlOf} kind={choice.pngKind} />
            ) : (
              <HtmlView project={project} urlOf={fieldCtx.urlOf} selected={selectedCard?.id ?? null} fileName={deckFile(project, 'html')} />
            )
          ) : null}
        </main>

        <aside className="right" inert={!!exporting}>
          <Tabs tab={tab} onTab={setTab} off={locked ? 'export' : undefined} />
          <div className="panelbody" inert={locked}>
          {tab === 'content' && picked.length ? <MultiPanel project={project} ids={picked} inPlayer={gridOn ? null : (selectedCard?.id ?? null)} actions={groupActions} /> : null}
          {tab === 'content' && !picked.length && shown.kind !== 'card' ? <EndContent project={project} edit={edit} end={shown.kind} /> : null}
          {tab === 'content' && !picked.length && selectedCard ? (
            <CardContent
              key={selectedCard.id}
              project={project}
              card={selectedCard}
              index={selectedIndex}
              edit={edit}
              onDuplicate={() => duplicateCards([selectedCard.id])}
              onDelete={() => void deleteCards([selectedCard.id])}
              onMove={moveCard}
              onOpen={(id) => select({ kind: 'card', id })}
              preview={preview}
              onDive={playDive}
            />
          ) : null}
          {tab === 'design' ? (
            <Design project={project} card={selectedCard} edit={edit} library={library} header={{ wanted: chromeWanted, onWanted: gotChrome, onEditing: setChromeEditing }} />
          ) : null}
          {tab === 'export' ? <ReviewList project={project} warned={warned} onOpen={(id) => select({ kind: 'card', id })} /> : null}
          {tab === 'export' && preview ? (
            <ExportPanel project={project} preview={preview} choice={choice} onChoice={onChoice} gif={gif} edit={edit} canExport={hasApi && !exporting && videoCards.length > 0} onExport={onExport} onFix={fixExample} />
          ) : null}
          </div>
        </aside>
        <Sizer kind="right" />

        {menu ? (
          <CardMenu
            project={project}
            at={menu}
            edit={edit}
            canPaste={!!clip}
            picked={picked}
            actions={{ ...groupActions, add: (afterId) => insertCard(newCard(project, 'blank'), afterId), paste: pasteCard }}
            onRetype={changeType}
            onClose={() => setMenu(null)}
          />
        ) : null}
        <div className="toasts">
          <AgentBar state={agent.state} project={project} onTake={agent.take} onResume={agent.resume} onUndo={undoAgent} onDismiss={agent.dismiss} />
          {done ? (
            <div className="toast" role="status">
              <DoneCheck />
              <span title={done.path}>{done.text}</span>
              <button type="button" onClick={() => void window.api.revealExport(done.path).catch((err: unknown) => say(why(err), 'error'))}>
                Open folder
              </button>
              <button type="button" className="close" aria-label="Close" title="Close" onClick={() => setDone(null)}>
                ✕
              </button>
            </div>
          ) : null}
          {imported ? (
            <div className="toast" role="status">
              <span>
                {imported.n} card{imported.n === 1 ? '' : 's'} added from {imported.from}
              </span>
              <button
                type="button"
                onClick={() => {
                  setImported(null);
                  hist.undo();
                }}
              >
                Undo
              </button>
              <button type="button" className="close" aria-label="Close" title="Close" onClick={() => setImported(null)}>
                ✕
              </button>
            </div>
          ) : null}
          {library.deleted ? (
            <div className="toast" role="status">
              <span>Theme “{library.deleted.name}” deleted</span>
              <button type="button" onClick={library.restore}>
                Undo
              </button>
            </div>
          ) : null}
          {deleted && deleted.gone.some((x) => !project.cards.some((c) => c.id === x.card.id)) ? (
            <div className="toast" role="status">
              <span>
                {deleted.gone.length > 1 ? `${deleted.gone.length} cards` : 'Card'} {deleted.cut ? 'cut' : 'deleted'}
              </span>
              <button type="button" onClick={restoreCards}>
                Undo
              </button>
            </div>
          ) : null}
        </div>
        {paste !== null ? <PasteText project={project} initial={paste} onClose={() => setPaste(null)} onCreate={createMany} /> : null}
        {fromImages ? <FromImages project={project} onClose={() => setFromImages(false)} onCreate={createMany} /> : null}
        {doc ? <FromDocument key={doc.kind} kind={doc.kind} project={project} initial={doc.file} onClose={() => setDoc(null)} onCreate={createMany} /> : null}
        {templates ? (
          <TemplateGallery
            onCancel={() => setTemplates(false)}
            onCreate={(t) => {
              setTemplates(false);
              void startProject(fromTemplate(t), `New project from the ${t.name} template`);
            }}
          />
        ) : null}
        {pending ? (
          <RetypeDialog
            change={pending}
            from={pending.from}
            onCancel={() => setPending(null)}
            onConfirm={() => {
              applyRetype(pending.cardId, pending.card.type);
              setPending(null);
            }}
          />
        ) : null}

        {exporting ? (
          <div className="modal">
            <div className="box">
              <h3>Exporting {exporting.what}…</h3>
              <progress value={exporting.what === 'web page' ? undefined : exporting.done} max={exporting.total} />
              {exporting.what === 'web page' ? null : (
                <p>
                  {exporting.done} / {exporting.total} {exporting.what === 'PNGs' ? 'files' : 'frames'}
                  {timeLeft(exporting)}
                </p>
              )}
              {exporting.slow ? (
                <div className="slownote" role="status">
                  <b>{exporting.slow} makes this export slower</b>
                  It can take longer than usual.
                </div>
              ) : null}
              {cancel ? (
                <div className="boxactions">
                  <button type="button" disabled={cancel.signal.aborted} onClick={() => { cancel.abort(); setExporting((e) => e && { ...e, left: undefined }); }}>
                    {cancel.signal.aborted ? 'Cancelling…' : 'Cancel export'}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}

/** A video or GIF export under this many frames a second, over this long, is slow. */
const SLOW_FPS = 10;
const SLOW_WINDOW = 3000;

/** An error's own words, without what the bridge to the main process puts in front. */
const why = (err: unknown): string => (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']*': (Error: )?/, '');

/** What follows the count while a video or a GIF is made. */
function timeLeft({ done, total, left }: { done: number; total: number; left?: number }): string {
  if (done >= total && total > 1) return ' · finishing the file…';
  if (left === undefined) return '';
  return left < 60_000 ? ' · less than a minute left' : ` · about ${Math.round(left / 60_000)} min left`;
}

/** The part of the deck the video is showing right now. */
function onScreen(preview: Preview, project: Project): Selection | null {
  const cards = shownCards(project);
  if (!cards.length || preview.cardCount !== cards.length) return null;
  const t = preview.time;
  // a card counts as on screen once it is most of the way in
  const lead = 0.45;
  if (!project.intro.hidden && t < preview.cardTimes(0)!.landing - lead) return { kind: 'intro' };
  if (!project.outro.hidden && t > preview.cardTimes(cards.length - 1)!.holdEnd + lead) return { kind: 'outro' };
  let i = 0;
  while (i + 1 < cards.length && preview.cardTimes(i + 1)!.landing - lead <= t) i++;
  return { kind: 'card', id: cards[i].id };
}

function Transport({
  preview,
  selectedIndex,
  onUserSeek,
  onToggle,
  grid,
  onGrid,
}: {
  preview: Preview;
  selectedIndex: number;
  onUserSeek: () => void;
  onToggle: () => void;
  grid: boolean;
  /** Absent where there is no grid to show. */
  onGrid?: () => void;
}): React.JSX.Element {
  useSyncExternalStore(preview.subscribe, () => preview.snapshot);
  const dur = preview.duration || 1;
  const times = selectedIndex >= 0 ? preview.cardTimes(selectedIndex) : null;
  const dive = selectedIndex >= 0 ? preview.diveOf(selectedIndex) : null;
  return (
    <div className="transport">
      <button
        className="icon"
        onClick={onToggle}
        title={preview.isPlaying ? 'Pause (Space)' : 'Play (Space)'}
        aria-label={preview.isPlaying ? 'Pause' : 'Play'}
      >
        {preview.isPlaying ? <PauseIcon /> : <PlayIcon />}
      </button>
      <button
        className="icon"
        disabled={!times}
        title="Replay the selected card"
        aria-label="Replay card"
        onClick={() => {
          if (!times) return;
          onUserSeek();
          preview.play(times.landing - 1.3, times.holdEnd);
        }}
      >
        <ReplayIcon />
      </button>
      <div className="scrub">
        <input
          type="range"
          min={0}
          max={1}
          step={0.0005}
          value={preview.time / dur}
          onChange={(e) => {
            onUserSeek();
            preview.pause();
            preview.seek(Number(e.target.value) * dur);
          }}
        />
        {dive ? (
          <div className="divemark" aria-hidden="true" style={{ left: `${(dive.start / dur) * 100}%`, width: `${((dive.end - dive.start) / dur) * 100}%` }}>
            <span>Dive</span>
          </div>
        ) : null}
      </div>
      <span className="time">
        {fmtTime(preview.time, preview.duration)} / {fmtTime(preview.duration, preview.duration)}
      </span>
      {onGrid && (
        <button className="icon" title={grid ? 'Back to the player (Esc)' : 'See all cards'} aria-label="All cards" aria-pressed={grid} onClick={onGrid}>
          <GridIcon />
        </button>
      )}
    </div>
  );
}
