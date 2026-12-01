import { useState, type FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';

type RuntimeList = { architecture: string; names: string[] };
const endpoint = '/api/executor/runtimes';

async function read(response: Response) {
  const data = await response.json();
  if (!response.ok) throw Error(data.error ?? 'Script executor is unavailable.');
  return data;
}

export function RuntimeInstaller({ suggestedName = '' }: { suggestedName?: string }) {
  const [inventory, setInventory] = useState<RuntimeList>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);

  async function refresh() {
    try {
      setInventory(await read(await fetch(endpoint)));
    } catch (problem) {
      setError(true);
      setMessage(problem instanceof Error ? problem.message : 'Unable to list runtimes.');
    }
  }

  async function install(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    setBusy(true);
    setError(false);
    setMessage('');
    try {
      const result = await read(
        await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(values),
        }),
      );
      form.reset();
      setMessage(result.name + ' installed. Use Run now to start a new workflow run.');
      await refresh();
    } catch (problem) {
      setError(true);
      setMessage(problem instanceof Error ? problem.message : 'Unable to install runtime.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <details
      className="mt-2 rounded border border-border p-2"
      onToggle={(event) => {
        if (event.currentTarget.open) void refresh();
      }}
    >
      <summary className="cursor-pointer text-foreground">
        {suggestedName ? 'Install ' + suggestedName : 'Script runtimes'}
      </summary>
      {inventory && (
        <p className="mt-2 text-muted">
          Linux {inventory.architecture} · Installed: {inventory.names.join(', ') || 'None'}
        </p>
      )}
      <form className="mt-2 space-y-2" onSubmit={(event) => void install(event)}>
        <label className="block">
          Command name
          <Input name="name" required maxLength={40} defaultValue={suggestedName} />
        </label>
        <label className="block">
          GitHub release asset URL
          <Input name="source" type="url" required maxLength={1000} />
        </label>
        <label className="block">
          SHA-256 checksum
          <Input name="sha256" required minLength={64} maxLength={64} pattern="[a-fA-F0-9]{64}" />
        </label>
        <Button size="sm" type="submit" disabled={busy || !inventory}>
          {busy ? 'Installing…' : 'Install runtime'}
        </Button>
        {message && <p role={error ? 'alert' : 'status'}>{message}</p>}
      </form>
    </details>
  );
}

export function MissingRuntime({ state, summary }: { state: string; summary: string }) {
  const name = /^run_command failed: Runtime missing: ([a-z][a-z0-9_-]{0,39})\./.exec(summary)?.[1];
  return state === 'tool' && name ? <RuntimeInstaller suggestedName={name} /> : null;
}
