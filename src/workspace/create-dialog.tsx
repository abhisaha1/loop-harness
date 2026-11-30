import { Button } from '../components/ui/button';
import { Textarea } from '../components/ui/textarea';
import type { WorkspaceState } from './use-workspace';

import { ArrowRight } from 'lucide-react';
export function CreateDialog({ creating, setCreating, draft, setDraft, empty }: WorkspaceState) {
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
            <p className="my-3 text-xs text-muted">AI generation is not connected yet.</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button onClick={empty}>
                Create empty draft <ArrowRight size={14} />
              </Button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
