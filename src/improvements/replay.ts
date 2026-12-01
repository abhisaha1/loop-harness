import { hasActionReplay } from '../connectors/review-catalog';
import { randomUUID } from 'node:crypto';
import type { Workflow } from '../../packages/shared/index';
import { start, step } from '../engine';
import { agentArtifactContext } from '../agent-artifact';
import { replayActions, type RecordedActionCase } from '../connectors/replay-actions';
import { EvolutionFailure } from '../evolution-response';
import type { Provider } from '../providers';
import type { PromptSnapshot } from '../settings/prompts';
import { redactInput } from '../redact-input';

type ReplayOptions = {
  executor?: Provider;
  skill: (id: string) => Promise<string | undefined>;
  prompts?: PromptSnapshot;
  signal: AbortSignal;
};

export function checkReplay(graph: Workflow, executor: Provider | undefined) {
  if (graph.schedule.type === 'continuous')
    throw new EvolutionFailure('Replay requires a workflow with a single run boundary.');
  for (const node of graph.nodes) {
    if (
      node.type === 'timer' ||
      (node.type === 'action' && !hasActionReplay(node.action)) ||
      (node.type === 'agent' &&
        (node.provider === 'codex' ||
          (node.provider === 'opencode' && !executor) ||
          node.capabilities?.length ||
          node.secrets?.length))
    ) {
      throw new EvolutionFailure(
        'Replay coverage is missing for step ' +
          node.id +
          '. Live tools and writes are never invoked.',
      );
    }
  }
}

function temporaryArtifacts() {
  const values = new Map<
    string,
    {
      metadata: { workflow: string; run: string; name: string; media: string };
      bytes: Buffer;
    }
  >();
  return {
    save(workflow: string, run: string, name: string, media: string, bytes: Buffer) {
      if (bytes.length > 128 * 1024 || values.size >= 64)
        throw new EvolutionFailure('Replay artifact limits were reached.');
      const id = randomUUID();
      values.set(id, { metadata: { workflow, run, name, media }, bytes });
      return { id, size: bytes.length, checksum: '' };
    },
    get(workflow: string, id: string) {
      const record = values.get(id);
      return record?.metadata.workflow === workflow ? record : undefined;
    },
  };
}

export async function replayImprovement(
  graph: Workflow,
  fixture: RecordedActionCase & { input: string },
  options: ReplayOptions,
) {
  const version = 'improvement-replay';
  let cursor = start(graph, version);
  const storage = temporaryArtifacts();
  const action = replayActions(fixture, storage, options.signal);
  const steps: { step: string; state: string; output: string }[] = [];
  if (fixture.input)
    cursor.priorSteps = [{ nodeId: 'evaluation fixture', summary: fixture.input, artifactIds: [] }];
  function readArtifacts(ids: string[]) {
    return ids.flatMap((id) => {
      const record = storage.get(graph.id, id);
      return record
        ? [
            {
              name: record.metadata.name,
              content: agentArtifactContext(record.metadata.media, record.bytes.toString('utf8')),
            },
          ]
        : [];
    });
  }
  for (let count = 0; count < 32; count++) {
    options.signal.throwIfAborted();
    const id = cursor.nodeId;
    const result = await step(graph, version, cursor, {
      now: fixture.startedAt,
      prompts: options.prompts,
      signal: options.signal,
      providers: { opencode: options.executor },
      action,
      resolveSkill: options.skill,
      readArtifacts,
      saveAgentOutput: (name, media, bytes) =>
        storage.save(graph.id, fixture.runId, name, media, bytes).id,
    });
    options.signal.throwIfAborted();
    cursor = result.cursor;
    const attachments = readArtifacts(result.action?.artifacts ?? []);
    const output = redactInput(
      [cursor.summary, ...attachments.map(({ name, content }) => name + ': ' + content)].join('\n'),
    );
    steps.push({ step: id, state: result.state, output: output.slice(0, 1800) });
    if (result.state !== 'ready')
      return {
        state: result.state,
        steps: steps.length,
        trace: steps.slice(-8),
        output: output.slice(0, 5000),
      };
  }
  throw new EvolutionFailure('Replay reached its step limit.');
}
