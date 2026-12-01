import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import type { OpenCodeModel } from '../../opencode-models';
import { selectClass, settingsRequest } from './api';

export type Connection = {
  id: string;
  name: string;
  baseUrl?: string;
  model: string;
  requiresKey: boolean;
};

export function ConnectionForm({
  connection,
  existingIds,
  onSave,
}: {
  connection?: Connection;
  existingIds: string[];
  onSave: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState(connection?.name ?? '');
  const [baseUrl, setBaseUrl] = useState(connection?.baseUrl ?? '');
  const [model, setModel] = useState(connection?.model ?? '');
  const [requiresKey, setRequiresKey] = useState(connection?.requiresKey ?? false);
  const [models, setModels] = useState<OpenCodeModel[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const legacy = connection?.id === 'opencode';

  async function save() {
    setBusy(true);
    try {
      const slug = name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      let id = connection?.id ?? (slug || 'connection');
      if (!connection && existingIds.includes(id))
        id +=
          '-' +
          Array.from(crypto.getRandomValues(new Uint8Array(3)), (byte) =>
            byte.toString(16).padStart(2, '0'),
          ).join('');
      await settingsRequest(
        'providers/' + id,
        'PUT',
        legacy ? { model } : { name, baseUrl, model, requiresKey },
      );
      await onSave(id);
      setMessage('Connection saved.');
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function loadModels() {
    if (!connection) return;
    setBusy(true);
    try {
      const result = await settingsRequest<{ models: OpenCodeModel[] }>(
        'providers/' + connection.id + '/models',
      );
      setModels(result.models);
      setMessage(
        result.models.length
          ? 'Connection responded and returned models.'
          : 'Connection responded. Enter a model ID manually.',
      );
    } catch (error) {
      setModels([]);
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {!legacy && (
        <>
          <label className="block space-y-1 text-sm">
            Name
            <Input
              required
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label className="block space-y-1 text-sm">
            API base URL
            <Input
              required
              type="url"
              maxLength={512}
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="http://model-host:11434/v1"
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={requiresKey}
              onChange={(event) => setRequiresKey(event.target.checked)}
            />
            Requires an API key
          </label>
        </>
      )}
      <label className="block space-y-1 text-sm">
        Model ID
        <Input
          required
          maxLength={160}
          value={model}
          onChange={(event) => setModel(event.target.value)}
        />
      </label>
      {models.length > 0 && (
        <select
          aria-label="Discovered models"
          className={selectClass}
          value={models.some((item) => item.id === model) ? model : ''}
          onChange={(event) => event.target.value && setModel(event.target.value)}
        >
          <option value="">Choose a discovered model</option>
          {models.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} · {item.id}
              {typeof item.inputPrice === 'number' && typeof item.outputPrice === 'number'
                ? ' · $' + item.inputPrice + '/$' + item.outputPrice + ' per 1M tokens'
                : ''}
            </option>
          ))}
        </select>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy}>
          Save connection
        </Button>
        {connection && (
          <Button type="button" variant="outline" disabled={busy} onClick={() => void loadModels()}>
            Test saved connection and load models
          </Button>
        )}
      </div>
      <p role="status" className="text-sm text-muted">
        {message}
      </p>
    </form>
  );
}
