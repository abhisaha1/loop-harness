import type { Workflow } from '../../packages/shared/index';
import { actionInputs } from '../../packages/shared/action-input';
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
import type { CapabilityRegistry } from '../executor/registry';

export function createRuntime(
  versions: ReturnType<typeof openVersions>,
  history: ReturnType<typeof openRunHistory>,
  queue: ReturnType<typeof openScheduler>,
  artifacts: ReturnType<typeof openArtifacts>,
  options: {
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
        })
        .finally(() => {
          active = undefined;
        });
    } catch {
      console.error('Workflow scheduler could not dispatch');
    }
  }

  function validate(graph: Workflow) {
    if (graph.schedule.type === 'cron')
      throw Error('Use a manual, daily, interval or continuous schedule');
    for (const node of graph.nodes) {
      if (node.type === 'agent' && node.provider !== 'mock' && !options.providers?.[node.provider])
        throw Error('Provider unavailable for step ' + node.id);
      if (node.type === 'agent' && node.capabilities?.length) {
        if (node.provider !== 'opencode')
          throw Error(
            'Executor capabilities require the OpenCode tool-call provider for step ' + node.id,
          );
        if (!options.capabilities)
          throw Error('Executor capabilities are unavailable for step ' + node.id);
        options.capabilities.validate(node.capabilities);
      }
      if (node.type === 'agent') {
        const secrets = node.secrets ?? [];
        if (secrets.some((name) => !options.secretNames?.includes(name)))
          throw Error('A selected executor secret is not configured for step ' + node.id);
        if (secrets.length && !node.capabilities?.includes('scripts'))
          throw Error('Secrets can only be granted to a scripts capability on step ' + node.id);
      }
      if (node.type !== 'action') continue;
      if (!actions.capabilities[node.action])
        throw Error('Connector unavailable for step ' + node.id);
      if (
        node.action === 'newsroom_run' &&
        node.input.mode === 'publish' &&
        !options.newsroom?.allowsPublish
      )
        throw Error('Publishing is disabled for step ' + node.id);
      if (!actionInputs[node.action].safeParse(node.input).success)
        throw Error('Check inputs for step ' + node.id);
      if (
        node.action === 'search_opportunity' &&
        !graph.nodes.some(
          (source) =>
            source.id === node.input.source &&
            source.type === 'action' &&
            source.action === 'google_report',
        )
      )
        throw Error('Select a Google report step for ' + node.id);
    }
  }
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
      queue.close();
      artifacts.close();
      options.handoffs?.close();
      options.memory?.close();
    },
  };
}
