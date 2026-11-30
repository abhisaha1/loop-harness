import { useCallback, useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import type { OpenCodeModel } from '../opencode-models';

export function ProviderSettingsDialog({ open, close }: { open: boolean; close: () => void }) {
  const [model, setModel] = useState('');
  const [models, setModels] = useState<OpenCodeModel[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const refreshModels = useCallback(async () => {
    try {
      const modelsResponse = await fetch('/api/provider/models');
      const catalog = await modelsResponse.json();
      if (!modelsResponse.ok) throw Error(catalog.error || 'Unable to load model list.');
      setModels(catalog.models);
      return '';
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to load model list.';
    }
  }, []);

  const refresh = useCallback(async () => {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/provider/settings');
      const settings = await response.json();
      if (!response.ok) throw Error(settings.error || 'Unable to load settings.');
      setModel(settings.model);
      setMessage(await refreshModels());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to load provider settings.');
    } finally {
      setBusy(false);
    }
  }, [refreshModels]);

  useEffect(() => {
    if (open) void refresh();
  }, [open, refresh]);

  async function save() {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/provider/settings', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model }),
      });
      const body = await response.json();
      if (!response.ok) throw Error(body.error || 'Unable to save model setting.');
      setModel(body.model);
      setMessage('Model saved. New runs will use it immediately.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to save model setting.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
      <section className="w-full max-w-lg rounded-xl border border-border bg-sidebar p-5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">AI model settings</h2>
          <Button variant="ghost" size="sm" onClick={close} aria-label="Close AI settings">
            Close
          </Button>
        </div>
        <p className="mt-2 text-sm text-muted">
          Choose a chat model available to your OpenCode key. The catalog excludes deprecated
          models.
        </p>
        <label className="mt-5 block text-xs text-muted" htmlFor="opencode-model-picker">
          Available chat models
        </label>
        <select
          id="opencode-model-picker"
          className="mt-2 block h-10 w-full rounded-md border border-border bg-background px-3 text-sm"
          value={models.some((item) => item.id === model) ? model : ''}
          onChange={(event) => event.target.value && setModel(event.target.value)}
          disabled={busy}
        >
          <option value="">Select a model…</option>
          {models.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} · {item.id}
              {typeof item.inputPrice === 'number' && typeof item.outputPrice === 'number'
                ? ` · $${item.inputPrice}/$${item.outputPrice} USD per 1M tokens`
                : ''}
            </option>
          ))}
        </select>
        <label className="mt-4 block text-xs text-muted" htmlFor="opencode-model-id">
          Model ID
        </label>
        <Input
          id="opencode-model-id"
          className="mt-2"
          value={model}
          onChange={(event) => setModel(event.target.value)}
          placeholder="Choose a model above or enter its ID"
          maxLength={160}
        />
        <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-100">
          Saving only changes configuration. Running an AI workflow can spend OpenCode credits; free
          chat models may not work through this API.
        </p>
        {message && (
          <p role="status" className="mt-3 text-xs text-muted">
            {message}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              setBusy(true);
              setMessage(await refreshModels());
              setBusy(false);
            }}
            disabled={busy}
          >
            Refresh model list
          </Button>
          <Button onClick={() => void save()} disabled={busy || !model.trim()}>
            Save model
          </Button>
        </div>
      </section>
    </div>
  );
}
