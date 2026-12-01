import { expect, test, vi } from 'vitest';
import { handoff } from '../../packages/shared/handoff';
import type { Provider } from '../providers';
import { extractHandoff } from './extract';
import { mapFields } from './map';

test('copies typed fields by pointer and omits unavailable optional fields', () => {
  const config = handoff.parse({
    mode: 'fields',
    source: { kind: 'summary' },
    fields: [
      { name: 'page_views', type: 'number', path: '/rows/0/page~1view' },
      { name: 'sampled', type: 'boolean', path: '/sampled' },
      { name: 'label', type: 'string', path: '/label', required: false },
    ],
  });
  if (config.mode !== 'fields') throw Error('Expected pointer mapping.');
  expect(mapFields(config, { rows: [{ 'page/view': 0 }], sampled: false, label: null })).toEqual({
    ok: true,
    values: { page_views: 0, sampled: false },
  });
  expect(mapFields(config, 'pageview')).toEqual({
    ok: false,
    error: 'Missing or invalid required fields: page_views (number), sampled (boolean).',
  });
});

test('extraction requires the assigned model, a supported value and exact source evidence', async () => {
  const config = handoff.parse({
    mode: 'extract',
    source: { kind: 'summary' },
    fields: [{ name: 'page_views', type: 'number', description: 'Number of page views' }],
  });
  if (config.mode !== 'extract') throw Error('Expected text extraction.');
  const signal = AbortSignal.timeout(1000);
  expect(await extractHandoff(config, 'pageview', signal)).toMatchObject({
    ok: false,
    error: expect.stringContaining('Select a Handoff mapper'),
  });
  const run = vi.fn<Provider['run']>();
  function reply(value: number, quote: string) {
    run.mockResolvedValueOnce({
      status: 'success',
      summary: JSON.stringify({ fields: [{ name: 'page_views', value, quote }] }),
    });
  }
  reply(1240, '1,240');
  expect(await extractHandoff(config, '1,240 page views', signal, { run })).toEqual({
    ok: true,
    values: { page_views: 1240 },
    evidence: { page_views: '1,240' },
  });
  reply(240, '240');
  expect(await extractHandoff(config, '1,240 page views', signal, { run })).toMatchObject({
    ok: false,
  });
  reply(1240, '1,240');
  expect(await extractHandoff(config, 'pageview', signal, { run })).toMatchObject({ ok: false });
  expect(run.mock.calls.every((args) => args[2]?.length === 0)).toBe(true);
});
