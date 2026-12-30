/**
 * The deck's header and footer, in Design: three fields whose counters show while one is typed in,
 * and stay while its text is too long.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Project } from '../project/schema';
import { LineInput, Section } from './Fields';
import { chromeCut, chromeLimit, type ChromeKey } from './limits';
import type { Edit } from './Panels';

const FIELDS: { key: ChromeKey; label: string; spoken: string; placeholder?: string; cut: string }[] = [
  { key: 'brand', label: 'Name', spoken: 'Header name', cut: 'Too long: Card only pictures cut the name' },
  { key: 'suffix', label: 'Suffix', spoken: 'Header suffix', cut: 'Too long for the video header' },
  { key: 'footer', label: 'Footer', spoken: 'Card footer', placeholder: 'No footer', cut: 'Too long: the card cuts the end' },
];

export function HeaderFooter({
  project,
  edit,
  wanted,
  onWanted,
  onEditing,
}: {
  project: Project;
  edit: Edit;
  /** A field asked for from elsewhere; `all` to type over what it has. */
  wanted: { key: ChromeKey; all?: boolean } | null;
  onWanted: () => void;
  /** The field the keyboard is in, so that the preview can point at its words. */
  onEditing: (key: ChromeKey | null) => void;
}): React.JSX.Element {
  const meters = useChromeMeters(project);

  useEffect(() => {
    if (!wanted) return;
    const field = document.querySelector<HTMLTextAreaElement>(`textarea[name="${wanted.key}"]`);
    if (field) {
      field.focus();
      field.setSelectionRange(wanted.all ? 0 : field.value.length, field.value.length);
      field.scrollIntoView({ block: 'nearest' });
    }
    onWanted();
  }, [wanted, onWanted]);

  // leaving the tab leaves the field
  useEffect(() => () => onEditing(null), [onEditing]);

  return (
    <Section title="Header and footer">
      {FIELDS.map(({ key, label, spoken, placeholder, cut }) => {
        const m = meters[key];
        const note = m.cut ? cut : m.length > m.limit ? 'Above the safe length' : '';
        return (
          <div key={key} className={`chromefield ${m.cut ? 'cut' : note ? 'over' : ''}`}>
            <label className="row">
              <span>{label}</span>
              <span className="chromebox">
                <LineInput
                  name={key}
                  label={spoken}
                  value={project.header[key]}
                  placeholder={placeholder}
                  onChange={(v) => edit((d) => (d.header[key] = v), key)}
                  onFocus={() => onEditing(key)}
                  onBlur={() => onEditing(null)}
                />
                <b>
                  {m.length} / {m.limit}
                </b>
              </span>
            </label>
            {note ? (
              <small className="chromenote" role="status">
                {note}
              </small>
            ) : null}
          </div>
        );
      })}
    </Section>
  );
}

/** The counters of the deck's header and footer: what is typed, what is safe and what is cut. */
function useChromeMeters(project: Project): Record<ChromeKey, { length: number; limit: number; cut: boolean }> {
  // text is measured with the deck's fonts, so it is measured again once they arrive
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    const again = (): void => setEpoch((n) => n + 1);
    document.fonts.addEventListener('loadingdone', again);
    return () => document.fonts.removeEventListener('loadingdone', again);
  }, []);
  const { brand, suffix, footer } = project.header;
  return useMemo(() => {
    const meter = (key: ChromeKey) => ({ length: [...project.header[key]].length, limit: chromeLimit(project, key), cut: !!chromeCut(project, key, project.header[key]) });
    return { brand: meter('brand'), suffix: meter('suffix'), footer: meter('footer') };
    // only the header, the fonts and the format change the measures
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand, suffix, footer, project.fonts, project.format, epoch]);
}
