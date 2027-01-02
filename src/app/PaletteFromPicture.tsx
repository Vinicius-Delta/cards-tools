/** "Colors from a picture": five theme colors out of one of the project's pictures, shown before they are used. */
import { useContext, useEffect, useState } from 'react';
import { isVideoName } from '../project/media';
import { applyColors, usedAssets, type Project, type ProjectCard } from '../project/schema';
import { deriveTheme } from '../project/theme';
import { FieldContext } from './Fields';
import type { Edit } from './Panels';
import { colorsOfPicture } from './picture-colors';

const nameOf = (asset: string): string => asset.slice('assets/'.length).replace(/-[0-9a-f]{8}(?=\.\w+$)/, '');

export function PaletteFromPicture({ project, card, edit }: { project: Project; card: ProjectCard | null; edit: Edit }): React.JSX.Element {
  const { urlOf } = useContext(FieldContext);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [found, setFound] = useState<{ of: string; colors: string[] | null } | null>(null);
  const pictures = [...usedAssets(project)].filter((a) => !isVideoName(a) && urlOf(a));
  // the picture of the card in hand is the likely one
  const own = card && ['cutout', 'image', 'front', 'compareAfter', 'compareBefore'].map((k) => String(card.data[k] ?? '')).find((a) => pictures.includes(a));
  const asset = picked && pictures.includes(picked) ? picked : (own ?? pictures[0]);
  const url = asset ? urlOf(asset) : undefined;

  useEffect(() => {
    if (!open || !url) return;
    let live = true;
    void colorsOfPicture(url)
      .catch(() => null)
      .then((colors) => live && setFound({ of: url, colors }));
    return () => {
      live = false;
    };
  }, [open, url]);

  const colors = found && found.of === url ? found.colors : undefined;
  const adjusted = colors ? deriveTheme(colors).adjusted.filter(Boolean).length : 0;
  return (
    <div className="frompicture">
      <button type="button" className="wide" aria-expanded={open} disabled={!pictures.length} title={pictures.length ? undefined : 'Add a picture to a card first'} onClick={() => setOpen((o) => !o)}>
        Colors from a picture…
      </button>
      {open && url ? (
        <div className="box">
          <b>From {nameOf(asset)}</b>
          <img src={url} alt="" />
          {pictures.length > 1 ? (
            <select aria-label="Picture" value={asset} onChange={(e) => setPicked(e.target.value)}>
              {pictures.map((a) => (
                <option key={a} value={a}>
                  {nameOf(a)}
                </option>
              ))}
            </select>
          ) : null}
          {colors ? (
            <>
              <div className="picked" role="img" aria-label={`Picked: ${colors.join(', ')}`}>
                {colors.map((c, i) => (
                  <i key={i} style={{ background: c }} />
                ))}
              </div>
              <small>
                Text on all five passes 4.5:1.
                {adjusted ? ` ${adjusted} ${adjusted === 1 ? 'shade is' : 'shades are'} adjusted to get there.` : ''}
              </small>
            </>
          ) : (
            <small>{colors === null ? 'No colors could be read from this picture.' : 'Reading the picture…'}</small>
          )}
          <div className="acts">
            <button
              type="button"
              className="primary"
              disabled={!colors}
              onClick={() => {
                edit((d) => {
                  applyColors(d, colors!);
                  delete d.themeId;
                });
                setOpen(false);
              }}
            >
              Use colors
            </button>
            <button type="button" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
