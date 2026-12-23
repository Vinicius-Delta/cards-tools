import { useContext, useEffect, useState } from 'react';
import type { Project } from '../project/schema';
import { FieldContext } from './Fields';
import { cardFace, faceThumb } from './thumbs';

/**
 * A hidden card is not in the video, so the preview cannot show it. While it is picked, this covers
 * the stage with the card itself, so edits can still be seen.
 */
export function HiddenStill({ project, position }: { project: Project; position: number }): React.JSX.Element {
  const { urlOf } = useContext(FieldContext);
  const [url, setUrl] = useState('');
  useEffect(() => {
    let live = true;
    void faceThumb({ ...cardFace(project, project.cards[position].id, urlOf, position), width: 900 }).then((p) => live && setUrl(p.url));
    return () => {
      live = false;
    };
  }, [project, position, urlOf]);
  return (
    <div className="still">
      <span>Hidden from the video</span>
      {url ? <img src={url} alt="The hidden card" /> : null}
    </div>
  );
}
