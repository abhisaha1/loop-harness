import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import type { WorkspaceState } from './use-workspace';

import { ArrowRight } from 'lucide-react';
export function CreateDialog({
  creating,
  setCreating,
  draft,
  setDraft,
  empty,
  generate,
  busy,
  message,
}: WorkspaceState) {
  return (
    <>
      {creating && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="New workflow"
            className="w-full max-w-md rounded-xl border border-border bg-sidebar p-5 shadow-2xl"
          >
            <h2 className="font-semibold">New workflow</h2>
            <p className="my-3 text-sm text-muted">Describe what you want to achieve.</p>
            <Textarea
              rows={5}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Research, evaluate, and improve…"
            />
            <p className="my-3 text-xs text-muted">
              Generate an editable draft with AI, or start with an empty canvas.
            </p>
            {message && <p className="my-2 text-sm text-muted">{message}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" disabled={busy} onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => empty()}>
                Create empty draft
              </Button>
              <Button disabled={busy || !draft.trim()} onClick={generate}>
                {busy ? 'Generating…' : 'Generate with AI'} <ArrowRight size={14} />
              </Button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
