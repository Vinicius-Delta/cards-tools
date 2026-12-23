import { useRef, useState } from 'react';

/** What the app can keep as a picture (see project/assets.ts). */
const PICTURE = /\.(png|jpe?g|webp|gif|svg|avif)$/i;

/**
 * An area that takes picture files, dropped on it or picked with its button. `children` replaces
 * the invitation (a filled field shows its picture there) and gets the picker.
 */
export function DropZone({
  title,
  hint,
  multiple,
  onFiles,
  children,
}: {
  title: string;
  hint: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  children?: (choose: () => void) => React.ReactNode;
}): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [wrong, setWrong] = useState(false);
  const take = (list: FileList): void => {
    const files = [...list].filter((f) => PICTURE.test(f.name));
    setWrong(list.length > 0 && !files.length);
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };
  // only files: the rows and blocks that are dragged to reorder pass through
  const hover = (e: React.DragEvent): void => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    setOver(true);
  };
  const choose = (): void => input.current?.click();

  return (
    <div
      className={`dropzone ${over ? 'over' : ''} ${children ? 'filled' : ''}`}
      onDragEnter={hover}
      onDragOver={hover}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer.files);
      }}
    >
      {children ? (
        children(choose)
      ) : (
        <>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
            <circle cx="9" cy="9.5" r="1.6" />
            <path d="m4.5 17 5-5 3.5 3.5 2.5-2.5 4 4" />
          </svg>
          <b>{over ? (multiple ? 'Release to add them' : 'Release to add it') : title}</b>
          <small>{hint}</small>
          <button type="button" onClick={choose}>
            {multiple ? 'Choose files…' : 'Choose file…'}
          </button>
        </>
      )}
      {wrong ? (
        <small className="wrong" role="alert">
          That file is not a picture.
        </small>
      ) : null}
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple={multiple}
        hidden
        onChange={(e) => {
          if (e.target.files) take(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
