import { useEffect, useState } from 'react';
import type { WorkspaceState } from './use-workspace';
import { RunPanel } from './run-panel';
import { NewsroomPanel } from './newsroom-panel';
import {
  fetchArtifacts,
  fetchHandoffs,
  fetchLearnings,
  saveLearning,
  type ArtifactRecord,
  type HandoffReceipt,
  type LearningRecord,
} from './run-api';
import { Terminal } from 'lucide-react';
import { ActivityOutputs } from './activity-outputs';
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
  const [loadedView, setLoadedView] = useState('');

  useEffect(() => {
    let current = true;
    setViewMessage('');
    const viewKey = workflowId + ':' + tab;
    if (loadedView !== viewKey) setLoadedView('');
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
          if (current) {
            setHandoffs(data);
            setLoadedView(viewKey);
          }
        }
        if (tab === 'Learnings') {
          const data = await fetchLearnings(workflowId);
          if (current) {
            setLearnings(data);
            setLoadedView(viewKey);
          }
        }
        if (tab === 'Artifacts') {
          const data = await fetchArtifacts(workflowId);
          if (current) {
            setArtifacts(data);
            setLoadedView(viewKey);
          }
        }
      } catch (error) {
        if (current) {
          setViewMessage(error instanceof Error ? error.message : 'Unable to load this view');
          setLoadedView(viewKey);
        }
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
      <section
        id="activity-panel"
        className="flex min-h-0 max-h-[38dvh] shrink-0 flex-col overflow-y-auto border-t border-border"
      >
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
        {viewMessage && (
          <p role="alert" className="px-5 py-3 text-xs text-amber-300">
            {viewMessage}
          </p>
        )}
        {!workflowId ? (
          <p className="px-5 py-5 text-xs text-muted">
            Save or select a workflow to inspect its outputs.
          </p>
        ) : tab === 'Logs' ? (
          <>
            <RunPanel runs={runs} events={runEvents} currentRun={currentRun} />
            <NewsroomPanel />
            <div className="flex items-center gap-2 px-5 py-3 text-xs text-muted">
              <Terminal size={14} /> {events.length ? 'Preview receipts' : 'No preview receipts.'}
            </div>
            {events.map((event, index) => (
              <div key={index} className="border-t border-border px-5 py-2 text-xs">
                <strong>
                  {event.nodeId} · {event.state}
                </strong>
                <p className="mt-1 whitespace-pre-wrap break-words text-muted">{event.summary}</p>
              </div>
            ))}
          </>
        ) : workflowId && loadedView !== workflowId + ':' + tab ? (
          <div className="flex items-center gap-2 px-5 py-5 text-xs text-muted" role="status">
            <span className="inline-flex h-4 w-4 animate-spin rounded-full border-2 border-violet-400 border-t-transparent" />
            Loading {tab.toLowerCase()}…
          </div>
        ) : workflowId ? (
          <ActivityOutputs
            tab={tab}
            workflowId={workflowId}
            handoffs={handoffs}
            learnings={learnings}
            artifacts={artifacts}
            runs={runs}
            learningDraft={learningDraft}
            setLearningDraft={setLearningDraft}
            addLearning={addLearning}
            savingLearning={savingLearning}
          />
        ) : null}
      </section>
    </>
  );
}
