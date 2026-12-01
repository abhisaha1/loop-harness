import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Maximize2, Minimize2, PanelRightClose } from 'lucide-react';
import { Button } from '../components/ui/button';

const desktop = '(min-width: 1024px)';

export function ActivityFrame({
  open,
  close,
  children,
}: {
  open: boolean;
  close: () => void;
  children: ReactNode;
}) {
  const [width, setWidth] = useState(380);
  const [expanded, setExpanded] = useState(false);
  const [wide, setWide] = useState(() => window.matchMedia(desktop).matches);
  const dialog = useRef<HTMLDialogElement>(null);
  const overlay = expanded || !wide;
  const resize = (next: number) => setWidth(Math.max(320, Math.min(640, next)));
  useEffect(() => {
    const media = window.matchMedia(desktop);
    const change = () => setWide(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    if (open && overlay && !dialog.current?.open) dialog.current?.showModal();
  }, [open, overlay]);
  if (!open) return null;
  const content = (
    <>
      {!overlay && (
        <div
          role="separator"
          aria-label="Resize activity panel"
          aria-orientation="vertical"
          aria-valuemin={320}
          aria-valuemax={640}
          aria-valuenow={width}
          tabIndex={0}
          className="absolute inset-y-0 left-0 z-10 w-2 cursor-col-resize touch-none hover:bg-primary/40 focus-visible:bg-primary"
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            resize(width + (event.key === 'ArrowLeft' ? 24 : -24));
          }}
          onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId))
              resize(window.innerWidth - event.clientX);
          }}
        />
      )}
      <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-2">
        <h2 className="font-semibold">Activity</h2>
        <div className="flex">
          {wide && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={expanded ? 'Dock activity' : 'Expand activity'}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </Button>
          )}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Close activity"
            onClick={close}
          >
            <PanelRightClose size={16} />
          </Button>
        </div>
      </div>
      {children}
    </>
  );
  if (overlay)
    return (
      <dialog
        ref={dialog}
        id="activity-panel"
        aria-label="Workflow activity"
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-sidebar text-foreground"
      >
        <div className="flex h-full flex-col">{content}</div>
      </dialog>
    );
  return (
    <aside
      id="activity-panel"
      aria-label="Workflow activity"
      className="relative flex min-h-0 max-w-[45%] shrink-0 flex-col overflow-hidden border-l border-border bg-sidebar"
      style={{ width }}
    >
      {content}
    </aside>
  );
}
