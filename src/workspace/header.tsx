import { Button } from '../components/ui/button';
import type { WorkspaceState } from './use-workspace';

import { Workflow, PanelLeft, ChevronRight, Play, Pause, Square, Clock } from 'lucide-react';
export function WorkspaceHeader({
  setNav,
  name,
  goal,
  busy,
  nodes,
  save,
  version,
  schedule,
  setSchedule,
}: WorkspaceState) {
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
              Draft
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">{goal}</p>
        </div>
        <div className="flex gap-1">
          <Button
            disabled={busy || !nodes.length}
            variant="outline"
            size="sm"
            onClick={() => save(false)}
          >
            Save draft copy
          </Button>
          <Button disabled={busy || !nodes.length} size="sm" onClick={() => save(true)}>
            <Play size={13} /> Preview
          </Button>
          <Button disabled variant="ghost" size="icon" aria-label="Pause">
            <Pause size={14} />
          </Button>
          <Button disabled variant="ghost" size="icon" aria-label="Stop">
            <Square size={13} />
          </Button>
        </div>
      </header>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-y border-border px-5 py-2 text-xs text-muted">
        <span>Version {version ? version.slice(0, 8) : '—'}</span>
        <span>Iteration —</span>
        <span>Metric: relevance</span>
        <label className="flex items-center gap-2">
          <Clock size={13} />
          <select
            className="rounded bg-sidebar px-1 py-1 text-foreground"
            value={schedule}
            onChange={(e) => setSchedule(e.target.value)}
          >
            {['Manual', 'Continuous', 'Interval', 'Daily', 'Cron'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
    </>
  );
}
