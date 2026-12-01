import type { PromptSnapshot } from '../settings/prompts';
import { runArtifactReader } from '../execution/run-artifacts';
import type { Workflow } from '../../packages/shared/index';
import { start, step, type Cursor } from '../engine';
import { completeIteration, initialLoop, type LoopState } from '../loop';
import type { openRunHistory } from '../run-history';
import type { openScheduler } from '../scheduler';
import type { createActions } from './actions';
import type { Provider } from '../providers';
import type { openHandoffs } from '../handoffs';
import type { openMemory } from '../memory';
import type { openArtifacts } from '../artifacts';
import type { CapabilityRegistry } from '../executor/registry';
import { redactInput } from '../redact-input';
import { agentPromptLimit } from '../agent-prompt';

type Providers = Partial<Record<'mock' | 'codex' | 'opencode', Provider>>;
type Claim = NonNullable<ReturnType<ReturnType<typeof openScheduler>['claim']>>;

export async function executeClaim(
  claim: Claim,
  graph: Workflow,
  version: string,
  storedCursor: Cursor | undefined,
  history: ReturnType<typeof openRunHistory>,
  queue: ReturnType<typeof openScheduler>,
  actions: ReturnType<typeof createActions>,
  providers: Providers,
  resolveSkill?: (id: string) => Promise<string | undefined>,
  handoffs?: ReturnType<typeof openHandoffs>,
  memory?: ReturnType<typeof openMemory>,
  artifacts?: ReturnType<typeof openArtifacts>,
  capabilities?: CapabilityRegistry,
  prompts?: PromptSnapshot,
  handoffMapper?: () => Provider | undefined,
) {
  let cursor = storedCursor ?? start(graph, version);
  if (prompts) cursor = { ...cursor, promptRevision: prompts.revision };
  let loop: LoopState = cursor.loop ?? initialLoop();
  const previous = history.get(claim.id);
  const nextAt = queue.runtime.state(graph.id)?.nextAt ?? null;
  if (previous?.state === 'queued')
    history.beginQueued(claim.id, cursor.nodeId, Date.now(), nextAt);
  else if (!previous) history.start(graph.id, version, cursor.nodeId, Date.now(), claim.id, nextAt);
  const signal = AbortSignal.timeout(14 * 60 * 1000);
  const action = actions.forRun(graph.id, claim.id, signal);
  while (true) {
    const nodeId = cursor.nodeId;
    try {
      const result = await step(graph, version, cursor, {
        now: Date.now(),
        prompts,
        signal,
        providers,
        action,
        resolveSkill,
        searchLearnings: (query) =>
          (memory?.search(graph.id, query, 5) ?? []).map((row) => String(row.body)),
        readArtifacts: runArtifactReader((id) => artifacts?.get(graph.id, id), claim.id),
        handoffMapper,
        recordMappedHandoff: (inputNodeId, from, mapped) =>
          history.record(
            claim.id,
            {
              nodeId: inputNodeId,
              occurredAt: Date.now(),
              state: 'handoff',
              summary: redactInput(
                'Handoff from ' +
                  from +
                  ' · Fields: ' +
                  Object.keys(mapped.values).join(', ') +
                  (mapped.evidence ? ' · Evidence: ' + JSON.stringify(mapped.evidence) : ''),
              ).slice(0, 1000),
              artifacts: [],
            },
            'running',
            inputNodeId,
          ),
        recordAgentInput: (inputNodeId, input) =>
          history.record(
            claim.id,
            {
              nodeId: inputNodeId,
              occurredAt: Date.now(),
              state: 'input',
              summary: 'Input sent to the provider; common credential formats are redacted.',
              input: redactInput(input).slice(0, agentPromptLimit),
              artifacts: [],
            },
            'running',
            inputNodeId,
          ),
        toolsForAgent: (node) =>
          capabilities?.createTools(node.capabilities ?? [], {
            workflowId: graph.id,
            runId: claim.id,
            secrets: node.secrets ?? [],
            onEvent: (summary) =>
              history.record(
                claim.id,
                {
                  nodeId,
                  occurredAt: Date.now(),
                  state: 'tool',
                  summary: summary.slice(0, 1000),
                  artifacts: [],
                },
                'running',
                nodeId,
              ),
          }) ?? [],
        saveAgentOutput: (name, media, bytes) => {
          if (!artifacts) throw new Error('Artifact storage unavailable');
          return artifacts.save(graph.id, claim.id, name, media, bytes).id;
        },
      });
      cursor = result.cursor;
      let state = result.state;
      let summary = result.action?.summary ?? cursor.summary;
      handoffs?.save(graph.id, claim.id, nodeId, {
        summary: (summary || state).slice(0, 2000),
        nextActions: [],
        artifactIds: result.action?.artifacts ?? [],
        questions: [],
      });
      if (state === 'boundary') {
        if (graph.schedule.type !== 'continuous' || cursor.score === undefined) {
          state = 'succeeded';
          summary = 'Iteration complete';
        } else {
          loop = completeIteration(
            loop,
            cursor.score,
            { direction: graph.metric.direction },
            Date.now(),
          );
          cursor = { ...cursor, loop, steps: 0, score: undefined, outputs: {}, priorSteps: [] };
          state = loop.status === 'stopped' ? 'succeeded' : 'ready';
          summary = loop.reason ?? 'Continuing to the next iteration';
        }
      }
      history.record(
        claim.id,
        {
          nodeId,
          occurredAt: Date.now(),
          state: result.action?.outcome ?? state,
          summary: summary || state,
          artifacts: result.action?.artifacts ?? [],
        },
        state === 'ready' ? 'running' : state,
        state === 'ready' || state === 'waiting' ? cursor.nodeId : undefined,
      );
      if (state === 'ready') continue;
      if (state === 'waiting') queue.runtime.save(claim.id, cursor);
      queue.transition(claim.id, claim.lease, state, cursor.resumeAt);
      return;
    } catch {
      history.record(
        claim.id,
        {
          nodeId,
          occurredAt: Date.now(),
          state: 'blocked',
          summary:
            'Step failed. Check its configuration and reconcile any external effects before rerunning.',
          artifacts: [],
        },
        'blocked',
      );
      queue.transition(claim.id, claim.lease, 'blocked');
      return;
    }
  }
}
