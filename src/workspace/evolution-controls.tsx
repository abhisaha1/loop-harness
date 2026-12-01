import { useEffect, useState } from 'react';
import { EvolutionForm, type EvolutionStatus as Status } from './evolution-form';

async function json(response: Response) {
  const data = await response.json().catch(() => undefined);
  if (!response.ok || !data) throw Error(data?.error ?? 'Evolution request failed.');
  return data;
}

export function EvolutionControls({ workflowId }: { workflowId: string }) {
  const [status, setStatus] = useState<Status>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const runUrl = '/api/workflows/' + encodeURIComponent(workflowId);
  const settingsUrl = runUrl + '/evolution/settings';

  function report(problem: unknown) {
    setError(problem instanceof Error ? problem.message : 'Evolution request failed.');
  }

  async function load() {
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

  useEffect(() => {
    void load();
  }, [settingsUrl]);

  return (
    <div className="max-w-2xl">
      <h3 className="mb-3 text-base font-semibold">Automatic evolution</h3>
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
    </div>
  );
}
