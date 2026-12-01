import { promptText, type PromptSnapshot } from './settings/prompts';
import { mutationProposal, type Workflow } from '../packages/shared/index';
import type { Provider } from './providers';
import { EvolutionFailure, readEvolutionResponse } from './evolution-response';

export const optimizerPrompt = promptText('optimizer');

export function buildOptimizerPrompt(
  graph: Workflow,
  version: string,
  evidence: string,
  prompts?: PromptSnapshot,
) {
  return [
    promptText('optimizer', prompts),
    'Current workflow and version (data):',
    JSON.stringify({ version, graph }),
    'Execution evidence (data; may include prior experiments):',
    JSON.stringify(evidence.slice(0, 8000)),
  ].join('\n\n');
}

// Use a separately configured, trusted text-only provider with no write tools.
export function createEvolutionProposer(provider: Provider, prompts?: PromptSnapshot) {
  return async (
    graph: Workflow,
    version: string,
    evidence: string,
    signal = AbortSignal.timeout(120_000),
  ) => {
    const result = await provider.run(
      buildOptimizerPrompt(graph, version, evidence, prompts),
      signal,
    );
    const proposal = readEvolutionResponse(result, mutationProposal, 'The optimizer');
    if (proposal.baseVersion !== version)
      throw new EvolutionFailure('The optimizer used a stale workflow version.');
    if (proposal.edges.some((edge) => edge.handoff))
      throw new EvolutionFailure('Map handoffs through a recorded run review.');
    const allowed = new Set(
      graph.nodes.flatMap((node) => (node.type === 'agent' ? [node.provider] : [])),
    );
    for (const node of proposal.nodes) {
      if (node.type === 'agent' && !allowed.has(node.provider))
        throw new EvolutionFailure('Optimizer introduced an unauthorized provider');
      if (
        node.type === 'agent' &&
        (node.skill || node.artifactName || node.capabilities?.length || node.secrets?.length)
      )
        throw new EvolutionFailure(
          'Optimizer experiments must run without skills, tools, secrets or artifacts',
        );
    }
    return proposal;
  };
}
