import { getCardType } from '../cards';
import type { Retype } from '../project/retype';

/** Asks before a type change hides something. Cancel has the focus, so Enter is the safe answer. */
export function RetypeDialog({
  change,
  from,
  onCancel,
  onConfirm,
}: {
  change: Retype;
  from: string;
  onCancel: () => void;
  onConfirm: () => void;
}): React.JSX.Element {
  const to = getCardType(change.card.type).label;
  const was = getCardType(from).label;
  return (
    <div className="modal" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div
        className="box confirm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="retype-title"
        aria-describedby="retype-body"
        onKeyDown={(e) => {
          // keep Tab inside the dialog
          if (e.key !== 'Tab') return;
          const buttons = [...e.currentTarget.querySelectorAll('button')];
          const next = buttons[(buttons.indexOf(document.activeElement as HTMLButtonElement) + 1) % buttons.length];
          e.preventDefault();
          next?.focus();
        }}
      >
        <h3 id="retype-title">Change this card to {to}?</h3>
        <div id="retype-body">
          <p>{to} does not show this content, so it will be hidden:</p>
          <ul>
            {change.hidden.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
          <p>Nothing is deleted. Change back to {was} to see it again.</p>
          {change.examples.length ? <small>Starts with example content: {change.examples.join(', ')}.</small> : null}
        </div>
        <div className="buttons">
          <button autoFocus onClick={onCancel}>
            Cancel
          </button>
          <button className="primary" onClick={onConfirm}>
            Change to {to}
          </button>
        </div>
      </div>
    </div>
  );
}
