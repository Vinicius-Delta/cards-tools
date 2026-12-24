import { useRef } from 'react';

/** The deck's name in the top bar: reads as a label, edits in place. Enter keeps it, Esc puts it back. */
export function DeckName<T>({ value, snapshot, onChange, onRevert }: { value: string; snapshot: T; onChange: (v: string) => void; onRevert: (before: T) => void }): React.JSX.Element {
  const before = useRef(snapshot);
  return (
    <input
      type="text"
      className="deckname"
      aria-label="Deck name"
      title={value}
      placeholder="Untitled project"
      spellCheck={false}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onFocus={(e) => {
        before.current = snapshot;
        e.target.select();
      }}
      // the click that focuses must not undo the selection
      onMouseUp={(e) => e.preventDefault()}
      onBlur={(e) => (e.target.scrollLeft = 0)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') onRevert(before.current);
        e.currentTarget.blur();
      }}
    />
  );
}
