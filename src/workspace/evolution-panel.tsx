import { useId, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import type { SavedWorkflow } from './api';
import { EvolutionControls } from './evolution-controls';
import { EvolutionHistory } from './evolution-history';
import { EvolutionReview } from './evolution-review';

const views = ['Recorded review', 'Automatic evolution', 'History'] as const;

export function EvolutionPanel({
  workflowId,
  version,
  onApplied,
}: {
  workflowId: string;
  version: string;
  onApplied: (workflow: SavedWorkflow) => void;
}) {
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<(typeof views)[number]>('Recorded review');

  return (
    <div className="shrink-0 border-t border-border px-4 py-2">
      <Button
        size="sm"
        variant="outline"
        type="button"
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        Evolution
      </Button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-labelledby={title}
        className="m-auto h-[min(48rem,90dvh)] w-11/12 max-w-6xl overflow-hidden rounded-xl border border-border bg-background text-foreground shadow-xl backdrop:bg-black/60"
      >
        <div className="flex h-full min-h-0 flex-col">
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-6">
            <h2 id={title} className="text-lg font-semibold">
              Workflow evolution
            </h2>
            <form method="dialog">
              <Button size="sm" type="submit" variant="outline">
                Close
              </Button>
            </form>
          </header>
          <nav
            aria-label="Evolution views"
            className="flex shrink-0 gap-2 overflow-x-auto border-b border-border px-4 py-2 sm:px-6"
          >
            {views.map((item) => (
              <Button
                key={item}
                size="sm"
                type="button"
                variant={view === item ? 'secondary' : 'ghost'}
                aria-pressed={view === item}
                onClick={() => setView(item)}
              >
                {item}
              </Button>
            ))}
          </nav>
          <div className="min-h-0 flex-1 overflow-y-auto p-4 text-sm sm:p-6">
            {open && view === 'Recorded review' && (
              <EvolutionReview workflowId={workflowId} version={version} onApplied={onApplied} />
            )}
            {open && view === 'Automatic evolution' && (
              <EvolutionControls workflowId={workflowId} />
            )}
            {open && view === 'History' && (
              <EvolutionHistory workflowId={workflowId} version={version} />
            )}
          </div>
        </div>
      </dialog>
    </div>
  );
}
