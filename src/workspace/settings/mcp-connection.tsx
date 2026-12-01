import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { panelClass, settingsRequest } from './api';
import type { McpConnection } from './mcp-integrations';

export function McpConnectionPanel({
  connection,
  credentialStorage,
  update,
}: {
  connection: McpConnection;
  credentialStorage: boolean;
  update: (next: McpConnection) => void;
}) {
  const [selected, setSelected] = useState(connection.selected);
  const [token, setToken] = useState('');
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const path = 'mcp/' + connection.id;

  async function change(message: string, suffix: string, method: string, body?: unknown) {
    setPending(message);
    setError('');
    try {
      update(await settingsRequest<McpConnection>(path + suffix, method, body));
      setToken('');
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setPending('');
    }
  }

  return (
    <section className={panelClass + ' space-y-3'}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">{connection.name}</h3>
          <p className="mt-1 break-all text-xs text-muted">{connection.url}</p>
        </div>
        <span className={connection.enabled ? 'text-emerald-300 text-sm' : 'text-muted text-sm'}>
          {connection.enabled ? 'Enabled' : 'Disabled'}
        </span>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={Boolean(pending)}
        onClick={() => void change('Discovering tools…', '/discover', 'POST')}
      >
        Test connection and discover tools
      </Button>
      {connection.tools.length > 0 && (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void change('Enabling selected tools…', '', 'PUT', {
              revision: connection.revision,
              enabled: true,
              selected,
            });
          }}
        >
          <fieldset
            className="max-h-72 space-y-2 overflow-auto rounded border border-border p-3"
            disabled={Boolean(pending)}
          >
            <legend className="px-1 text-sm font-medium">Tools available to grant</legend>
            {connection.tools.map((tool) => (
              <label key={tool.name} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={selected.includes(tool.name)}
                  disabled={selected.length >= 32 && !selected.includes(tool.name)}
                  onChange={() =>
                    setSelected((items) =>
                      items.includes(tool.name)
                        ? items.filter((name) => name !== tool.name)
                        : [...items, tool.name],
                    )
                  }
                />
                <span className="min-w-0 break-words">
                  {tool.name}
                  {tool.description && (
                    <span className="block text-xs text-muted">{tool.description}</span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={Boolean(pending) || !selected.length}>
              Save and enable selected tools
            </Button>
            {connection.enabled && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={Boolean(pending)}
                onClick={() =>
                  void change('Disabling connection…', '', 'PUT', {
                    revision: connection.revision,
                    enabled: false,
                    selected: connection.selected,
                  })
                }
              >
                Disable connection
              </Button>
            )}
          </div>
        </form>
      )}
      {credentialStorage && (
        <details className="text-sm">
          <summary className="cursor-pointer">
            Bearer token · {connection.hasToken ? 'Saved' : 'No token'}
          </summary>
          <label className="mt-2 block space-y-1 text-sm">
            New token
            <Input
              type="password"
              autoComplete="new-password"
              maxLength={4096}
              value={token}
              onChange={(event) => setToken(event.target.value)}
            />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={Boolean(pending) || !token.trim()}
              onClick={() => void change('Saving token…', '/token', 'PUT', { token: token.trim() })}
            >
              Save token
            </Button>
            {connection.hasToken && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={Boolean(pending)}
                onClick={() => void change('Removing token…', '/token', 'PUT', { token: null })}
              >
                Remove token
              </Button>
            )}
          </div>
        </details>
      )}
      {pending && (
        <p role="status" className="text-sm text-muted">
          {pending}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      )}
    </section>
  );
}
