import { redactInput } from './redact-input';
import type { RunEvent } from './run-history';

export function recordedToolActivity(events: RunEvent[]) {
  const byStep = new Map<string, RunEvent[]>();
  for (const event of events) {
    if (event.state !== 'tool') continue;
    const receipts = byStep.get(event.nodeId) ?? [];
    receipts.push(event);
    byStep.set(event.nodeId, receipts);
  }
  return [...byStep].slice(0, 6).map(([step, receipts]) => {
    const metered = receipts.flatMap((event) => {
      const match = / · (\d+) chars · budget \d+\/\d+ chars\.$/.exec(event.summary);
      return match ? [{ event, chars: Number(match[1]) }] : [];
    });
    const largest = metered
      .sort((a, b) => b.chars - a.chars)
      .slice(0, 6)
      .map(({ event }) => event);
    const latest = receipts.slice(-3).filter((event) => !largest.includes(event));
    const show = (event: RunEvent) => redactInput(event.summary).slice(0, 200);
    const text = [
      `${receipts.length} recorded tool events, ${metered.length} with output size recorded.`,
      ...(largest.length ? ['Largest recorded raw results:', ...largest.map(show)] : []),
      ...(latest.length ? ['Other recent receipts:', ...latest.map(show)] : []),
    ].join('\n');
    return { step, text };
  });
}
