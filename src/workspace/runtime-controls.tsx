import { useEffect, useState } from 'react';
import { Button } from '../components/ui/button';
import type { SavedWorkflow } from './api';

type Schedule = { paused: boolean; nextAt: number | null };

export function RuntimeControls({
  workflow,
  activated,
  started,
  pendingRun,
}: {
  workflow: SavedWorkflow;
  activated: (item: SavedWorkflow) => void;
  started: (id: string) => void;
  pendingRun: boolean;
}) {
  const [schedule, setSchedule] = useState<Schedule>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState<string>();
  const active = workflow.graph.status === 'active';
  const endpoint = '/api/workflows/' + encodeURIComponent(workflow.graph.id);
  useEffect(() => {
    if (!active) return;
    let current = true;
    async function read() {
      try {
        const response = await fetch(endpoint + '/runtime');
        if (!response.ok) throw Error('Runtime unavailable');
        const data = await response.json();
        if (current) setSchedule(data);
      } catch {
        if (current) setMessage('Workflow runtime is unavailable.');
      }
    }
    void read();
    const timer = setInterval(read, 10000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [endpoint, active]);

  async function send(path: string, body?: object) {
    setBusy(path);
    setMessage('');
    try {
      const response = await fetch(endpoint + '/' + path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw Error(data?.error ?? 'Workflow runtime unavailable');
      if (path === 'activate') activated(data);
      if (path === 'schedule') setSchedule(data);
      if (path === 'run') {
        if (typeof data?.id !== 'string') throw Error('Run ID unavailable');
        started(data.id);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Request failed');
    } finally {
      setBusy(undefined);
    }
  }
  return (
    <div className="flex flex-wrap gap-2 items-center text-xs">
      {active ? (
        <>
          <Button
            size="sm"
            disabled={Boolean(busy) || !schedule || schedule.paused || pendingRun}
            onClick={() => void send('run')}
          >
            {busy === 'run' ? 'Starting…' : 'Run now'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={Boolean(busy) || !schedule}
            onClick={() => void send('schedule', { paused: !schedule?.paused })}
          >
            {schedule?.paused ? 'Resume' : 'Pause'}
          </Button>
          <span className="text-muted">
            {schedule?.paused
              ? 'Schedule paused'
              : schedule?.nextAt
                ? 'Next ' + new Date(schedule.nextAt).toLocaleString()
                : ''}
          </span>
        </>
      ) : (
        <Button
          size="sm"
          disabled={Boolean(busy)}
          onClick={() => void send('activate', { version: workflow.version })}
        >
          Activate saved version
        </Button>
      )}
      {message && <span role="status">{message}</span>}
    </div>
  );
}
