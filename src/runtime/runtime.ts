import { handoffTools } from './handoff-tools';
import { improvementTester } from './test-improvement';
import type { openPromptStore } from '../settings/prompt-store';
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
import { recordCancelledRuns, recordInterruptedRuns } from './receipts';
import { workflowValidator } from './validate';
import { learningEvidence } from '../evolution-learning';
import { recordedRunReviewer } from './evolution-review';
import { reviewResourcesFor } from '../evolution-review-resources';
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
    secretNames?: string[] | (() => string[]);
    canUseProvider?: (id: 'codex' | 'opencode') => boolean;
    prompts?: ReturnType<typeof openPromptStore>;
    reviewProvider?: Provider;
    handoffMapper?: () => Provider | undefined;
    summarizeReview?: Parameters<typeof recordedRunReviewer>[1];
  } = {},
) {
  const actions = createActions(artifacts, options.collect, options.newsroom);
  recordInterruptedRuns(queue, history);
  let active: Promise<void> | undefined;
  let closed = false;

  function tick() {
    if (closed || active) return;
    try {
      const now = Date.now();
      for (const { version, graph } of versions.list()) {
        if (graph.status !== 'active') continue;
        queue.runtime.register(graph, version, now);
        const id = queue.runtime.enqueue(graph, now, false);
        if (id) history.queue(graph.id, version, id, now);
      }
      const claim = queue.claim(now);
      if (!claim) return;
      const details = queue.runtime.get(claim.id);
      const graph = details && versions.get(claim.workflowId, details.version);
      if (!graph || !details) {
        queue.transition(claim.id, claim.lease, 'blocked');
        return;
      }
      const prompts = options.prompts?.snapshot(
        details.cursor ? (details.cursor.promptRevision ?? 0) : undefined,
      );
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
        prompts,
        options.handoffMapper,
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
            const experiment = options.evolution.forRun(graph, prompts);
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
    if (!version || !graph || graph.status !== 'active' || versions.isArchived(id)) return;
    queue.runtime.register(graph, version, Date.now());
    const now = Date.now();
    const run = queue.runtime.enqueue(graph, now, true);
    if (run) history.queue(id, version, run, now);
    tick();
    return run;
  }
  const { skills, capabilities } = options;
  const reviewResources = reviewResourcesFor(skills, capabilities, actions.capabilities);
  const reviewServices = {
    resources: reviewResources,
    versions,
    history,
    artifacts,
    memory: options.memory,
    evolution: options.evolution,
    provider: options.reviewProvider ?? options.providers?.opencode,
    handoffMapper: options.handoffMapper,
    snapshot: options.prompts?.snapshot,
    busy: () => Boolean(active) || closed,
    reserve(work: Promise<unknown>) {
      const release = () => (active = undefined);
      active = work.then(release, release);
    },
  };
  const timer = setInterval(tick, 1000).unref();
  return {
    evolutionHistory: (id: string) => options.evolution?.history.list(id) ?? [],
    evolutionControls: options.evolution,
    review: recordedRunReviewer(reviewServices, options.summarizeReview),
    reviewResources,
    previewHandoff: handoffTools(reviewServices),
    testReview: improvementTester({
      ...reviewServices,
      executor: options.providers?.opencode,
      validate,
      skill: async (id) => (await options.skills?.get(id))?.content,
    }),
    promptRevision: options.prompts?.revision,
    canApplyReview: (id: string) => !closed && !active && !queue.runtime.hasPending(id),
    hasInProgress: (id: string) => queue.runtime.hasPending(id, false),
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
    cancelPending: (id: string, reason?: string) => recordCancelledRuns(queue, history, id, reason),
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
