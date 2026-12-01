import { z } from 'zod';
import { workflow, type Workflow } from '../packages/shared/index';
import { EvolutionFailure } from './evolution-response';
import {
  agentSettingsChange,
  configureAgents,
  reviewInstructions as instructions,
  stepId,
  type AgentSettingsPreview,
} from './evolution-review-settings';
import { redactInput } from './redact-input';

export const reviewChange = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('update_prompt'), step: stepId, instructions }).strict(),
  z
    .object({
      kind: z.literal('add_step'),
      step: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/),
      after: stepId,
      instructions,
    })
    .strict(),
  z.object({ kind: z.literal('delete_step'), step: stepId }).strict(),
  agentSettingsChange,
]);

export type ReviewChange = z.infer<typeof reviewChange>;

export function validateReviewChange(graph: Workflow, input: unknown) {
  const parsed = reviewChange.safeParse(input);
  if (!parsed.success)
    throw new EvolutionFailure('The suggested step change has an invalid format.');
  const change = parsed.data;
  const target = 'step' in change ? graph.nodes.find((node) => node.id === change.step) : undefined;
  let agentSettings: AgentSettingsPreview[] | undefined;
  let { nodes, edges, entry } = graph;

  if (change.kind === 'configure_agents') {
    const update = configureAgents(graph, change);
    nodes = update.nodes;
    agentSettings = update.previews;
  } else if (change.kind === 'add_step') {
    if (target) throw new EvolutionFailure('The suggested new step already exists.');
    if (!nodes.some((node) => node.id === change.after))
      throw new EvolutionFailure('The insertion point does not exist.');
    const outgoing = edges.filter((edge) => edge.from === change.after);
    if (outgoing.length > 1 || outgoing.some((edge) => edge.when !== 'always'))
      throw new EvolutionFailure('Insert the new step after a step without a conditional branch.');
    nodes = [
      ...nodes,
      {
        id: change.step,
        type: 'agent',
        provider: 'opencode',
        instructions: change.instructions,
      },
    ];
    edges = [
      ...edges.filter((edge) => edge.from !== change.after),
      { from: change.after, to: change.step, when: 'always' },
      ...outgoing.map((edge) => ({ ...edge, from: change.step })),
    ];
  } else {
    if (!target || target.type !== 'agent')
      throw new EvolutionFailure('The suggestion must identify an existing agent step.');
    if (change.kind === 'update_prompt') {
      if (target.instructions.trim() === change.instructions)
        throw new EvolutionFailure('The suggestion does not change the prompt.');
      nodes = nodes.map((node) =>
        node.id === target.id ? { ...target, instructions: change.instructions } : node,
      );
    } else {
      if (target.artifactName)
        throw new EvolutionFailure('Removing this step would remove a declared workflow artifact.');
      const incoming = edges.filter((edge) => edge.to === target.id);
      const outgoing = edges.filter((edge) => edge.from === target.id);
      if (
        outgoing.length > 1 ||
        outgoing.some((edge) => edge.when !== 'always' || edge.to === target.id)
      )
        throw new EvolutionFailure('This step cannot be removed with a simple connection change.');
      const next = outgoing[0]?.to;
      if (!next && (entry === target.id || incoming.some((edge) => edge.when !== 'always')))
        throw new EvolutionFailure(
          'Removing this step would leave an entry or branch without a destination.',
        );
      nodes = nodes.filter((node) => node.id !== target.id);
      edges = edges.filter((edge) => edge.from !== target.id && edge.to !== target.id);
      if (next) {
        edges = [...edges, ...incoming.map((edge) => ({ ...edge, to: next }))];
        if (entry === target.id) entry = next;
      }
    }
  }

  const updated = workflow.safeParse({ ...graph, nodes, edges, entry });
  if (!updated.success)
    throw new EvolutionFailure(
      'This suggestion would leave an invalid or unreachable workflow step.',
    );
  const key = (edge: Workflow['edges'][number]) => JSON.stringify([edge.from, edge.when, edge.to]);
  const before = new Set(graph.edges.map(key));
  const after = new Set(updated.data.edges.map(key));
  return {
    graph: updated.data,
    change,
    preview: {
      currentInstructions: target?.type === 'agent' ? redactInput(target.instructions) : null,
      instructions: 'instructions' in change ? change.instructions : null,
      ...(agentSettings && { agentSettings }),
      addedEdges: updated.data.edges.filter((edge) => !before.has(key(edge))),
      removedEdges: graph.edges.filter((edge) => !after.has(key(edge))),
      entry: graph.entry === entry ? null : entry,
    },
  };
}

export type ReviewPreview = ReturnType<typeof validateReviewChange>['preview'];
