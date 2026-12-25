import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * A small panel that pops out to the left of a control in the right panel, so it never covers the
 * rows around it. Closes on Escape, on a click or focus elsewhere, and when the panel scrolls.
 */
export function Popover({
  anchor,
  label,
  className,
  focus,
  onClose,
  children,
}: {
  anchor: HTMLElement;
  label: string;
  className?: string;
  /** Move the keyboard into the popover (it was opened with the keyboard). */
  focus: boolean;
  onClose: (refocus: boolean) => void;
  children: React.ReactNode;
}): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<React.CSSProperties>({ left: 0, top: 0, visibility: 'hidden' });
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const el = box.current!;
    const put = (): void => {
      const a = anchor.getBoundingClientRect();
      const panel = (anchor.closest('.right') ?? anchor).getBoundingClientRect();
      const h = el.offsetHeight;
      const middle = a.top + a.height / 2;
      const top = Math.max(54, Math.min(window.innerHeight - h - 10, middle - h / 2));
      setPlace({ left: panel.left - el.offsetWidth - 10, top, ['--arrow' as string]: `${Math.min(h - 18, Math.max(8, middle - top - 6))}px` });
    };
    put();
    // what it holds can grow while it is open
    const sizes = new ResizeObserver(put);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [anchor]);

  const shown = place.visibility !== 'hidden';
  useEffect(() => {
    if (focus && shown) (box.current?.querySelector<HTMLElement>('[data-autofocus]') ?? box.current?.querySelector<HTMLElement>('button, input'))?.focus();
  }, [focus, shown]);

  useEffect(() => {
    const outside = (e: PointerEvent): void => {
      const n = e.target as Node;
      if (!box.current?.contains(n) && !anchor.contains(n)) close.current(false);
    };
    const away = (e: Event): void => {
      if (!box.current?.contains(e.target as Node)) close.current(false);
    };
    const panel = anchor.closest('.right');
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('resize', away);
    panel?.addEventListener('scroll', away);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('resize', away);
      panel?.removeEventListener('scroll', away);
    };
  }, [anchor]);

  return createPortal(
    <div
      ref={box}
      className={`pop ${className ?? ''}`}
      role="dialog"
      aria-label={label}
      style={place}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose(true);
      }}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (next && !e.currentTarget.contains(next) && next !== anchor) onClose(false);
      }}
    >
      {children}
    </div>,
    document.body,
  );
}

/** Open state for a popover hung on whichever button was pressed. */
export function usePopover(): {
  open: { anchor: HTMLElement; id: string; focus: boolean } | null;
  toggle: (id: string, e: React.MouseEvent<HTMLElement>) => void;
  close: (refocus: boolean) => void;
} {
  const [open, setOpen] = useState<{ anchor: HTMLElement; id: string; focus: boolean } | null>(null);
  return {
    open,
    // a click fired by Enter or Space has no click count: that one moves the keyboard in
    toggle: (id, e) => setOpen(open?.id === id ? null : { anchor: e.currentTarget, id, focus: e.detail === 0 }),
    close: (refocus) => {
      if (refocus) open?.anchor.focus();
      setOpen(null);
    },
  };
}
