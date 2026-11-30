import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, test, vi } from 'vitest';
import { workflow } from '../../packages/shared/index';
import { createApp } from '../app';
import { openVersions } from '../versions';
import { openRunHistory } from '../run-history';
import { openArtifacts } from '../artifacts';
import { openScheduler } from '../scheduler';
import { createRuntime } from './runtime';
import { nextOccurrence } from './calendar';

const schedule = { type: 'daily', time: '09:00', timezone: 'Europe/Berlin' } as const;
const domain = 'example.com';
const row = (keys: string[]) => ({ keys, clicks: 1, impressions: 200, ctr: 0.005, position: 5 });
const snapshot = {
  domain,
  start: '2026-11-20',
  end: '2026-11-26',
  search: {
    days: Array.from({ length: 7 }, (_, index) => row(['2026-11-' + (20 + index)])),
    opportunities: [row(['https://example.com/story', 'fixture query'])],
  },
  adSense: {
    headers: [{ name: 'DOMAIN_NAME' }],
    rows: [{ cells: [{ value: domain }] }],
  },
};
const graph = workflow.parse({
  id: 'user-authored-workflow',
  goal: 'Find opportunities',
  metric: { name: 'briefs', direction: 'maximize' },
  status: 'draft',
  schedule,
  entry: 'metrics',
  nodes: [
    { id: 'metrics', type: 'action', action: 'google_report', input: { domain } },
    { id: 'rank', type: 'action', action: 'search_opportunity', input: { source: 'metrics' } },
    { id: 'write', type: 'action', action: 'newsroom_run', input: { mode: 'draft' } },
  ],
  edges: [
    { from: 'metrics', to: 'rank' },
    { from: 'rank', to: 'write' },
  ],
});

test('resolves the next local occurrence across both DST transitions', () => {
  const next = (date: string) =>
    new Date(nextOccurrence(schedule, Date.parse(date))!).toISOString();
  expect(next('2026-03-28T08:00:00Z')).toBe('2026-03-29T07:00:00.000Z');
  expect(next('2026-10-24T07:00:00Z')).toBe('2026-10-25T08:00:00.000Z');
  expect(next('2026-11-30T07:59:59Z')).toBe('2026-11-30T08:00:00.000Z');
});

test('activates a user-created graph, persists its output, blocks stale data and scopes Hermes reads', async () => {
  const root = mkdtempSync(join(tmpdir(), 'loop-runtime-'));
  const path = join(root, 'loop.sqlite');
  const versions = openVersions(path);
  const history = openRunHistory(path);
  const artifacts = openArtifacts(path, join(root, 'artifacts'));
  const collect = vi
    .fn()
    .mockResolvedValueOnce(snapshot)
    .mockResolvedValueOnce({
      ...snapshot,
      search: { ...snapshot.search, days: [] },
    });
  const newsroom = vi
    .fn()
    .mockResolvedValue({ completed: true, drafts: ['saved-draft'], publications: [] });
  const runtime = createRuntime(versions, history, openScheduler(path), artifacts, {
    collect,
    newsroom,
  });
  const app = createApp(
    versions,
    history,
    'owner',
    undefined,
    { runtime, artifacts },
    {
      token: 'reader',
      workflowId: graph.id,
    },
  );
  const base = '/api/workflows/' + graph.id;
  const auth = { authorization: 'Bearer owner', 'content-type': 'application/json' };
  try {
    expect(versions.list()).toHaveLength(0);
    const version = versions.activate(graph, undefined, true);
    const activated = await app.request(base + '/activate', {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ version }),
    });
    expect(activated.status).toBe(200);
    const run = await app.request(base + '/run', { method: 'POST', headers: auth });
    expect(run.status).toBe(202);
    const { id } = (await run.json()) as { id: string };
    await vi.waitFor(() => expect(history.get(id)?.state).toBe('succeeded'));
    const events = history.events(id);
    expect(events.map((event) => event.state)).toEqual(['fresh', 'brief_created', 'draft_created']);
    expect(collect.mock.calls[0][1]).toBe(domain);
    expect(newsroom).toHaveBeenCalledWith('draft', expect.any(AbortSignal));

    const reader = { authorization: 'Bearer reader' };
    expect((await app.request(base + '/runs/' + id, { headers: reader })).status).toBe(200);
    expect(
      (await app.request(base + '/artifacts/' + events[1].artifacts[0], { headers: reader }))
        .status,
    ).toBe(200);
    expect((await app.request(base + '/run', { method: 'POST', headers: reader })).status).toBe(
      403,
    );
    expect((await app.request('/api/workflows/other/runs', { headers: reader })).status).toBe(403);

    const failed = runtime.enqueue(graph.id)!;
    await vi.waitFor(() => expect(history.get(failed)?.state).toBe('blocked'));
    expect(history.events(failed).map((event) => event.state)).toEqual(['stale']);
    expect(newsroom).toHaveBeenCalledTimes(1);
  } finally {
    await runtime.close();
    history.close();
    versions.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('resumes a waiting user workflow after reopening SQLite', async () => {
  const root = mkdtempSync(join(tmpdir(), 'loop-timer-'));
  const path = join(root, 'loop.sqlite');
  const versions = openVersions(path);
  const history = openRunHistory(path);
  const open = () =>
    createRuntime(
      versions,
      history,
      openScheduler(path),
      openArtifacts(path, join(root, 'artifacts')),
    );
  const active = workflow.parse({
    ...graph,
    id: 'timer-example',
    status: 'active',
    schedule: { type: 'manual' },
    entry: 'wait',
    nodes: [
      { id: 'wait', type: 'timer', seconds: 1 },
      {
        id: 'note',
        type: 'action',
        action: 'record_note',
        input: { text: 'Continued after restart' },
      },
    ],
    edges: [{ from: 'wait', to: 'note' }],
  });
  let runtime = open();
  try {
    const version = versions.activate(active, undefined, true);
    runtime.apply(active, version);
    const id = runtime.enqueue(active.id)!;
    await vi.waitFor(() => expect(history.get(id)?.state).toBe('waiting'));
    await runtime.close();
    runtime = open();
    await vi.waitFor(() => expect(history.get(id)?.state).toBe('succeeded'), { timeout: 3000 });
    expect(history.list(active.id)).toHaveLength(1);
    expect(history.events(id).at(-1)?.summary).toBe('Continued after restart');
  } finally {
    await runtime.close();
    history.close();
    versions.close();
    rmSync(root, { recursive: true, force: true });
  }
});
