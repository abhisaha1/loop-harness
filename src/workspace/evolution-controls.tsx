import { useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import type { EvolutionControls as Controls } from '../evolution-config';

type Status = ReturnType<Controls['status']>;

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
          ? 'Workflow queued. The experiment starts after a successful run. Results appear in Evolution history.'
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

  function enable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void save(
      {
        enabled: true,
        fixture: String(data.get('fixture')),
        rubric: String(data.get('rubric')),
        judgeModel: String(data.get('judgeModel')),
      },
      true,
    );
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
        {status && (
          <form className="space-y-3" onSubmit={enable}>
            <p className="text-muted">
              {status.settings.enabled ? 'Enabled.' : 'Disabled.'} After a successful run, Loop can
              evaluate and promote an improved version. Experiments use OpenCode credits.
            </p>
            {!status.supported && (
              <p role="status">
                Activate a text-only OpenCode workflow with no browser, scripts, skills, secrets, or
                artifacts. Continuous schedules are unsupported.
              </p>
            )}
            {status.supported && !status.available && (
              <p role="status">Configure an OpenCode key and select a model in AI Settings.</p>
            )}
            <label className="block">
              Sample input
              <Textarea
                name="fixture"
                defaultValue={status.settings.fixture}
                required
                maxLength={3800}
                rows={3}
              />
            </label>
            <label className="block">
              How to judge improvements
              <Textarea
                name="rubric"
                defaultValue={status.settings.rubric}
                required
                maxLength={4000}
                rows={4}
              />
            </label>
            <label className="block">
              Judge model (optional)
              <Input
                name="judgeModel"
                defaultValue={status.settings.judgeModel}
                placeholder={status.currentModel || 'Use the current OpenCode model'}
                maxLength={120}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                type="submit"
                disabled={busy || !status.available || !status.supported}
              >
                {status.settings.enabled ? 'Save and run' : 'Enable and run'}
              </Button>
              {status.settings.enabled && (
                <Button
                  size="sm"
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void save({ ...status.settings, enabled: false }, false)}
                >
                  Disable evolution
                </Button>
              )}
            </div>
          </form>
        )}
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
