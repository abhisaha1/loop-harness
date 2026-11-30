import { useEffect, useState } from 'react';
import type { WorkspaceState } from './use-workspace';
import { RunPanel } from './run-panel';
import { NewsroomPanel } from './newsroom-panel';
import { Textarea } from '../components/ui/textarea';
import { Button } from '../components/ui/button';
import {
  fetchArtifacts,
  fetchHandoffs,
  fetchLearnings,
  saveLearning,
  type ArtifactRecord,
  type HandoffReceipt,
  type LearningRecord,
} from './run-api';
import { FileText, Brain, GitBranch, Terminal } from 'lucide-react';
export function ActivityPanel({
  message,
  tab,
  setTab,
  events,
  runs,
  runEvents,
  currentRun,
  selectedWorkflow,
}: WorkspaceState) {
  const workflowId = selectedWorkflow?.graph.id;
  const [handoffs, setHandoffs] = useState<HandoffReceipt[]>([]);
  const [learnings, setLearnings] = useState<LearningRecord[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactRecord[]>([]);
  const [learningDraft, setLearningDraft] = useState('');
  const [viewMessage, setViewMessage] = useState('');
  const [savingLearning, setSavingLearning] = useState(false);

  useEffect(() => {
    let current = true;
    setViewMessage('');
    if (!workflowId || tab === 'Logs') {
      setHandoffs([]);
      setLearnings([]);
      setArtifacts([]);
      return () => {
        current = false;
      };
    }
    const load = async () => {
      try {
        if (tab === 'Handoffs') {
          const data = await fetchHandoffs(workflowId);
          if (current) setHandoffs(data);
        }
        if (tab === 'Learnings') {
          const data = await fetchLearnings(workflowId);
          if (current) setLearnings(data);
        }
        if (tab === 'Artifacts') {
          const data = await fetchArtifacts(workflowId);
          if (current) setArtifacts(data);
        }
      } catch (error) {
        if (current) setViewMessage(error instanceof Error ? error.message : 'Unable to load this view');
      }
    };
    void load();
    const timer = setInterval(() => void load(), 3000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [workflowId, tab, currentRun?.updatedAt]);

  async function addLearning() {
    if (!workflowId || !learningDraft.trim()) return;
    setSavingLearning(true);
    setViewMessage('');
    try {
      await saveLearning(workflowId, learningDraft.trim());
      setLearningDraft('');
      setLearnings(await fetchLearnings(workflowId));
    } catch (error) {
      setViewMessage(error instanceof Error ? error.message : 'Unable to save learning');
    } finally {
      setSavingLearning(false);
    }
  }

  return (
    <>
      <section id="activity-panel" className="flex min-h-0 max-h-[38dvh] shrink-0 flex-col overflow-y-auto border-t border-border">
        {message && (
          <p role="status" className="px-5 py-2 text-xs text-muted">
            {message}
          </p>
        )}
        <nav className="sticky top-0 z-10 flex shrink-0 overflow-x-auto border-b border-border bg-background px-3">
          {['Logs', 'Handoffs', 'Learnings', 'Artifacts'].map((t) => (
            <button
              key={t}
              className={
                'whitespace-nowrap px-3 py-2.5 text-xs ' +
                (tab === t ? 'border-b border-primary text-foreground' : 'text-muted')
              }
              onClick={() => setTab(t)}
            >
              {t}
            </button>
          ))}
        </nav>
        {viewMessage && <p role="alert" className="px-5 py-3 text-xs text-amber-300">{viewMessage}</p>}
        {!workflowId ? (
          <p className="px-5 py-5 text-xs text-muted">Save or select a workflow to inspect its outputs.</p>
        ) : tab === 'Logs' ? (
          <>
            <RunPanel runs={runs} events={runEvents} currentRun={currentRun} />
            <NewsroomPanel />
            <div className="flex items-center gap-2 px-5 py-3 text-xs text-muted">
              <Terminal size={14} /> {events.length ? 'Preview receipts' : 'No preview receipts.'}
            </div>
            {events.map((event, index) => (
              <div key={index} className="border-t border-border px-5 py-2 text-xs">
                <strong>{event.nodeId} · {event.state}</strong>
                <p className="mt-1 whitespace-pre-wrap break-words text-muted">{event.summary}</p>
              </div>
            ))}
          </>
        ) : tab === 'Handoffs' ? (
          <div className="space-y-2 p-4">
            {handoffs.length ? handoffs.map((handoff, index) => (
              <article key={`${handoff.run}-${handoff.job}-${index}`} className="rounded border border-border p-3 text-xs">
                <div className="flex items-center gap-2 font-medium"><GitBranch size={13} /> {handoff.job} <span className="text-muted">run {handoff.run.slice(0, 8)}</span></div>
                <p className="mt-2 whitespace-pre-wrap break-words text-muted">{handoff.summary}</p>
                {handoff.nextActions.length > 0 && <p className="mt-2">Next: {handoff.nextActions.join(' · ')}</p>}
                {handoff.questions.length > 0 && <p className="mt-1">Questions: {handoff.questions.join(' · ')}</p>}
                {handoff.artifactIds.map((id) => <p key={id} className="mt-1 text-muted">Artifact {id.slice(0, 8)}</p>)}
              </article>
            )) : <p className="text-xs text-muted">No handoffs yet. Run this workflow to save each step’s summary and artifact references here.</p>}
          </div>
        ) : tab === 'Learnings' ? (
          <div className="space-y-3 p-4">
            <form className="flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); void addLearning(); }}>
              <label className="flex-1 text-xs text-muted">Save a learning for future Agent steps
                <Textarea className="mt-1" rows={2} maxLength={4000} value={learningDraft} onChange={(event) => setLearningDraft(event.target.value)} placeholder="Record a useful finding or preference…" />
              </label>
              <Button size="sm" disabled={savingLearning || !learningDraft.trim()}>{savingLearning ? 'Saving…' : 'Save learning'}</Button>
            </form>
            {learnings.length ? learnings.map((learning) => (
              <article key={learning.id} className="rounded border border-border p-3 text-xs">
                <div className="flex items-center gap-2 font-medium"><Brain size={13} /> {learning.source} <time className="text-muted">{new Date(Number(learning.created)).toLocaleString()}</time></div>
                <p className="mt-2 whitespace-pre-wrap break-words text-muted">{learning.body}</p>
              </article>
            )) : <p className="text-xs text-muted">No learnings saved yet. Add one above; matching learnings are included in later Agent prompts for this workflow.</p>}
          </div>
        ) : (
          <div className="space-y-2 p-4">
            {artifacts.length ? artifacts.map((artifact) => (
              <article key={artifact.id} className="flex items-center justify-between gap-3 rounded border border-border p-3 text-xs">
                <div className="min-w-0"><div className="flex items-center gap-2 font-medium"><FileText size={13} /> {artifact.name}</div><p className="mt-1 text-muted">Run {artifact.run.slice(0, 8)} · {Number(artifact.size).toLocaleString()} bytes · SHA-256 {artifact.checksum.slice(0, 12)}…</p></div>
                <a className="shrink-0 underline" href={'/api/workflows/' + encodeURIComponent(workflowId) + '/artifacts/' + encodeURIComponent(artifact.id)}>Download</a>
              </article>
            )) : <p className="text-xs text-muted">No artifacts yet. Run an action such as Write artifact, Google reports, or Newsroom to create one.</p>}
          </div>
        )}
      </section>
    </>
  );
}
