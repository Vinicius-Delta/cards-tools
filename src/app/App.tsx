import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { getCardType } from '../cards';
import { FORMAT_SIZE } from '../engine/types';
import { DEMO_PROJECT } from '../demo/demo-deck';
import { AssetStore } from '../project/assets';
import { retype, type Retype } from '../project/retype';
import { blankProject, newCard, parseProject, toDeckSpec, uid, usedAssets, type Project } from '../project/schema';
import { RetypeDialog } from './RetypeDialog';
import { FieldContext } from './Fields';
import { CardInspector, ClosingInspector, DeckInspector, DeckList, OpeningInspector, ThemeInspector, type Selection } from './Panels';
import { Preview } from './preview';
import { useHistory } from './history';

interface Status {
  text: string;
  kind: 'info' | 'error';
}

const hasApi = typeof window.api !== 'undefined';
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project';
const fmtTime = (t: number): string => `${t.toFixed(2)} s`;

/** `focusCard` values for the two ends of the deck (card ids never start with "@"). */
const OPENING = '@opening';
const CLOSING = '@closing';
/** Where the opening's text is fully in. */
const OPENING_AT = 1.2;

export function App(): React.JSX.Element {
  const hist = useHistory<Project>(() => structuredClone(DEMO_PROJECT));
  const project = hist.value;
  const assets = useRef(new AssetStore()).current;
  const [dir, setDir] = useState<string | null>(null);
  const [saved, setSaved] = useState<Project>(project);
  const [selection, setSelection] = useState<Selection>({ kind: 'deck' });
  const [status, setStatus] = useState<Status | null>(null);
  const [exporting, setExporting] = useState<{ done: number; total: number } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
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

  // ---- preview lifecycle ----------------------------------------------------------------------
  useEffect(() => {
    if (!canvasRef.current || !stageRef.current) return;
    const p = new Preview(canvasRef.current, stageRef.current);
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
        p.seek(OPENING_AT);
        return;
      }
      const i = id === OPENING ? 0 : projectRef.current.cards.findIndex((c) => c.id === id);
      const t = p.cardTimes(i);
      if (t) p.seek(t.revealed);
    },
    [],
  );

  // Rebuild the 3D deck shortly after the project stops changing.
  useEffect(() => {
    if (!preview) return;
    if (project.cards.length === 0) {
      preview.clear();
      return;
    }
    const handle = window.setTimeout(() => {
      preview
        .setDeck(toDeckSpec(project, (a) => assets.urlOf(a)))
        .then(() => {
          showFocusedCard(preview);
          setStatus((s) => (s?.kind === 'error' ? null : s));
        })
        .catch((err: unknown) => say(`Preview: ${err instanceof Error ? err.message : String(err)}`, 'error'));
    }, 140);
    return () => window.clearTimeout(handle);
  }, [preview, project, assets, say, showFocusedCard]);

  useEffect(() => {
    preview?.setFormat(project.format);
  }, [preview, project.format]);

  // ---- project actions ------------------------------------------------------------------------
  const edit = hist.edit;

  const select = useCallback(
    (s: Selection) => {
      setSelection(s);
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

  const addCard = (typeId: string): void => {
    const card = newCard(project, typeId);
    const at =
      selection.kind === 'card' ? project.cards.findIndex((c) => c.id === selection.id) + 1 : selection.kind === 'intro' ? 0 : project.cards.length;
    edit((d) => {
      d.cards.splice(at, 0, card);
    });
    select({ kind: 'card', id: card.id });
  };

  const selectedIndex = selection.kind === 'card' ? project.cards.findIndex((c) => c.id === selection.id) : -1;
  const shown: Selection = selection.kind === 'card' && selectedIndex < 0 ? { kind: 'deck' } : selection;

  const duplicateCard = (): void => {
    if (selectedIndex < 0) return;
    const copy = { ...structuredClone(project.cards[selectedIndex]), id: uid() };
    edit((d) => {
      d.cards.splice(selectedIndex + 1, 0, copy);
    });
    select({ kind: 'card', id: copy.id });
  };

  const applyRetype = (cardId: string, typeId: string): void => {
    edit((d) => {
      const i = d.cards.findIndex((c) => c.id === cardId);
      if (i >= 0) d.cards[i] = retype(d.cards[i], typeId).card;
    });
  };

  const changeType = (typeId: string): void => {
    if (selectedIndex < 0) return;
    const c = project.cards[selectedIndex];
    const r = retype(c, typeId);
    if (r.hidden.length) setPending({ ...r, cardId: c.id, from: c.type });
    else applyRetype(c.id, typeId);
  };

  const deleteCard = (): void => {
    if (selectedIndex < 0) return;
    const c = project.cards[selectedIndex];
    if (!window.confirm(`Delete card ${selectedIndex + 1} (${getCardType(c.type).label})?`)) return;
    const neighbour = project.cards[selectedIndex + 1] ?? project.cards[selectedIndex - 1];
    edit((d) => {
      d.cards.splice(selectedIndex, 1);
    });
    focusCard.current = neighbour?.id ?? null;
    setSelection(neighbour ? { kind: 'card', id: neighbour.id } : { kind: 'deck' });
  };

  const moveCard = (delta: number): void => {
    const j = selectedIndex + delta;
    if (selectedIndex < 0 || j < 0 || j >= project.cards.length) return;
    edit((d) => {
      const [m] = d.cards.splice(selectedIndex, 1);
      d.cards.splice(j, 0, m);
    });
  };

  const confirmDiscard = (): boolean => !dirty || window.confirm('Discard unsaved changes?');

  const loadProject = (p: Project, at: string | null): void => {
    focusCard.current = null;
    hist.replace(p);
    setSaved(p);
    setDir(at);
    setSelection({ kind: 'deck' });
    preview?.seek(0);
    preview?.pause();
  };

  const newProject = (): void => {
    if (!confirmDiscard()) return;
    assets.clear();
    loadProject(blankProject(), null);
    say('New project');
  };

  const openProject = async (at: string | null = null): Promise<void> => {
    if (!hasApi || (at === null && !confirmDiscard())) return;
    try {
      const r = await window.api.openProject(at);
      if (!r) return;
      const p = parseProject(JSON.parse(r.json));
      assets.clear();
      for (const [name, bytes] of Object.entries(r.assets)) assets.load(name, bytes);
      loadProject(p, r.dir);
      say(`Opened ${r.dir}`);
    } catch (err) {
      say(`Could not open project: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const saveProject = async (saveAs = false): Promise<void> => {
    if (!hasApi) return;
    try {
      if (saveAs) assets.markAllUnsaved();
      const p = projectRef.current;
      const written = assets.unsaved(usedAssets(p));
      const r = await window.api.saveProject({
        dir,
        saveAs,
        name: p.name,
        json: JSON.stringify(p, null, 2),
        assets: written,
      });
      if (!r) return;
      assets.markSaved(Object.keys(written));
      setDir(r.dir);
      setSaved(p);
      say(`Saved to ${r.dir}`);
    } catch (err) {
      say(`Save failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    }
  };

  const exportVideo = async (): Promise<void> => {
    if (!hasApi || !preview) return;
    const { width, height } = FORMAT_SIZE[project.format];
    const out = await window.api.pickExportPath(`${slug(project.name)}-${project.format.replace(':', 'x')}.mp4`);
    if (!out) return;
    setExporting({ done: 0, total: 1 });
    try {
      await preview.setDeck(toDeckSpec(projectRef.current, (x) => assets.urlOf(x)));
      const res = await preview.exportMp4({ out, width, height, fps: 30 }, (done, total) => setExporting({ done, total }));
      say(`Exported ${res.frames} frames to ${out}`);
    } catch (err) {
      say(`Export failed: ${err instanceof Error ? err.message : String(err)}`, 'error');
    } finally {
      setExporting(null);
    }
  };

  // Open the last project on start (desktop app only).
  useEffect(() => {
    if (!hasApi) return;
    void (async () => {
      const args = await window.api.args();
      const d = args.project ?? (await window.api.lastProject());
      if (d) await openProject(d);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  useEffect(() => {
    const fn = (e: BeforeUnloadEvent): void => {
      if (!dirtyRef.current) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', fn);
    return () => window.removeEventListener('beforeunload', fn);
  }, []);

  // ---- keyboard -------------------------------------------------------------------------------
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => undefined);
  keyHandler.current = (e: KeyboardEvent) => {
    if (pending) {
      // the dialog is modal: no shortcuts behind it
      if (e.key === 'Escape') setPending(null);
      else if (e.ctrlKey || e.metaKey) e.preventDefault();
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const typing = e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    const onButton = e.target instanceof HTMLElement && e.target.tagName === 'BUTTON';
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
    } else if (!typing && !onButton && !mod && e.key === ' ') {
      e.preventDefault();
      focusCard.current = null;
      preview?.toggle();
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
      addImage: async (file: File) => assets.addFile(file),
    }),
    [assets],
  );

  const selectedCard = selectedIndex >= 0 ? project.cards[selectedIndex] : null;

  return (
    <FieldContext.Provider value={fieldCtx}>
      <div className="app">
        <header className="topbar">
          <div className="title">
            <b>cards</b>
            <span className="projname">
              {project.name}
              {dirty ? <i title="Unsaved changes"> ●</i> : null}
            </span>
          </div>
          <div className="actions">
            <button onClick={newProject}>New</button>
            <button onClick={() => void openProject()} disabled={!hasApi} title={hasApi ? 'Open a project folder (Ctrl+O)' : 'Needs the desktop app'}>
              Open…
            </button>
            <button onClick={() => void saveProject(false)} disabled={!hasApi} title={hasApi ? 'Save (Ctrl+S)' : 'Needs the desktop app'}>
              Save
            </button>
            <button onClick={() => void saveProject(true)} disabled={!hasApi} title="Save into a new folder (Ctrl+Shift+S)">
              Save as…
            </button>
            <span className="sep" />
            <button onClick={hist.undo} disabled={!hist.canUndo} title="Undo (Ctrl+Z)">
              Undo
            </button>
            <button onClick={hist.redo} disabled={!hist.canRedo} title="Redo (Ctrl+Shift+Z)">
              Redo
            </button>
          </div>
          <div className={`status ${status?.kind ?? ''}`} title={status?.text}>
            {status?.text ?? (dir ? dir : 'Unsaved project')}
          </div>
          <button className="primary" onClick={() => void exportVideo()} disabled={!hasApi || !preview || !!exporting || project.cards.length === 0} title={hasApi ? 'Render to MP4' : 'Export needs the desktop app'}>
            Export MP4
          </button>
        </header>

        <aside className="left">
          <DeckList project={project} selection={shown} onSelect={select} edit={edit} addCard={addCard} />
        </aside>

        <main className="center">
          <div className="stage" ref={stageRef}>
            <canvas ref={canvasRef} />
            {project.cards.length === 0 ? <div className="empty">No cards yet.<br />Use “+ Add card…” on the left.</div> : null}
          </div>
          {preview ? (
            <Transport
              preview={preview}
              project={project}
              selectedIndex={selectedIndex}
              onFormat={(f) => edit((d) => (d.format = f))}
              onUserSeek={() => (focusCard.current = null)}
            />
          ) : null}
        </main>

        <aside className="right">
          {shown.kind === 'deck' ? <DeckInspector project={project} edit={edit} /> : null}
          {shown.kind === 'theme' ? <ThemeInspector project={project} edit={edit} /> : null}
          {shown.kind === 'intro' ? <OpeningInspector project={project} edit={edit} /> : null}
          {shown.kind === 'outro' ? <ClosingInspector project={project} edit={edit} /> : null}
          {shown.kind === 'card' && selectedCard ? (
            <CardInspector
              key={selectedCard.id}
              project={project}
              card={selectedCard}
              index={selectedIndex}
              edit={edit}
              onDuplicate={duplicateCard}
              onDelete={deleteCard}
              onMove={moveCard}
              onRetype={changeType}
            />
          ) : null}
        </aside>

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
              <h3>Exporting MP4…</h3>
              <progress value={exporting.done} max={exporting.total} />
              <p>
                {exporting.done} / {exporting.total} frames
              </p>
            </div>
          </div>
        ) : null}
      </div>
    </FieldContext.Provider>
  );
}

function Transport({
  preview,
  project,
  selectedIndex,
  onFormat,
  onUserSeek,
}: {
  preview: Preview;
  project: Project;
  selectedIndex: number;
  onFormat: (f: Project['format']) => void;
  onUserSeek: () => void;
}): React.JSX.Element {
  useSyncExternalStore(preview.subscribe, () => preview.snapshot);
  const dur = preview.duration || 1;
  const times = selectedIndex >= 0 ? preview.cardTimes(selectedIndex) : null;
  return (
    <div className="transport">
      <button
        onClick={() => {
          onUserSeek();
          preview.toggle();
        }}
        title="Play / pause (Space)"
      >
        {preview.isPlaying ? 'Pause' : 'Play'}
      </button>
      <button
        disabled={!times}
        title="Play the selected card's arrival and reveal"
        onClick={() => {
          if (!times) return;
          onUserSeek();
          preview.play(times.landing - 1.3, times.holdEnd);
        }}
      >
        Replay card
      </button>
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
      <span className="time">
        {fmtTime(preview.time)} / {fmtTime(preview.duration)}
      </span>
      <select value={project.format} onChange={(e) => onFormat(e.target.value as Project['format'])}>
        <option value="9:16">9:16</option>
        <option value="16:9">16:9</option>
      </select>
    </div>
  );
}
