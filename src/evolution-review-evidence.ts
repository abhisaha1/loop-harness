import { artifactLearnings } from './artifact-learnings';
import { agentPromptLimit } from './agent-prompt';
import { recordedToolActivity } from './evolution-review-tools';
import type { openArtifacts } from './artifacts';
import type { openMemory } from './memory';
import { redactInput } from './redact-input';
import type { RunEvent } from './run-history';

export type EvidenceContext = { clippedForReview: boolean; captureLimitReached: boolean };
export type ReviewEvidence = {
  id: string;
  step: string;
  kind: string;
  text: string;
  context: EvidenceContext;
};

export function reviewExcerpts(sources: ReviewEvidence[]) {
  return sources.flatMap(({ id, text, ...source }) => {
    const excerpts = [];
    let remaining = text;
    while (remaining) {
      let end = Math.min(remaining.length, 550);
      if (end < remaining.length) {
        const boundary = Math.max(
          remaining.lastIndexOf('\n', end),
          remaining.lastIndexOf('. ', end),
        );
        if (boundary >= 250) end = boundary + 1;
        else {
          const space = remaining.lastIndexOf(' ', end);
          if (space >= 250) end = space;
        }
      }
      const excerpt = remaining.slice(0, end).trim();
      remaining = remaining.slice(end).trimStart();
      if (excerpt)
        excerpts.push({ ...source, id: id + '.' + (excerpts.length + 1), text: excerpt });
    }
    return excerpts;
  });
}

export function recordedReviewEvidence(
  workflowId: string,
  runId: string,
  events: RunEvent[],
  artifacts: ReturnType<typeof openArtifacts>,
  memory?: ReturnType<typeof openMemory>,
  connectorSteps?: ReadonlySet<string>,
) {
  const sources: ReviewEvidence[] = [];
  const learnings: { source: string; text: string }[] = [];
  function source(
    step: string,
    kind: string,
    value: string,
    limit: number,
    captureLimitReached = false,
  ) {
    const captured = redactInput(value).trim();
    if (captured)
      sources.push({
        id: 'output-' + (sources.length + 1),
        step,
        kind,
        text: captured.slice(0, limit),
        context: { clippedForReview: captured.length > limit, captureLimitReached },
      });
  }
  for (const event of events
    .filter((item) => ['failed', 'blocked', 'held', 'stale', 'unknown'].includes(item.state))
    .slice(-4)) {
    source(event.nodeId, 'failure', event.summary, 3000);
  }
  for (const event of events.filter((item) => item.input).slice(-8)) {
    source(
      event.nodeId,
      'provider input',
      event.input!,
      2200,
      event.input!.length >= agentPromptLimit,
    );
  }
  for (const { step, text } of recordedToolActivity(events)) {
    source(step, 'tool activity', text, 2000);
  }
  const outputs = events.filter((event) => ['ready', 'succeeded'].includes(event.state));
  const recentOutputs = outputs.slice(-8);
  const perOutput = Math.min(4000, Math.floor(12000 / Math.max(1, recentOutputs.length)));
  for (const event of recentOutputs)
    source(event.nodeId, 'step output', event.summary, perOutput, event.summary.length >= 4000);

  const outcomes = new Set<string>();
  for (const event of [...events].reverse()) {
    if (
      !connectorSteps?.has(event.nodeId) ||
      ['input', 'tool'].includes(event.state) ||
      outcomes.has(event.nodeId)
    )
      continue;
    outcomes.add(event.nodeId);
    source(event.nodeId, 'connector outcome', event.state + ': ' + event.summary, 500);
  }

  const references = events.flatMap((event) =>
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
      const output = { ...(value as Record<string, unknown>) };
      delete output.workflow_learnings;
      source(reference.step, 'JSON artifact', JSON.stringify(output), 3800);
      for (const text of artifactLearnings(value).slice(0, 5))
        learnings.push({ source: 'Proposed in the artifact', text: text.slice(0, 500) });
    } else source(reference.step, 'JSON artifact', text, 3800);
  }
  const saved = (memory?.list(workflowId) ?? []).slice(0, 3).map((row) => ({
    source: 'Saved learning',
    text: redactInput(String(row.body)).slice(0, 500),
  }));
  return { sources, learnings: [...saved, ...learnings].slice(0, 8) };
}
