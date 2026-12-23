/** Line icons, drawn in the current text color. */
const Icon = ({ d, size = 18 }: { d: string; size?: number }): React.JSX.Element => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

export const UndoIcon = (): React.JSX.Element => <Icon d="M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12h-2" />;
export const RedoIcon = (): React.JSX.Element => <Icon d="m15 5 5 5-5 5M20 10H10a6 6 0 0 0 0 12h2" />;
const EYE = 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM14.8 12a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 0 1 5.6 0z';
export const EyeIcon = ({ off }: { off?: boolean }): React.JSX.Element => <Icon d={off ? `${EYE}M4.5 4.5l15 15` : EYE} />;
export const EyedropperIcon = (): React.JSX.Element => <Icon size={16} d="m13.5 6.5 4 4M16 3.8a2.3 2.3 0 0 1 3.3 0l.9.9a2.3 2.3 0 0 1 0 3.3l-2.7 2.7-4.2-4.2zM14 8l-8.5 8.5L4 20l3.5-1.5L16 10" />;
export const ContentIcon = (): React.JSX.Element => <Icon size={20} d="M5 6h14M5 10.5h14M5 15h14M5 19.5h8" />;
export const DesignIcon = (): React.JSX.Element => (
  <Icon size={20} d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-1 1.6-2.1-.5-1.3.3-2.4 1.7-2.4h2.1c1.9 0 3.1-1.3 3.1-3.3C20.5 7.3 16.7 3.5 12 3.5zM7.6 11.5h.01M10.5 7.8h.01M14.8 8h.01" />
);
export const ExportIcon = (): React.JSX.Element => <Icon size={20} d="M12 15V4M7.8 8 12 3.8 16.2 8M5 14v5.5h14V14" />;
