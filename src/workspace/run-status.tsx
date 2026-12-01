import { AlertCircle, CheckCircle2, Clock3, LoaderCircle, XCircle } from 'lucide-react';
import type { RunReceipt, StepReceipt } from './run-api';

export function inProgress(state?: string) {
  return state === 'queued' || state === 'running' || state === 'waiting';
}

export function stepStates(run: RunReceipt | null, events: StepReceipt[]) {
  const steps = new Map<string, string>();
  for (const event of events) {
    if (event.runId !== run?.id) continue;
    if (['ready', 'succeeded', 'boundary'].includes(event.state))
      steps.set(event.nodeId, 'succeeded');
    if (['failed', 'blocked', 'cancelled', 'waiting'].includes(event.state))
      steps.set(event.nodeId, event.state);
  }
  if (run?.currentNode && (run.state === 'running' || run.state === 'waiting'))
    steps.set(run.currentNode, run.state);
  return steps;
}

export function RunStatus({ state, step }: { state: string; step?: string | null }) {
  const Icon =
    state === 'running'
      ? LoaderCircle
      : state === 'succeeded'
        ? CheckCircle2
        : state === 'failed' || state === 'blocked'
          ? AlertCircle
          : state === 'cancelled'
            ? XCircle
            : Clock3;
  const color =
    state === 'running'
      ? 'text-sky-300'
      : state === 'succeeded'
        ? 'text-emerald-300'
        : state === 'failed' || state === 'blocked'
          ? 'text-red-300'
          : state === 'queued' || state === 'waiting'
            ? 'text-amber-300'
            : 'text-muted';
  return (
    <span className={'inline-flex min-w-0 items-center gap-1.5 ' + color}>
      <Icon
        aria-hidden="true"
        size={14}
        className={state === 'running' ? 'shrink-0 motion-safe:animate-spin' : 'shrink-0'}
      />
      <span className="truncate capitalize">
        {state}
        {step && ' · ' + step}
      </span>
    </span>
  );
}
