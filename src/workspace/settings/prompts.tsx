import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Textarea } from '../../components/ui/textarea';
import type { openPromptStore } from '../../settings/prompt-store';
import { panelClass, settingsRequest } from './api';

type Prompt = ReturnType<ReturnType<typeof openPromptStore>['list']>[number];
type Revision = ReturnType<ReturnType<typeof openPromptStore>['history']>[number];

export function PromptSettings() {
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [active, setActive] = useState('planner');
  const [drafts, setDrafts] = useState<Partial<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [history, setHistory] = useState<Revision[]>();
  const prompt = prompts.find((item) => item.id === active);
  const text = drafts[active] ?? prompt?.text ?? '';

  useEffect(() => {
    void settingsRequest<Prompt[]>('prompts').then(setPrompts, (error: Error) =>
      setMessage(error.message),
    );
  }, []);

  async function save(text: string | null) {
    if (!prompt) return;
    setBusy(true);
    setMessage('');
    try {
      const updated = await settingsRequest<Prompt>('prompts/' + active, 'PUT', {
        text,
        expectedRevision: prompt.revision,
      });
      setPrompts((items) => items.map((item) => (item.id === updated.id ? updated : item)));
      setDrafts((items) => ({ ...items, [active]: undefined }));
      setHistory(undefined);
      setMessage(text === null ? 'Built-in prompt restored.' : 'Prompt saved for new runs.');
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function loadHistory() {
    setBusy(true);
    setMessage('');
    try {
      setHistory(await settingsRequest<Revision[]>('prompts/' + active + '/history'));
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={panelClass + ' space-y-4'}>
      <div>
        <h2 className="font-semibold">Built-in prompts</h2>
        <p className="mt-1 text-sm text-muted">Edits apply to new runs and planning requests.</p>
      </div>
      {prompts.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-[190px_minmax(0,1fr)]">
          <div className="flex flex-col gap-1">
            {prompts.map((item) => (
              <Button
                key={item.id}
                variant={active === item.id ? 'secondary' : 'ghost'}
                aria-pressed={active === item.id}
                disabled={busy}
                className="justify-start text-left"
                onClick={() => {
                  setActive(item.id);
                  setHistory(undefined);
                  setMessage('');
                }}
              >
                {item.title}
              </Button>
            ))}
          </div>
          {prompt && (
            <div className="min-w-0 space-y-3">
              <label htmlFor="prompt-text" className="block text-sm font-medium">
                {prompt.title}
              </label>
              <p className="text-sm text-muted">Runtime context · {prompt.context}</p>
              <Textarea
                id="prompt-text"
                className="min-h-56 font-mono text-sm"
                maxLength={10000}
                disabled={busy}
                value={text}
                onChange={(event) => {
                  const value = event.target.value;
                  setDrafts((items) => ({ ...items, [active]: value }));
                }}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={busy || !text.trim() || text.trim() === prompt.text}
                  onClick={() => void save(text)}
                >
                  Save prompt
                </Button>
                <Button
                  variant="outline"
                  disabled={busy || !prompt.customized}
                  onClick={() => void save(null)}
                >
                  Reset to default
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => void loadHistory()}>
                  Revision history
                </Button>
              </div>
              <details className="text-sm text-muted">
                <summary className="cursor-pointer">Built-in default</summary>
                <pre className="mt-2 whitespace-pre-wrap break-words">{prompt.defaultText}</pre>
              </details>
              {history && (
                <ul className="space-y-2 text-sm">
                  {history.length === 0 && <li className="text-muted">No saved revisions.</li>}
                  {history.map((item) => (
                    <li key={item.revision}>
                      <details>
                        <summary className="cursor-pointer">
                          Revision {item.revision} · {new Date(item.createdAt).toLocaleString()}
                        </summary>
                        <pre className="mt-2 whitespace-pre-wrap break-words">
                          {item.text ?? prompt.defaultText}
                        </pre>
                        <Button
                          variant="outline"
                          size="sm"
                          className="mt-2"
                          onClick={() =>
                            setDrafts((items) => ({
                              ...items,
                              [active]: item.text ?? prompt.defaultText,
                            }))
                          }
                        >
                          Use in editor
                        </Button>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
      <p role="status" className="text-sm text-muted">
        {message}
      </p>
    </div>
  );
}
