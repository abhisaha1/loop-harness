import { RuntimeControls } from './runtime-controls';
import { ScheduleFields } from './schedule-fields';
import { Button } from '../components/ui/button';
import { inProgress, RunStatus } from './run-status';
import type { WorkspaceState } from './use-workspace';

import { Workflow, PanelLeft, ChevronRight, Play, PanelRight } from 'lucide-react';
export function WorkspaceHeader({
  setNav,
  name,
  message,
  goal,
  busy,
  nodes,
  save,
  version,
  schedule,
  setSchedule,
  metric,
  setMetric,
  selectedWorkflow,
  setSaved,
  load,
  currentRun,
  runs,
  trackRun,
  activityOpen,
  setActivityOpen,
  setTab,
}: WorkspaceState) {
  const archived = selectedWorkflow?.archived;
  const latestRun = runs[0] ?? currentRun;
  const pendingRun = runs.some((run) => inProgress(run.state));
  return (
    <>
      <div className="flex h-12 items-center gap-2 border-b border-border px-4 text-xs text-muted">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          aria-label="Open navigation"
          onClick={() => setNav(true)}
        >
          <PanelLeft size={16} />
        </Button>
        <Workflow size={14} /> Workflows <ChevronRight size={12} />
        <span className="truncate text-foreground">{name}</span>
      </div>
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight">{name}</h1>
            <span className="rounded border border-border px-1.5 py-0.5 text-[10px] text-muted">
              {archived ? 'In Trash' : (selectedWorkflow?.graph.status ?? 'Draft')}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">{goal}</p>
          {latestRun && (
            <div role="status" className="mt-2 text-sm">
              <RunStatus state={latestRun.state} step={latestRun.currentNode} />
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            aria-expanded={activityOpen}
            aria-controls="activity-panel"
            onClick={() => setActivityOpen(!activityOpen)}
          >
            <PanelRight size={14} /> Activity
          </Button>
          {!archived && (
            <>
              <Button
                disabled={busy || !nodes.length}
                variant="outline"
                size="sm"
                onClick={() => save(false)}
              >
                {selectedWorkflow ? 'Save changes' : 'Save workflow'}
              </Button>
              <Button
                disabled={
                  busy ||
                  !nodes.length ||
                  nodes.some(
                    (node) =>
                      node.data.spec &&
                      (node.data.spec.type !== 'agent' || node.data.spec.provider !== 'mock'),
                  )
                }
                size="sm"
                onClick={() => save(true)}
              >
                <Play size={13} /> Preview
              </Button>
              {selectedWorkflow && (
                <RuntimeControls
                  key={selectedWorkflow.graph.id}
                  workflow={selectedWorkflow}
                  pendingRun={pendingRun}
                  started={(id) => {
                    if (trackRun(selectedWorkflow.graph.id, selectedWorkflow.version, id)) {
                      setTab('Logs');
                      setActivityOpen(true);
                    }
                  }}
                  activated={(item) => {
                    setSaved((items) =>
                      items.map((existing) =>
                        existing.graph.id === item.graph.id ? item : existing,
                      ),
                    );
                    load(item);
                  }}
                />
              )}
            </>
          )}
        </div>
      </header>
      {message && (
        <p role="status" className="px-5 pb-2 text-sm text-muted">
          {message}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-border px-5 py-2 text-xs text-muted">
        <span>Version {version ? version.slice(0, 8) : '—'}</span>
        {selectedWorkflow && (
          <span className="select-all">Workflow ID {selectedWorkflow.graph.id}</span>
        )}
        {!archived && (
          <>
            <label>
              Metric{' '}
              <input
                className="rounded bg-sidebar p-1"
                value={metric.name}
                onChange={(event) => setMetric({ ...metric, name: event.target.value })}
              />
            </label>
            <label>
              Direction{' '}
              <select
                className="rounded bg-sidebar p-1"
                value={metric.direction}
                onChange={(event) =>
                  setMetric({ ...metric, direction: event.target.value as typeof metric.direction })
                }
              >
                <option value="maximize">Maximize</option>
                <option value="minimize">Minimize</option>
              </select>
            </label>
            <ScheduleFields schedule={schedule} change={setSchedule} />
          </>
        )}
      </div>
    </>
  );
}
