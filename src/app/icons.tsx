/** Line icons, drawn in the current text color. */
import type { BlockKind } from '../cards/blocks';
const Icon = ({ d, size = 18 }: { d: string; size?: number }): React.JSX.Element => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export const UndoIcon = (): React.JSX.Element => <Icon d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-2" />;
export const RedoIcon = (): React.JSX.Element => <Icon d="m15 5 5 5-5 5M20 10H10a6 6 0 0 0 0 12h2" />;
const EYE = 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM14.8 12a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 0 1 5.6 0z';
export const TrashIcon = (): React.JSX.Element => <Icon size={15} d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 10.5v5.5M14 10.5v5.5" />;
export const EyeIcon = ({ off }: { off?: boolean }): React.JSX.Element => <Icon d={off ? `${EYE}M4.5 4.5l15 15` : EYE} />;
export const FolderIcon = (): React.JSX.Element => <Icon size={15} d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" />;
export const GridIcon = (): React.JSX.Element => <Icon d="M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z" />;
export const EyedropperIcon = (): React.JSX.Element => <Icon size={16} d="m13.5 6.5 4 4M16 3.8a2.3 2.3 0 0 1 3.3 0l.9.9a2.3 2.3 0 0 1 0 3.3l-2.7 2.7-4.2-4.2zM14 8l-8.5 8.5L4 20l3.5-1.5L16 10" />;
export const ContentIcon = (): React.JSX.Element => <Icon size={20} d="M5 6h14M5 10.5h14M5 15h14M5 19.5h8" />;
export const DesignIcon = (): React.JSX.Element => (
  <Icon size={20} d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-1 1.6-2.1-.5-1.3.3-2.4 1.7-2.4h2.1c1.9 0 3.1-1.3 3.1-3.3C20.5 7.3 16.7 3.5 12 3.5zM7.6 11.5h.01M10.5 7.8h.01M14.8 8h.01" />
);
export const ExportIcon = (): React.JSX.Element => <Icon size={20} d="M12 15V4M7.8 8 12 3.8 16.2 8M5 14v5.5h14V14" />;

const BLOCK_PATHS: Record<BlockKind, string> = {
  title: 'M5 6V4h14v2M12 4v16M9 20h6',
  text: 'M4 6h16M4 12h16M4 18h10',
  stat: 'M9 4 7 20M17 4l-2 16M4 9h17M3 15h17',
  chart: 'M3 20h18M4 20v-9h4v9M10 20V4h4v16M16 20v-6h4v6',
  chips: 'M6 4h4a3 3 0 0 1 0 6H6a3 3 0 0 1 0-6zM17 4h1a3 3 0 0 1 0 6h-1a3 3 0 0 1 0-6zM6 14h1a3 3 0 0 1 0 6H6a3 3 0 0 1 0-6zM15 14h3a3 3 0 0 1 0 6h-3a3 3 0 0 1 0-6z',
  icongrid: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
  checklist: 'm3 6 2 2 3-3M3 17l2 2 3-3M12 6h9M12 17h9',
  image: 'M5.5 4h13A2.5 2.5 0 0 1 21 6.5v11a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-11A2.5 2.5 0 0 1 5.5 4zM8.5 8a1.6 1.6 0 1 1 0 3.2 1.6 1.6 0 0 1 0-3.2zM4 18l5-5 4 4 3-3 5 5',
  compare: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM12 4v16M8.5 9.5 6 12l2.5 2.5M15.5 9.5 18 12l-2.5 2.5',
  device: 'M9.5 2h5A2.5 2.5 0 0 1 17 4.500v15a2.500 2.500 0 0 1-2.500 2.500h-5A2.500 2.500 0 0 1 7 19.500v-15A2.500 2.500 0 0 1 9.500 2zM11 18.500h2',
  badge: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 7.500a4.500 4.500 0 1 1 0 9 4.500 4.500 0 0 1 0-9z',
  board: 'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 12h18M9 4v16M15 4v16',
};
export const BlockIcon = ({ kind }: { kind: BlockKind }): React.JSX.Element => <Icon size={17} d={BLOCK_PATHS[kind]} />;

/** Six dots: something that can be dragged. */
export const DotsIcon = (): React.JSX.Element => (
  <svg className="dots" viewBox="0 0 10 16" width={10} height={16} aria-hidden="true">
    {[3, 8, 13].map((y) => (
      <g key={y}>
        <circle cx="2.5" cy={y} r="1.4" />
        <circle cx="7.5" cy={y} r="1.4" />
      </g>
    ))}
  </svg>
);

export const PlayIcon = (): React.JSX.Element => (
  <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor" aria-hidden="true">
    <path d="M7 4.6v14.8c0 .8.9 1.3 1.6.9l11.3-7.4c.6-.4.6-1.4 0-1.8L8.600 3.700c-.7-.4-1.6.1-1.6.9z" />
  </svg>
);
export const PauseIcon = (): React.JSX.Element => (
  <svg viewBox="0 0 24 24" width={18} height={18} fill="currentColor" aria-hidden="true">
    <rect x="6" y="4.5" width="4.2" height="15" rx="1.2" />
    <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2" />
  </svg>
);
export const ReplayIcon = (): React.JSX.Element => <Icon d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9M4.5 4v5h5" />;

/** A check in a circle, drawn as it appears: something was saved. */
export const DoneCheck = (): React.JSX.Element => (
  <svg className="saved" width={22} height={22} viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" pathLength="100" transform="rotate(-90 12 12)" />
    <path d="M7.5 12.4l3.1 3.1 6-6.6" pathLength="100" />
  </svg>
);

/** Three blocks with nothing in them, for a blank card. */
export function BlocksIcon(): React.JSX.Element {
  return (
    <svg width="64" height="24" viewBox="0 0 64 24" fill="currentColor" aria-hidden="true">
      <rect x="8" y="0" width="48" height="4" rx="2" />
      <rect x="0" y="10" width="64" height="4" rx="2" />
      <rect x="16" y="20" width="32" height="4" rx="2" />
    </svg>
  );
}

export const PlusIcon = (): React.JSX.Element => <Icon size={16} d="M12 5v14M5 12h14" />;
export const CopyIcon = (): React.JSX.Element => <Icon size={16} d="M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />;
export const CutIcon = (): React.JSX.Element => <Icon size={16} d="M6.5 4.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM6.5 14.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM20 5 8.5 15.5M20 19 8.500 8.500" />;
export const PasteIcon = (): React.JSX.Element => <Icon size={16} d="M9 5H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M10 3h4a1 1 0 0 1 1 1v2H9V4a1 1 0 0 1 1-1z" />;
export const ChevronIcon = (): React.JSX.Element => <Icon size={14} d="m9 5 7 7-7 7" />;
