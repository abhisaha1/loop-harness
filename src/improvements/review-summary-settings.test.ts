import { Hono } from 'hono';
import { expect, test, vi } from 'vitest';
import { registerConnectionRoutes } from '../routes/settings-connections';
import { openInstanceSettings } from '../settings/instance';

test('Context summarization uses only its explicit provider assignment', async () => {
  const request = vi.fn<typeof fetch>(async (_url, init) => {
    expect(JSON.parse(String(init?.body)).model).toBe('local-summary-model');
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              notes: [{ text: 'Recorded timeout.', evidenceIds: ['failed.1'] }],
            }),
          },
        },
      ],
    });
  });
  vi.stubGlobal('fetch', request);
  const settings = openInstanceSettings(':memory:', {
    LOOP_PROVIDER_ALLOWED_ORIGINS: 'http://models.internal:8080',
  });
  const app = new Hono();
  registerConnectionRoutes(app, settings);
  const base = { planner: '', execution: '', judge: '' };
  const path = '/api/settings/providers';
  const save = (subpath: string, value: unknown) =>
    app.request(path + subpath, { method: 'PUT', body: JSON.stringify(value) });
  const summarize = (runId: string) =>
    settings.summarizeReview({
      runId,
      goal: 'Collect sources',
      focusedStep: 'collect',
      guidance: 'Extract facts.',
      excerpts: [
        {
          id: 'failed.1',
          kind: 'failure',
          step: 'collect',
          text: 'Timeout',
          context: { clippedForReview: false, captureLimitReached: false },
        },
      ],
      signal: AbortSignal.timeout(1000),
    });
  try {
    expect((await (await app.request(path)).json()).roles.summarizer).toBe('');
    expect(await summarize('one')).toBeUndefined();
    expect(request).not.toHaveBeenCalled();
    const connection = {
      name: 'Local summary',
      model: 'local-summary-model',
      baseUrl: 'http://models.internal:8080/v1',
      requiresKey: false,
    };
    expect((await save('/local', connection)).status).toBe(200);
    expect((await save('/roles', { ...base, summarizer: 'local' })).status).toBe(200);
    expect((await save('/roles', base)).status).toBe(200);
    expect((await (await app.request(path)).json()).roles.summarizer).toBe('local');
    expect(await summarize('one')).toEqual([
      { text: 'Recorded timeout.', evidenceIds: ['failed.1'] },
    ]);
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0][0]).toBe('http://models.internal:8080/v1/chat/completions');
    expect((await save('/roles', { ...base, summarizer: '' })).status).toBe(200);
    expect(await summarize('one')).toBeUndefined();
    expect(request).toHaveBeenCalledOnce();
  } finally {
    settings.close();
    vi.unstubAllGlobals();
  }
});
