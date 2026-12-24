/** What a card holds, block by block: edit, reorder, remove, and add from the insert list. */
import { useState } from 'react';
import { templateBlocks } from '../cards';
import { BLOCKS, BLOCK_ORDER, MAX_BLOCKS, canAddBlock, type BlockKind } from '../cards/blocks';
import type { ProjectCard } from '../project/schema';
import { Fields, type Meters } from './Fields';
import { BlockIcon, BlocksIcon, DotsIcon } from './icons';
import { Popover, usePopover } from './Popover';

/** The drag data type of a block, from the list or from its place in the card. */
const MIME = 'application/x-cards-block';

export function BlockEditor({
  card,
  data,
  mut,
  meters,
}: {
  /** The counters under the headline and the text. */
  meters?: Meters;
  card: ProjectCard;
  data: Record<string, unknown>;
  mut: (fn: (c: ProjectCard) => void, key?: string) => void;
}): React.JSX.Element {
  const blocks = card.blocks ?? templateBlocks(card.type) ?? [];
  const pop = usePopover();
  /** Where a dragged block would land: before the block at this position. */
  const [over, setOver] = useState<number | null>(null);
  const full = blocks.length >= MAX_BLOCKS;

  /** Puts `kind` at `at`: moves it if the card has it, else adds it with example content. */
  const place = (kind: BlockKind, at: number): void =>
    mut((c) => {
      const list = [...(c.blocks ?? templateBlocks(c.type) ?? [])];
      const from = list.indexOf(kind);
      if (from >= 0) {
        list.splice(from, 1);
        list.splice(from < at ? at - 1 : at, 0, kind);
      } else {
        if (!canAddBlock(list, kind)) return;
        list.splice(at, 0, kind);
        // content kept from before stays; only what the card never had starts as an example
        for (const [key, value] of Object.entries(BLOCKS[kind].defaults)) if (!(key in c.data)) c.data[key] = structuredClone(value);
      }
      c.blocks = list;
    });
  const move = (i: number, d: number): void => place(blocks[i], d < 0 ? i - 1 : i + 2);
  /** Hidden, not deleted: its content stays on the card. */
  const remove = (kind: BlockKind): void =>
    mut((c) => {
      c.blocks = (c.blocks ?? templateBlocks(c.type) ?? []).filter((k) => k !== kind);
    });

  const target = (at: number) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!e.dataTransfer.types.includes(MIME)) return;
      e.preventDefault();
      setOver(at);
    },
    onDragLeave: () => setOver(null),
    onDrop: (e: React.DragEvent) => {
      const kind = e.dataTransfer.getData(MIME) as BlockKind;
      if (!kind) return;
      e.preventDefault();
      setOver(null);
      pop.close(false);
      place(kind, at);
    },
  });
  const startDrag = (e: React.DragEvent, kind: BlockKind): void => {
    e.dataTransfer.setData(MIME, kind);
    e.dataTransfer.effectAllowed = 'copyMove';
  };

  return (
    <>
      {blocks.length === 0 ? (
        <div className={`blankcard ${over === 0 ? 'drop' : ''}`} {...target(0)}>
          <BlocksIcon />
          <b>This card is empty</b>
          <span>Add up to {MAX_BLOCKS} blocks.</span>
          <button type="button" className="primary" aria-haspopup="dialog" aria-expanded={pop.open?.id === 'insert'} onClick={(e) => pop.toggle('insert', e)}>
            + Add block
          </button>
        </div>
      ) : null}
      {blocks.map((kind, i) => (
        <section key={kind} className={`block mblock ${over === i ? 'drop' : ''}`} {...target(i)}>
          <div className="mhead">
            <span
              className="bgrip"
              draggable
              title="Drag to reorder"
              onDragStart={(e) => {
                startDrag(e, kind);
                const section = e.currentTarget.closest('section');
                if (section) e.dataTransfer.setDragImage(section, 12, 12);
              }}
              onDragEnd={() => setOver(null)}
            >
              <DotsIcon />
            </span>
            <h4>{BLOCKS[kind].label}</h4>
            <button type="button" title="Move up" aria-label={`Move ${BLOCKS[kind].label} up`} disabled={i === 0} onClick={() => move(i, -1)}>
              ↑
            </button>
            <button type="button" title="Move down" aria-label={`Move ${BLOCKS[kind].label} down`} disabled={i === blocks.length - 1} onClick={() => move(i, 1)}>
              ↓
            </button>
            <button
              type="button"
              title="Remove (its content is kept)"
              aria-label={`Remove ${BLOCKS[kind].label}`}
              onClick={() => remove(kind)}
            >
              ✕
            </button>
          </div>
          <Fields fields={BLOCKS[kind].fields} data={data} onChange={(key, v, k) => mut((c) => (c.data[key] = v), k)} meters={kind === 'title' || kind === 'text' ? meters : undefined} />
        </section>
      ))}

      {blocks.length > 0 ? (
        <div className={`madd ${over === blocks.length ? 'drop' : ''}`} {...target(blocks.length)}>
          <button type="button" className="add" disabled={full} aria-haspopup="dialog" aria-expanded={pop.open?.id === 'insert'} onClick={(e) => pop.toggle('insert', e)}>
            + Add block
          </button>
          {full ? (
            <small className="hint">
              {blocks.length} of {MAX_BLOCKS} blocks. Remove one to add another.
            </small>
          ) : null}
        </div>
      ) : null}
      {pop.open && !full ? (
        <Popover anchor={pop.open.anchor} label="Blocks" className="insert" focus={pop.open.focus} onClose={pop.close}>
          {BLOCK_ORDER.map((kind) => {
            const can = canAddBlock(blocks, kind);
            return (
              <button
                key={kind}
                type="button"
                className="irow"
                disabled={!can}
                draggable={can}
                onDragStart={(e) => startDrag(e, kind)}
                onDragEnd={() => setOver(null)}
                onClick={() => {
                  pop.close(true);
                  place(kind, blocks.length);
                }}
              >
                <BlockIcon kind={kind} />
                <span>{BLOCKS[kind].label}</span>
                {blocks.includes(kind) ? <em>added</em> : null}
                <DotsIcon />
              </button>
            );
          })}
          <small>Click or drag into the card. Only one of Image, Before & after, Device, Badge or Board.</small>
        </Popover>
      ) : null}
    </>
  );
}
