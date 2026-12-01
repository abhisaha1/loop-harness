import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import type { ConnectionRole } from '../../settings/connection-store';
import { ConnectionForm, type Connection } from './connection-form';
import { panelClass, selectClass, settingsRequest } from './api';

type ProviderConfiguration = { connections: Connection[]; roles: Record<ConnectionRole, string> };
const roleLabels = {
  planner: 'Workflow planning',
  execution: 'Agent execution',
  judge: 'Evolution judging',
  summarizer: 'Context summarizer',
  handoffMapper: 'Handoff mapper',
};

export function ProviderSettings() {
  const [configuration, setConfiguration] = useState<ProviderConfiguration>();
  const [selected, setSelected] = useState('opencode');
  const [roles, setRoles] = useState<ProviderConfiguration['roles']>();
  const [codex, setCodex] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    const data = await settingsRequest<ProviderConfiguration>('providers');
    setConfiguration(data);
    setRoles(data.roles);
  }
  useEffect(() => {
    void load().catch((error: Error) => setMessage(error.message));
  }, []);

  const connection = configuration?.connections.find((item) => item.id === selected);
  async function saveRoles() {
    setBusy(true);
    try {
      await settingsRequest('providers/roles', 'PUT', roles);
      setMessage('Provider defaults saved.');
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className={panelClass + ' space-y-3'}>
        <h2 className="font-semibold">Provider connections</h2>
        {configuration && (
          <>
            <label htmlFor="provider-connection" className="text-sm">
              Connection
            </label>
            <select
              id="provider-connection"
              className={selectClass}
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
            >
              {configuration.connections.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
              <option value="">Add an OpenAI-compatible connection</option>
            </select>
            <ConnectionForm
              key={selected}
              connection={connection}
              existingIds={configuration.connections.map((item) => item.id)}
              onSave={async (id) => {
                await load();
                setSelected(id);
              }}
            />
          </>
        )}
      </div>
      {configuration && roles && (
        <div className={panelClass + ' space-y-3'}>
          <h2 className="font-semibold">Default connections</h2>
          {(Object.keys(roleLabels) as ConnectionRole[]).map((role) => (
            <label
              key={role}
              className="grid gap-1 text-sm sm:grid-cols-[145px_1fr] sm:items-center"
            >
              {roleLabels[role]}
              <select
                className={selectClass}
                value={roles[role]}
                onChange={(event) => setRoles({ ...roles, [role]: event.target.value })}
              >
                <option value="">
                  {role === 'summarizer' || role === 'handoffMapper'
                    ? 'Off'
                    : role === 'judge'
                      ? 'Use execution connection'
                      : 'Use deployment default'}
                </option>
                {configuration.connections.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <p className="text-sm text-muted">
            The context summarizer runs on large reviews. The Handoff mapper runs only on
            connections configured to extract fields from text.
          </p>
          <Button disabled={busy} onClick={() => void saveRoles()}>
            Save defaults
          </Button>
        </div>
      )}
      <div className={panelClass + ' flex flex-wrap items-center justify-between gap-3'}>
        <h2 className="font-semibold">Codex CLI</h2>
        <span className="text-sm text-muted" role="status">
          {codex}
        </span>
        <Button
          variant="outline"
          disabled={codex === 'Checking…'}
          onClick={async () => {
            setCodex('Checking…');
            try {
              setCodex(
                (await settingsRequest<{ status: string }>('providers/codex/status')).status,
              );
            } catch (error) {
              setCodex((error as Error).message);
            }
          }}
        >
          Check authentication
        </Button>
      </div>
      <p role="status" className="text-sm text-muted">
        {message}
      </p>
    </div>
  );
}
