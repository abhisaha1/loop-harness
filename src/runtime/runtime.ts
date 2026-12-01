import type { Workflow } from '../../packages/shared/index';
import type { openArtifacts } from '../artifacts';
import type { openRunHistory } from '../run-history';
import type { openVersions } from '../versions';
import type { openScheduler } from '../scheduler';
import type { Provider } from '../providers';
import type { SkillLibrary } from '../skills';
import type { openHandoffs } from '../handoffs';
import type { openMemory } from '../memory';
import type { createGoogleCollector } from '../connectors/google';
import type { Newsroom } from '../connectors/newsroom';
import { createActions } from './actions';
import { executeClaim } from './run';
import { workflowValidator } from './validate';
import { learningEvidence } from '../evolution-learning';
import { evolveCompletedRun } from './evolution';
import type { EvolutionControls } from '../evolution-config';
import type { CapabilityRegistry } from '../executor/registry';

export function createRuntime(
  versions: ReturnType<typeof openVersions>,
  history: ReturnType<typeof openRunHistory>,
  queue: ReturnType<typeof openScheduler>,
  artifacts: ReturnType<typeof openArtifacts>,
  options: {
    evolution?: EvolutionControls;
    providers?: Partial<Record<'mock' | 'codex' | 'opencode', Provider>>;
    collect?: ReturnType<typeof createGoogleCollector>;
    newsroom?: Newsroom;
    skills?: SkillLibrary;
    handoffs?: ReturnType<typeof openHandoffs>;
    memory?: ReturnType<typeof openMemory>;
    capabilities?: CapabilityRegistry;
    secretNames?: string[];
  } = {},
) {
  const actions = createActions(artifacts, options.collect, options.newsroom);
  for (const id of queue.runtime.interrupt()) {
    const receipt = history.get(id);
    if (receipt?.state === 'running' || receipt?.state === 'waiting') {
      history.record(
        id,
        {
          nodeId: receipt.currentNode ?? 'recovery',
          state: 'interrupted',
          occurredAt: Date.now(),
          artifacts: [],
          summary: 'Run interrupted. Review external receipts before starting a new run.',
        },
        'blocked',
      );
    }
  }
  let active: Promise<void> | undefined;
  let closed = false;

  function tick() {
    if (closed || active) return;
    try {
      const now = Date.now();
      for (const { version, graph } of versions.list()) {
        if (graph.status !== 'active') continue;
        queue.runtime.register(graph, version, now);
        queue.runtime.enqueue(graph, now, false);
      }
      const claim = queue.claim(now);
      if (!claim) return;
      const details = queue.runtime.get(claim.id);
      const graph = details && versions.get(claim.workflowId, details.version);
      if (!graph || !details) {
        queue.transition(claim.id, claim.lease, 'blocked');
        return;
      }
      active = executeClaim(
        claim,
        graph,
        details.version,
        details.cursor,
        history,
        queue,
        actions,
        options.providers ?? {},
        async (id) => (await options.skills?.get(id))?.content,
        options.handoffs,
        options.memory,
        artifacts,
        options.capabilities,
      )
        .catch(() => {
          queue.transition(claim.id, claim.lease, 'blocked');
          console.error('Workflow run could not save a receipt');
          return false;
        })
        .then(async (completed) => {
          if (
            completed === false ||
            !options.evolution ||
            history.get(claim.id)?.state !== 'succeeded'
          )
            return;
          try {
            const experiment = options.evolution.forRun(graph);
            if (!experiment) return;
            const mayContinue = () => !closed && !queue.runtime.state(graph.id)?.paused;
            const learning = options.memory?.latest(graph.id);
            const evidence =
              learning && learningEvidence(claim.id, learning, history.events(claim.id));
            await evolveCompletedRun(
              experiment,
              versions,
              graph,
              details.version,
              validate,
              mayContinue,
              evidence,
            );
          } catch {
            console.error('Workflow evolution could not save a receipt');
          }
        })
        .finally(() => {
          active = undefined;
        });
    } catch {
      console.error('Workflow scheduler could not dispatch');
    }
  }

  const validate = workflowValidator(actions.capabilities, options);
  function enqueue(id: string) {
    const version = versions.head(id);
    const graph = version && versions.get(id, version);
    if (!version || !graph || graph.status !== 'active') return;
    queue.runtime.register(graph, version, Date.now());
    const run = queue.runtime.enqueue(graph, Date.now(), true);
    tick();
    return run;
  }
  const timer = setInterval(tick, 1000);
  timer.unref();
  return {
    evolutionHistory: (id: string) => options.evolution?.history.list(id) ?? [],
    evolutionControls: options.evolution,
    latestLearning: (id: string) => options.memory?.latest(id),
    capabilities: actions.capabilities,
    validate,
    enqueue,
    state: queue.runtime.state,
    apply(graph: Workflow, version: string) {
      queue.runtime.register(graph, version, Date.now());
    },
    pause(id: string, paused: boolean) {
      queue.pause(id, paused);
    },
    cancelPending(id: string) {
      for (const runId of queue.cancelRuntimePending(id)) {
        const receipt = history.get(runId);
        if (receipt?.state !== 'waiting') continue;
        history.record(
          runId,
          {
            nodeId: receipt.currentNode ?? 'workflow',
            state: 'cancelled',
            summary: 'Waiting run cancelled because a new draft version was saved.',
            occurredAt: Date.now(),
            artifacts: [],
          },
          'cancelled',
        );
      }
    },
    async close() {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      await active;
      options.evolution?.close();
      queue.close();
      artifacts.close();
      options.handoffs?.close();
      options.memory?.close();
    },
  };
}
