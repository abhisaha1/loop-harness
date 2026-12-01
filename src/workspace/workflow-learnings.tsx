import { useEffect, useState } from 'react';
import { Brain, Check } from 'lucide-react';
import { Textarea } from '../components/ui/textarea';
import { Button } from '../components/ui/button';
import {
  fetchLearnings,
  fetchRunLearnings,
  saveLearning,
  saveRunLearning,
  type LearningRecord,
  type RunLearning,
} from './run-api';

export function WorkflowLearnings({
  workflowId,
  runId,
  updatedAt,
  archived,
}: {
  workflowId: string;
  runId?: string;
  updatedAt?: number;
  archived?: boolean;
}) {
  const [learnings, setLearnings] = useState<LearningRecord[]>();
  const [suggestions, setSuggestions] = useState<RunLearning[]>();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    Promise.all([fetchLearnings(workflowId), runId ? fetchRunLearnings(workflowId, runId) : []])
      .then(([saved, proposed]) => {
        if (!current) return;
        setLearnings(saved);
        setSuggestions(proposed);
        setError('');
      })
      .catch((problem: unknown) => {
        if (current)
          setError(problem instanceof Error ? problem.message : 'Unable to load learnings');
      });
    return () => {
      current = false;
    };
  }, [workflowId, runId, updatedAt, revision]);

  async function save(suggestion?: RunLearning) {
    setPending(suggestion?.id ?? 'manual');
    setError('');
    try {
      if (suggestion && runId) {
        await saveRunLearning(workflowId, runId, suggestion.id);
        setSuggestions((items) =>
          items?.map((item) => (item.id === suggestion.id ? { ...item, saved: true } : item)),
        );
      } else {
        await saveLearning(workflowId, draft.trim());
        setDraft('');
      }
      setRevision((value) => value + 1);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Unable to save learning');
    } finally {
      setPending('');
    }
  }

  return (
    <div className="space-y-5 p-4 text-sm">
      {error && (
        <p role="alert" className="text-red-300">
          {error}
        </p>
      )}
      <section className="space-y-2" aria-label="Suggested by this run">
        <h3 className="font-semibold">Suggested by this run</h3>
        <p className="text-xs text-muted">Review suggestions before saving them for future runs.</p>
        {suggestions?.map((suggestion) => (
          <article key={suggestion.id} className="rounded border border-border p-3">
            <p className="break-words text-xs text-muted">
              {suggestion.step} · {suggestion.artifact}
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words">{suggestion.body}</p>
            {suggestion.saved ? (
              <span className="mt-2 inline-flex items-center gap-1 text-xs text-emerald-300">
                <Check size={14} /> Saved
              </span>
            ) : (
              !archived && (
                <Button
                  type="button"
                  className="mt-2"
                  size="sm"
                  variant="outline"
                  disabled={Boolean(pending)}
                  onClick={() => void save(suggestion)}
                >
                  {pending === suggestion.id ? 'Saving…' : 'Save suggestion'}
                </Button>
              )
            )}
          </article>
        ))}
        {!suggestions?.length && !error && (
          <p className="text-xs text-muted">
            {!runId
              ? 'Select a run to see its suggestions.'
              : !suggestions
                ? 'Loading suggestions…'
                : 'This run has no learning suggestions.'}
          </p>
        )}
      </section>

      <section
        className="space-y-2 border-t border-border pt-4"
        aria-label="Saved workflow learnings"
      >
        <h3 className="font-semibold">Saved for future runs</h3>
        {!archived && (
          <form
            className="space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (draft.trim() && !pending) void save();
            }}
          >
            <label className="block text-xs text-muted">
              Add a note manually
              <Textarea
                className="mt-1"
                rows={2}
                maxLength={4000}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <Button size="sm" disabled={Boolean(pending) || !draft.trim()}>
              {pending === 'manual' ? 'Saving…' : 'Save note'}
            </Button>
          </form>
        )}
        {learnings?.map((learning) => (
          <article key={learning.id} className="rounded border border-border p-3">
            <div className="flex items-center gap-2 text-xs text-muted">
              <Brain size={13} />
              {learning.source.startsWith('run:')
                ? 'Run ' + learning.source.slice(4, 12)
                : learning.source === 'manual'
                  ? 'Manual note'
                  : learning.source}
              <time>{new Date(Number(learning.created)).toLocaleString()}</time>
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words">{learning.body}</p>
          </article>
        ))}
        {learnings?.length === 0 && <p className="text-xs text-muted">No saved learnings yet.</p>}
      </section>
    </div>
  );
}
