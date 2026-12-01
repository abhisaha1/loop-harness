import { useEffect, useState } from 'react';
import { Plug } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { panelClass, settingsRequest } from './api';
import { McpConnectionPanel } from './mcp-connection';

export type McpConnection = {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  revision: number;
  selected: string[];
  tools: { name: string; description: string }[];
  hasToken: boolean;
};
type McpSettings = { origins: string[]; connections: McpConnection[]; credentialStorage: boolean };

export function McpIntegrations() {
  const [settings, setSettings] = useState<McpSettings>();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    void settingsRequest<McpSettings>('mcp').then(setSettings, (problem: Error) =>
      setError(problem.message),
    );
  }, []);

  function update(connection: McpConnection) {
    setSettings(
      (state) =>
        state && {
          ...state,
          connections: state.connections.some((item) => item.id === connection.id)
            ? state.connections.map((item) => (item.id === connection.id ? connection : item))
            : [connection, ...state.connections],
        },
    );
  }

  async function add() {
    setAdding(true);
    setError('');
    try {
      update(
        await settingsRequest<McpConnection>('mcp', 'POST', {
          name,
          url,
          ...(token.trim() && { token: token.trim() }),
        }),
      );
      setName('');
      setUrl('');
      setToken('');
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="space-y-4">
      <section className={panelClass}>
        <h2 className="flex items-center gap-2 font-semibold">
          <Plug size={17} /> MCP servers
        </h2>
        <p className="mt-2 text-sm text-muted">
          Connect a Streamable HTTP MCP server. Discover and enable its tools, then grant them in
          each Agent step’s configuration.
        </p>
        {error && (
          <p className="mt-2 text-sm text-red-300" role="alert">
            {error}
          </p>
        )}
        {settings && (
          <>
            {settings.origins.length ? (
              <p className="mt-2 break-all text-xs text-muted">
                Allowed origins · {settings.origins.join(', ')}
              </p>
            ) : (
              <p className="mt-2 text-sm text-muted">
                Set <code>LOOP_MCP_ALLOWED_ORIGINS</code> to the MCP server’s origin in the
                deployment configuration.
              </p>
            )}
            {!settings.credentialStorage && (
              <p className="mt-2 text-xs text-muted">
                To save a bearer token, configure <code>LOOP_SETTINGS_KEY</code> in the private
                instance environment.
              </p>
            )}
            <form
              className="mt-4 grid gap-3 sm:grid-cols-2"
              onSubmit={(event) => {
                event.preventDefault();
                void add();
              }}
            >
              <label className="block space-y-1 text-sm">
                Connection name
                <Input
                  required
                  maxLength={80}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="block space-y-1 text-sm">
                MCP endpoint URL
                <Input
                  required
                  type="url"
                  maxLength={512}
                  value={url}
                  placeholder="https://tools.example.org/mcp"
                  onChange={(event) => setUrl(event.target.value)}
                />
              </label>
              {settings.credentialStorage && (
                <label className="block space-y-1 text-sm">
                  Bearer token (optional)
                  <Input
                    type="password"
                    autoComplete="new-password"
                    maxLength={4096}
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                  />
                </label>
              )}
              <div className="flex items-end sm:col-span-2">
                <Button type="submit" disabled={adding || !settings.origins.length}>
                  {adding ? 'Adding…' : 'Add server'}
                </Button>
              </div>
            </form>
          </>
        )}
      </section>
      {settings?.connections.map((connection) => (
        <McpConnectionPanel
          key={connection.id + ':' + connection.revision}
          connection={connection}
          credentialStorage={settings.credentialStorage}
          update={update}
        />
      ))}
    </div>
  );
}
