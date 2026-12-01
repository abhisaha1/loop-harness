import { useId, useRef, useState } from 'react';
import { Button } from '../components/ui/button';
import { EvolutionForm, type EvolutionStatus as Status } from './evolution-form';

async function json(response: Response) {
  const data = await response.json().catch(() => undefined);
  if (!response.ok || !data) throw Error(data?.error ?? 'Evolution request failed.');
  return data;
}

export function EvolutionControls({ workflowId }: { workflowId: string }) {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<Status>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const runUrl = '/api/workflows/' + encodeURIComponent(workflowId);
  const settingsUrl = runUrl + '/evolution/settings';

  function report(problem: unknown) {
    setError(problem instanceof Error ? problem.message : 'Evolution request failed.');
  }

  async function open() {
    dialog.current?.showModal();
    setStatus(undefined);
    setError('');
    setMessage('');
    setBusy(true);
    try {
      setStatus(await json(await fetch(settingsUrl, { signal: AbortSignal.timeout(10000) })));
    } catch (problem) {
      report(problem);
    } finally {
      setBusy(false);
    }
  }

  async function save(settings: Status['settings'], run: boolean) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const updated: Status = await json(
        await fetch(settingsUrl, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(settings),
          signal: AbortSignal.timeout(10000),
        }),
      );
      setStatus(updated);
      if (run) {
        try {
          await json(
            await fetch(runUrl + '/run', { method: 'POST', signal: AbortSignal.timeout(10000) }),
          );
        } catch (problem) {
          throw Error(
            'Evolution was enabled, but the workflow could not be queued. ' +
              (problem instanceof Error ? problem.message : ''),
          );
        }
      }
      setMessage(
        run
          ? 'Workflow queued. After it succeeds, look in Evolution history for the learning check and any experiment.'
          : settings.enabled
            ? 'Evolution settings saved.'
            : 'Evolution disabled.',
      );
    } catch (problem) {
      report(problem);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="my-2">
      <Button size="sm" variant="outline" type="button" disabled={busy} onClick={() => void open()}>
        Configure evolution
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        className="m-auto max-h-[85dvh] w-11/12 max-w-lg overflow-y-auto rounded-lg border border-border bg-background p-5 text-foreground shadow-xl backdrop:bg-black/60"
      >
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 id={heading} className="text-base font-semibold">
            Workflow evolution
          </h2>
          <form method="dialog">
            <Button size="sm" variant="outline" type="submit">
              Close
            </Button>
          </form>
        </div>
        {!status && busy && <p role="status">Loading settings…</p>}
        {status && <EvolutionForm status={status} busy={busy} save={save} />}
        {message && (
          <p className="mt-3" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="mt-3" role="alert">
            {error}
          </p>
        )}
      </dialog>
    </div>
  );
}
