import type { openArtifacts } from './artifacts';
import type { openMemory } from './memory';
import { redactInput } from './redact-input';
import type { RunEvent } from './run-history';

export type ReviewEvidence = { id: string; step: string; kind: string; text: string };

export function recordedReviewEvidence(
  workflowId: string,
  runId: string,
  events: RunEvent[],
  artifacts: ReturnType<typeof openArtifacts>,
  memory?: ReturnType<typeof openMemory>,
) {
  const sources: ReviewEvidence[] = [];
  const learnings: { source: string; text: string }[] = [];
  function source(step: string, kind: string, value: string, limit: number) {
    const text = redactInput(value).trim().slice(0, limit);
    if (text) sources.push({ id: 'output-' + (sources.length + 1), step, kind, text });
  }
  for (const event of events.filter((item) => item.input).slice(-8)) {
    source(event.nodeId, 'provider input', event.input!, 2200);
  }
  const outputs = events.filter((event) => ['ready', 'succeeded'].includes(event.state));
  for (const event of outputs.slice(-8)) source(event.nodeId, 'step output', event.summary, 1200);

  const references = outputs.flatMap((event) =>
    event.artifacts.map((id) => ({ id, step: event.nodeId })),
  );
  for (const reference of references.slice(-3)) {
    const artifact = artifacts.get(workflowId, reference.id);
    if (artifact?.metadata.run !== runId || artifact.bytes.length > 64 * 1024) continue;
    const text = artifact.bytes.toString('utf8');
    if (!String(artifact.metadata.name).toLowerCase().endsWith('.json')) {
      source(reference.step, 'artifact', text, 3800);
      continue;
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      source(reference.step, 'artifact', text, 3800);
      continue;
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const { workflow_learnings, ...output } = value as Record<string, unknown>;
      source(reference.step, 'JSON artifact', JSON.stringify(output), 3800);
      if (Array.isArray(workflow_learnings)) {
        for (const learning of workflow_learnings
          .filter((item) => typeof item === 'string')
          .slice(0, 5))
          learnings.push({
            source: 'Proposed in the artifact',
            text: redactInput(learning).slice(0, 500),
          });
      }
    } else source(reference.step, 'JSON artifact', text, 3800);
  }
  const saved = (memory?.list(workflowId) ?? []).slice(0, 3).map((row) => ({
    source: 'Saved learning',
    text: redactInput(String(row.body)).slice(0, 500),
  }));
  return { sources, learnings: [...saved, ...learnings].slice(0, 8) };
}
