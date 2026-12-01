import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, afterEach, expect, test, vi } from 'vitest';
import { createApp } from '../app';
import { openRunHistory } from '../run-history';
import { openVersions } from '../versions';
import type { Provider } from '../providers';
import { openInstanceSettings } from './instance';

const temp = mkdtempSync(join(tmpdir(), 'loop-settings-test-'));
let index = 0;
const testEnv = {
  LOOP_SETTINGS_KEY: 'a8'.repeat(32),
  LOOP_PROVIDER_ALLOWED_ORIGINS: 'http://models.internal:11434',
  OPENCODE_API_KEY: 'deployment-only-test-value',
  LOOP_EXECUTOR_SECRET_DEPLOYED: 'deployed-script-test-value',
};
const operator = 'operator-test-token';
const auth = { authorization: 'Bearer ' + operator, 'content-type': 'application/json' };

afterEach(() => vi.unstubAllGlobals());

function fixture(planner?: Provider) {
  const path = join(temp, String(++index) + '.sqlite');
  const settings = openInstanceSettings(path, testEnv);
  const versions = openVersions(path);
  const history = openRunHistory(path);
  const app = createApp(
    versions,
    history,
    operator,
    planner,
    undefined,
    { token: 'reader-token', workflowId: 'workflow-a' },
    undefined,
    undefined,
    undefined,
    undefined,
    'mock',
    undefined,
    settings,
  );
  return {
    path,
    settings,
    request: (url: string, method = 'GET', body?: unknown) =>
      app.request(url, {
        method,
        headers: auth,
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
    app,
    close() {
      settings.close();
      versions.close();
      history.close();
    },
  };
}

test('planning reads the latest saved guidance while older prompt snapshots survive a reset', async () => {
  const run = vi.fn<Provider['run']>(async () => ({
    status: 'success',
    summary: JSON.stringify({
      metric: { name: 'quality', direction: 'maximize' },
      entry: 'a',
      nodes: [{ id: 'a', type: 'agent', instructions: 'Draft a test', provider: 'mock' }],
      edges: [],
    }),
  }));
  const fx = fixture({ run });
  try {
    expect((await fx.app.request('/api/settings/prompts')).status).toBe(401);
    expect(
      (
        await fx.app.request('/api/settings/prompts', {
          headers: { authorization: 'Bearer reader-token' },
        })
      ).status,
    ).toBe(403);
    const route = '/api/settings/prompts/planner';
    expect(
      (
        await fx.request(route, 'PUT', {
          text: 'Start with verified sources.',
          expectedRevision: 0,
        })
      ).status,
    ).toBe(200);
    expect(
      (await fx.request(route, 'PUT', { text: 'Stale edit', expectedRevision: 0 })).status,
    ).toBe(409);
    const revision = fx.settings.prompts.revision();
    expect((await fx.request('/api/plan', 'POST', { goal: 'Draft a test' })).status).toBe(200);
    expect(run.mock.calls[0][0]).toContain('Start with verified sources.');
    expect(
      (await fx.request(route, 'PUT', { text: null, expectedRevision: revision })).status,
    ).toBe(200);
    expect(fx.settings.prompts.snapshot(revision).text.planner).toBe(
      'Start with verified sources.',
    );
  } finally {
    fx.close();
  }
});

test('credentials are encrypted, write-only, and scoped to their saved provider endpoint', async () => {
  const fx = fixture();
  const apiKey = 'generic-api-key-for-tests';
  const baseUrl = 'http://models.internal:11434/v1';
  const input = { name: 'Local', baseUrl, model: 'test-model', requiresKey: true };
  const initial = await fx.request('/api/settings/credentials');
  expect(await initial.text()).not.toContain(testEnv.OPENCODE_API_KEY);
  expect(
    (await fx.request('/api/settings/credentials/provider/opencode', 'PUT', { value: apiKey }))
      .status,
  ).toBe(409);
  expect(
    (
      await fx.request('/api/settings/providers/local', 'PUT', {
        ...input,
        baseUrl: 'http://unapproved.internal/v1',
      })
    ).status,
  ).toBe(400);
  expect((await fx.request('/api/settings/providers/local', 'PUT', input)).status).toBe(200);
  expect(
    (await fx.request('/api/settings/credentials/provider/local', 'PUT', { value: apiKey })).status,
  ).toBe(200);
  expect(
    (
      await fx.request('/api/settings/providers/local', 'PUT', {
        ...input,
        baseUrl: baseUrl + '/other',
      })
    ).status,
  ).toBe(400);
  expect(
    (
      await fx.request('/api/settings/credentials/script/LOCAL_API_KEY', 'PUT', {
        value: 'sample-script-secret',
      })
    ).status,
  ).toBe(200);
  expect(await (await fx.request('/api/executor/secrets')).json()).toEqual([
    'DEPLOYED',
    'LOCAL_API_KEY',
  ]);
  expect(await (await fx.request('/api/settings/credentials')).text()).not.toContain(apiKey);
  expect(
    (
      await fx.request('/api/settings/providers/roles', 'PUT', {
        planner: 'local',
        execution: 'local',
        judge: '',
      })
    ).status,
  ).toBe(200);
  fx.close();
  const db = new DatabaseSync(fx.path);
  expect(JSON.stringify(db.prepare('SELECT * FROM settings_credentials').all())).not.toContain(
    apiKey,
  );
  db.close();

  const reopened = openInstanceSettings(fx.path, testEnv);
  try {
    expect(reopened.credentials.scriptValues(['LOCAL_API_KEY'])).toEqual({
      LOCAL_API_KEY: 'sample-script-secret',
    });
    const request = vi.fn<typeof fetch>(async (url, options) => {
      expect(options?.headers).toMatchObject({ authorization: 'Bearer ' + apiKey });
      return new Response(
        JSON.stringify(
          String(url).endsWith('/models')
            ? { data: [{ id: 'test-model' }] }
            : { choices: [{ message: { content: 'Finished' } }] },
        ),
      );
    });
    vi.stubGlobal('fetch', request);
    expect(await reopened.providers.forRole('planner').models()).toMatchObject([
      { id: 'test-model' },
    ]);
    expect(
      await reopened.providers.forRole('execution').run('Work', AbortSignal.timeout(1000)),
    ).toMatchObject({ summary: 'Finished' });
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      baseUrl + '/models',
      baseUrl + '/chat/completions',
    ]);
  } finally {
    reopened.close();
  }
});

afterAll(() => rmSync(temp, { recursive: true, force: true }));
