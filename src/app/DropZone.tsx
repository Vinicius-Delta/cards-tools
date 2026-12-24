import { useRef, useState } from 'react';
import { isVideoName } from '../project/media';

/** What the app can keep as a picture (see project/assets.ts). */
const PICTURE = /\.(png|jpe?g|webp|gif|svg|avif)$/i;
const accepted = (name: string, video?: boolean): boolean => PICTURE.test(name) || (!!video && isVideoName(name));

/** Picture files dropped on whatever gets `handlers`; `take` also serves the file picker. */
export function useFileDrop(onFiles: (files: File[]) => void, multiple?: boolean, video?: boolean) {
  const [over, setOver] = useState(false);
  const [wrong, setWrong] = useState(false);
  const take = (list: FileList): void => {
    const files = [...list].filter((f) => accepted(f.name, video));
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
  const handlers = {
    onDragEnter: hover,
    onDragOver: hover,
    onDragLeave: (e: React.DragEvent): void => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
    },
    onDrop: (e: React.DragEvent): void => {
      if (!e.dataTransfer.types.includes('Files')) return;
      e.preventDefault();
      setOver(false);
      take(e.dataTransfer.files);
    },
  };
  return { over, wrong, take, handlers };
}

/**
 * An area that takes picture files, dropped on it or picked with its button. `children` replaces
 * the invitation (a filled field shows its picture there) and gets the picker.
 */
export function DropZone({
  title,
  hint,
  multiple,
  video,
  choose: chooseLabel,
  onFiles,
  children,
}: {
  /** The picker button's words, when not the usual ones. */
  choose?: string;
  title: string;
  hint: string;
  multiple?: boolean;
  video?: boolean;
  onFiles: (files: File[]) => void;
  children?: (choose: () => void) => React.ReactNode;
}): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const { over, wrong, take, handlers } = useFileDrop(onFiles, multiple, video);
  const choose = (): void => input.current?.click();

  return (
    <div className={`dropzone ${over ? 'over' : ''} ${children ? 'filled' : ''}`} {...handlers}>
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
            {chooseLabel ?? (multiple ? 'Choose files…' : 'Choose file…')}
          </button>
        </>
      )}
      {wrong ? (
        <small className="wrong" role="alert">
          {video ? 'That file is not a picture or a video.' : 'That file is not a picture.'}
        </small>
      ) : null}
      <input
        ref={input}
        type="file"
        accept={video ? 'image/*,video/mp4,video/webm,video/quicktime,.m4v,.mov' : 'image/*'}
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
