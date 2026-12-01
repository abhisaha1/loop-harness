import { useEffect, useState } from 'react';
import type { WorkspaceState } from './use-workspace';
import { ActivityLogs } from './activity-logs';
import {
  fetchArtifacts,
  fetchHandoffs,
  fetchLearnings,
  saveLearning,
  type ArtifactRecord,
  type HandoffReceipt,
  type LearningRecord,
} from './run-api';
import { ActivityOutputs } from './activity-outputs';
import { ActivityFrame } from './activity-frame';
import { RunOverview } from './run-overview';
export function ActivityPanel({
  tab,
  setTab,
  events,
  runs,
  runEvents,
  currentRun,
  selectedWorkflow,
  activityOpen,
  setActivityOpen,
  selectRun,
  setSelected,
  historyError,
}: WorkspaceState) {
  const workflowId = selectedWorkflow?.graph.id;
  const [handoffs, setHandoffs] = useState<HandoffReceipt[]>([]);
  const [learnings, setLearnings] = useState<LearningRecord[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactRecord[]>([]);
  const [learningDraft, setLearningDraft] = useState('');
  const [viewMessage, setViewMessage] = useState('');
  const [savingLearning, setSavingLearning] = useState(false);
  const [loadedView, setLoadedView] = useState('');
  const [stepFilter, setStepFilter] = useState<{ run: string; step: string }>();
  const runId = currentRun?.id;
  const filter = stepFilter?.run === runId ? stepFilter?.step : undefined;
  const viewKey = workflowId + ':' + (tab === 'Learnings' ? '' : (runId ?? '')) + ':' + tab;
  function showStep(id: string) {
    if (!runId) return;
    setSelected(id);
    setStepFilter({ run: runId, step: id });
    setTab('Logs');
  }

  useEffect(() => {
    let current = true;
    setViewMessage('');
    if (loadedView !== viewKey) setLoadedView('');
    if (!activityOpen || !workflowId || tab === 'Logs') {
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
          const data = runId ? await fetchHandoffs(workflowId, runId) : [];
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
          const data = runId
            ? (await fetchArtifacts(workflowId)).filter((item) => item.run === runId)
            : [];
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
  }, [workflowId, tab, runId, viewKey, currentRun?.updatedAt, activityOpen]);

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
    <ActivityFrame open={activityOpen} close={() => setActivityOpen(false)}>
      {workflowId && (
        <RunOverview
          runs={runs}
          run={currentRun}
          events={runEvents}
          selectRun={selectRun}
          selectStep={showStep}
          viewError={showStep}
        />
      )}
      {historyError && (
        <p role="status" className="px-4 py-2 text-sm text-amber-300">
          {historyError}
        </p>
      )}
      <nav className="flex shrink-0 overflow-x-auto border-b border-border bg-background px-1">
        {['Logs', 'Handoffs', 'Learnings', 'Artifacts'].map((t) => (
          <button
            key={t}
            className={
              'whitespace-nowrap px-3 py-2.5 text-xs ' +
              (tab === t ? 'border-b border-primary text-foreground' : 'text-muted')
            }
            aria-current={tab === t ? 'true' : undefined}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-y-auto">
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
          <ActivityLogs
            run={currentRun}
            events={runEvents}
            filter={filter}
            clearFilter={() => setStepFilter(undefined)}
            preview={events}
            showNewsroom={!selectedWorkflow?.archived}
          />
        ) : workflowId && loadedView !== viewKey ? (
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
      </div>
    </ActivityFrame>
  );
}
