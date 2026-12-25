/** The closing's fields: its points for a "Recap", its words, and for a "Contact" the name and the code. */
import { pointWords, recapPoints, shownCards, type Project, type ProjectPoint } from '../project/schema';
import { Text } from './Inspector';
import { cardSummary, type Edit } from './Panels';

/** The points of a "Recap", up to three: the card each comes from, and its words. */
export function RecapFields({ project, edit }: { project: Project; edit: Edit }): React.JSX.Element {
  const cards = shownCards(project);
  const saved = recapPoints(project);
  const points = [0, 1, 2].map((i) => saved[i] ?? { card: '', text: '' });
  const set = (i: number, change: Partial<ProjectPoint>, key?: string): void =>
    edit((d) => (d.outro.points = points.map((p, j) => (j === i ? { ...p, ...change } : { ...p }))), key);
  return (
    <div className="points">
      {points.map((point, i) => (
        <div className="point" key={i}>
          <span aria-hidden="true">{i + 1}</span>
          <select
            aria-label={`Card of point ${i + 1}`}
            value={cards.some((c) => c.id === point.card) ? point.card : ''}
            onChange={(e) => {
              const card = cards.find((c) => c.id === e.target.value);
              // a point with no words yet takes its card's
              set(i, { card: card?.id ?? '', text: point.text || (card ? pointWords(project, card) : '') });
            }}
          >
            <option value="">No card</option>
            {cards.map((c, n) => (
              <option key={c.id} value={c.id}>
                Card {n + 1} · {cardSummary(c)}
              </option>
            ))}
          </select>
          <input type="text" aria-label={`Words of point ${i + 1}`} value={point.text} onChange={(e) => set(i, { text: e.target.value }, `point${i}`)} />
        </div>
      ))}
      <small>With fewer than two points, the grid shows.</small>
    </div>
  );
}

export function ClosingFields({ project, edit }: { project: Project; edit: Edit }): React.JSX.Element {
  const { outro } = project;
  const contact = outro.template === 'contact';
  return (
    <>
      <Text label="Headline" multiline value={outro.headline} onChange={(v) => edit((d) => (d.outro.headline = v), 'oheadline')} />
      <Text label="Lead line" value={outro.lead} onChange={(v) => edit((d) => (d.outro.lead = v), 'olead')} />
      {contact && <Text label="Name" value={outro.name ?? ''} onChange={(v) => edit((d) => (d.outro.name = v), 'oname')} />}
      <Text label="Link / URL" value={outro.url} onChange={(v) => edit((d) => (d.outro.url = v), 'ourl')} />
      {contact && (
        <label className="check">
          <input type="checkbox" checked={outro.qr !== false} onChange={(e) => edit((d) => (d.outro.qr = e.target.checked ? undefined : false))} />
          <span>QR code for the link</span>
        </label>
      )}
      <label className="row">
        <span>Final hold (s)</span>
        <input
          type="number"
          min={0}
          step={0.1}
          value={outro.hold}
          onChange={(e) => {
            const n = e.target.valueAsNumber;
            if (Number.isFinite(n)) edit((d) => (d.outro.hold = Math.max(0, n)), 'ohold');
          }}
        />
      </label>
    </>
  );
}
