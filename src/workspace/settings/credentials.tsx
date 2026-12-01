import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { panelClass, selectClass, settingsRequest } from './api';

type Credentials = {
  writable: boolean;
  scripts: { name: string; source: string }[];
  providers: { id: string; name: string; credentialSource: string; requiresKey: boolean }[];
};

export function CredentialSettings() {
  const [data, setData] = useState<Credentials>();
  const [target, setTarget] = useState('provider/opencode');
  const [alias, setAlias] = useState('');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const load = () => settingsRequest<Credentials>('credentials').then(setData);
  useEffect(() => {
    void load().catch((error: Error) => setMessage(error.message));
  }, []);

  const rows = [
    ...(data?.providers ?? []).map((item) => ({
      id: 'provider/' + item.id,
      name: item.name,
      source:
        item.credentialSource === 'missing' && !item.requiresKey
          ? 'optional'
          : item.credentialSource,
    })),
    ...(data?.scripts ?? []).map((item) => ({
      id: 'script/' + item.name,
      name: item.name,
      source: item.source,
    })),
  ];
  const selected = rows.find((item) => item.id === target);
  async function update(method: 'PUT' | 'DELETE') {
    setBusy(true);
    try {
      const id = target === 'new-script' ? 'script/' + encodeURIComponent(alias.trim()) : target;
      await settingsRequest('credentials/' + id, method, method === 'PUT' ? { value } : undefined);
      setValue('');
      if (target === 'new-script') {
        setTarget(id);
        setAlias('');
      }
      if (method === 'DELETE' && target.startsWith('script/')) setTarget('provider/opencode');
      await load();
      setMessage(method === 'PUT' ? 'Credential saved.' : 'Credential removed.');
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={panelClass + ' space-y-4'}>
      <h2 className="font-semibold">API keys and script credentials</h2>
      {data && (
        <>
          <dl className="divide-y divide-border">
            {rows.map((row) => (
              <div key={row.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <dt>{row.name}</dt>
                <dd className="text-muted">
                  {row.source === 'missing'
                    ? 'Missing'
                    : row.source === 'optional'
                      ? 'Optional'
                      : row.source === 'settings'
                        ? 'Saved in Settings'
                        : 'Environment-managed'}
                </dd>
              </div>
            ))}
          </dl>
          {!data.writable && (
            <p className="text-sm text-muted">
              Configure an instance encryption key and persistent storage to save credentials here.
            </p>
          )}
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void update('PUT');
            }}
          >
            <label className="block space-y-1 text-sm">
              Credential
              <select
                className={selectClass}
                value={target}
                disabled={busy}
                onChange={(event) => {
                  setTarget(event.target.value);
                  setValue('');
                }}
              >
                {rows.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name}
                  </option>
                ))}
                <option value="new-script">Add named script credential</option>
              </select>
            </label>
            {target === 'new-script' && (
              <label className="block space-y-1 text-sm">
                Script credential name
                <Input
                  required
                  pattern="[A-Z][A-Z0-9_]{0,63}"
                  maxLength={64}
                  value={alias}
                  onChange={(event) => setAlias(event.target.value)}
                  placeholder="MY_SERVICE_API_KEY"
                />
              </label>
            )}
            {selected?.source !== 'environment' && (
              <>
                <label className="block space-y-1 text-sm">
                  New value
                  <Input
                    required
                    type="password"
                    autoComplete="new-password"
                    maxLength={4096}
                    disabled={!data.writable || busy}
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" disabled={busy || !data.writable || !value}>
                    Save credential
                  </Button>
                  {selected?.source === 'settings' && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void update('DELETE')}
                    >
                      Remove credential
                    </Button>
                  )}
                </div>
              </>
            )}
          </form>
          <p className="text-sm text-muted">
            Grant named script credentials from the Agent step’s Scripts capability.
          </p>
        </>
      )}
      <p role="status" className="text-sm text-muted">
        {message}
      </p>
    </div>
  );
}
