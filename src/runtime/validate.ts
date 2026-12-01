import type { Workflow } from '../../packages/shared/index';
import { actionInputs } from '../../packages/shared/action-input';
import type { Provider } from '../providers';
import type { CapabilityRegistry } from '../executor/registry';
import type { Newsroom } from '../connectors/newsroom';
import type { createActions } from './actions';

export function workflowValidator(
  actions: ReturnType<typeof createActions>['capabilities'],
  options: {
    providers?: Partial<Record<'mock' | 'codex' | 'opencode', Provider>>;
    capabilities?: CapabilityRegistry;
    secretNames?: string[];
    newsroom?: Newsroom;
  },
) {
  return function validate(graph: Workflow) {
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
      if (!actions[node.action]) throw Error('Connector unavailable for step ' + node.id);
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
  };
}
