import React, { useState } from 'react';
import { TUNE_KNOBS, tuneOf, type Tune } from '../cards/collectible/foil-tune';

/**
 * TEMPORARY: sliders to find the foil's right values (see cards/collectible/foil-tune.ts). Intensity
 * shows, the rest fold under "Fine-tune". Only what differs from the base is stored in the card.
 */
export function FoilTune({ value, onChange }: { value: unknown; onChange: (v: Record<string, number> | undefined, key?: string) => void }): React.JSX.Element {
  const [copied, setCopied] = useState('');
  const tune = tuneOf(value);
  const stored = (t: Tune): Record<string, number> | undefined => {
    const changed = TUNE_KNOBS.filter((k) => t[k.key] !== k.base).map((k) => [k.key, t[k.key]] as const);
    return changed.length ? Object.fromEntries(changed) : undefined;
  };
  const text = `Foil: ${TUNE_KNOBS.map((k) => `${k.label} ${tune[k.key]}${k.unit}`).join(', ')}`;
  const slider = (k: (typeof TUNE_KNOBS)[number]): React.JSX.Element => (
    <label className="knob" key={k.key}>
      <span>{k.label}</span>
      <input
        type="range"
        data-field={`foil-${k.key}`}
        min={k.min}
        max={k.max}
        step={k.step}
        value={tune[k.key]}
        onChange={(e) => onChange(stored({ ...tune, [k.key]: Number(e.target.value) }), `foil-${k.key}`)}
      />
      <small>{`${tune[k.key]}${k.unit}`}</small>
    </label>
  );
  return (
    <div className="foiltune">
      {slider(TUNE_KNOBS[0])}
      <details>
        <summary>Fine-tune</summary>
        {TUNE_KNOBS.slice(1).map(slider)}
        <div className="knobactions">
          <button onClick={() => onChange(undefined)} disabled={!stored(tune)}>Reset</button>
          <button onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(text))}>{copied === text ? 'Copied' : 'Copy values'}</button>
        </div>
      </details>
    </div>
  );
}
