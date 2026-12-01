import type { openRunHistory } from '../run-history';
import type { openArtifacts } from '../artifacts';
import type { Handoff } from '../../packages/shared/handoff';
import type { Provider } from '../providers';
import type { PromptSnapshot } from '../settings/prompts';
import { redactInput } from '../redact-input';
import { runArtifactReader } from '../execution/run-artifacts';
import { handoffSample, resolveHandoff } from './source';

type History = ReturnType<typeof openRunHistory>;
type Artifacts = ReturnType<typeof openArtifacts>;

export type HandoffPreview = {
  source: string;
  sample: string;
  mapped?: string;
  evidence?: string;
  error?: string;
};

export function recordedHandoffInput(
  history: History,
  artifacts: Artifacts,
  workflow: string,
  run: string,
  from: string,
) {
  const item = history.get(run);
  if (!item || item.workflowId !== workflow || item.source !== 'native' || item.finishedAt === null)
    return;
  const event = [...history.events(run)]
    .reverse()
    .find(
      (entry) =>
        entry.nodeId === from &&
        !['input', 'tool', 'handoff', 'queued', 'running'].includes(entry.state),
    );
  if (!event) return;
  return {
    previous: { summary: event.summary, artifactIds: event.artifacts },
    read: runArtifactReader((id) => artifacts.get(workflow, id), run),
  };
}

export async function previewRecordedHandoff(
  input: NonNullable<ReturnType<typeof recordedHandoffInput>>,
  config: Handoff,
  signal: AbortSignal,
  mapper?: Provider,
  prompts?: PromptSnapshot,
): Promise<HandoffPreview> {
  const sample = handoffSample(config.source, input.previous, input.read);
  const result = await resolveHandoff(config, input.previous, input.read, signal, mapper, prompts);
  return {
    source: config.source.kind === 'artifact' ? config.source.name : 'Step output',
    sample: redactInput(sample ?? '').slice(0, 1600),
    ...(result.ok
      ? {
          mapped: redactInput(JSON.stringify(result.values, null, 2)),
          ...(result.evidence && {
            evidence: redactInput(JSON.stringify(result.evidence, null, 2)),
          }),
        }
      : { error: result.error }),
  };
}
