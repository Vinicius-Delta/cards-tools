/** The Content panel of a poster: its words, its picture and its two colors. */
import type { Field } from '../cards/types';
import { bandOf, type Project, type ProjectCard } from '../project/schema';
import { Fields, ImageField, type Meters } from './Fields';
import { CardColors } from './ThemeColors';

export function PosterFields({
  project,
  card,
  fields,
  data,
  meters,
  mut,
}: {
  project: Project;
  card: ProjectCard;
  fields: Field[];
  data: Record<string, unknown>;
  meters: Meters;
  mut: (fn: (c: ProjectCard) => void, key?: string) => void;
}): React.JSX.Element {
  const only = (...keys: string[]): Field[] => fields.filter((f) => keys.includes(f.key));
  const change = (key: string, v: unknown, k?: string): void => mut((c) => (c.data[key] = v), k);
  return (
    <section className="block poster">
      <h4>Poster</h4>
      <Fields fields={only('title')} data={data} onChange={change} meters={meters} />
      <div className="lettering">
        <Fields fields={only('lettering')} data={data} onChange={change} meters={meters} />
      </div>
      <Fields fields={only('tag', 'bottomLine')} data={data} onChange={change} meters={meters} />
      <h4 className="sec">Picture (transparent PNG)</h4>
      <ImageField value={String(data.image ?? '')} onChange={(v) => mut((c) => (c.data.image = v))} />
      <h4 className="sec">Top color</h4>
      <CardColors project={project} chosen={card.palette} onPick={(name) => mut((c) => (c.palette = name))} />
      <h4 className="sec">Bottom color</h4>
      <CardColors project={project} chosen={bandOf(project, card)} onPick={(name) => mut((c) => (c.data.bottomColor = name))} />
    </section>
  );
}
