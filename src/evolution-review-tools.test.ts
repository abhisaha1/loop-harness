import { expect, test } from 'vitest';
import { recordedToolActivity } from './evolution-review-tools';
import type { RunEvent } from './run-history';

test('includes high-cost calls that would be missed by sampling only the latest receipts', () => {
  const events = [
    'Bash snapshot completed. 991 ms · 8000 chars · budget 8000/12000 chars.',
    'Bash open example.test completed. 65 ms · 40 chars · budget 8040/12000 chars.',
    'Tool completed.',
    'Bash get text completed. 160 ms · 4000 chars · budget 12000/12000 chars.',
    'Bash get url completed. 5 ms · 70 chars · budget 12000/12000 chars.',
  ].map(
    (summary, occurredAt): RunEvent => ({
      summary,
      occurredAt,
      nodeId: 'research',
      runId: 'recorded-run',
      state: 'tool',
      artifacts: [],
    }),
  );
  const [record] = recordedToolActivity(events);
  expect(record.text).toContain('5 recorded tool events, 4 with output size recorded.');
  expect(record.text).toContain('Largest recorded raw results:\n' + events[0].summary);
  expect(record.text).toContain('Other recent receipts:\nTool completed.');
  expect(record.text.split(events[3].summary)).toHaveLength(2);
});
