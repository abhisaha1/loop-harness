import { attachHandoff, mapHandoff, preserveHandoffs } from './handoff/review-change';
import { connectionDiff } from './improvements/connection-diff';
import { markdownReport, useMarkdownReport } from './improvements/output-format';
import { addAgent, insertAgent, splitAgent } from './improvements/agent-structure';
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
import {
  emptyReviewResources,
  resourcesForReview,
  validateReviewResources,
  type ReviewResources,
} from './evolution-review-resources';
import {
  configureReviewAction,
  reviewActionChange,
  type ConnectorChangePreview,
} from './connectors/review-actions';
import {
  addAction,
  canReviewMoveAction,
  requestAccess,
  reviewConnector,
  switchAction,
} from './connectors/review-catalog';
import {
  changeHandoff,
  detachStep,
  insertStep,
  moveStep,
  reorderStep,
  reviseSkill,
  splitStep,
} from './improvements/graph-changes';
import {
  accessRequirement,
  changeWorkflowHandoff,
  reviseWorkflowSkill,
} from './improvements/resource-changes';

export const reviewChange = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('update_prompt'), step: stepId, instructions }).strict(),
  addAgent,
  z.object({ kind: z.literal('delete_step'), step: stepId }).strict(),
  agentSettingsChange,
  reviewActionChange,
  moveStep,
  splitStep,
  changeHandoff,
  mapHandoff,
  reviseSkill,
  switchAction,
  addAction,
  requestAccess,
  markdownReport,
]);
export type ReviewChange = z.infer<typeof reviewChange>;
export function validateReviewChange(
  graph: Workflow,
  input: unknown,
  catalog: ReviewResources = emptyReviewResources,
) {
  const parsed = reviewChange.safeParse(input);
  if (!parsed.success)
    throw new EvolutionFailure('The suggested step change has an invalid format.');
  const change = parsed.data;
  const resources = resourcesForReview(graph, catalog);
  const target = 'step' in change ? graph.nodes.find((node) => node.id === change.step) : undefined;
  let agentSettings: AgentSettingsPreview[] | undefined;
  let connector: ConnectorChangePreview | undefined;
  let skill: ReturnType<typeof reviseWorkflowSkill>['preview'] | undefined;
  let handoff: ReturnType<typeof changeWorkflowHandoff>['preview'] | undefined;
  let mappedHandoff: ReturnType<typeof attachHandoff>['preview'] | undefined;
  let requirement: ReturnType<typeof accessRequirement> | undefined;
  let updated = graph;
  const replace = (node: Workflow['nodes'][number]) => ({
    ...graph,
    nodes: graph.nodes.map((item) => (item.id === node.id ? node : item)),
  });

  if (change.kind === 'configure_agents') {
    const update = configureAgents(graph, change, resources);
    updated = { ...graph, nodes: update.nodes };
    agentSettings = update.previews;
  } else if (change.kind === 'configure_action') {
    if (target?.type !== 'action') throw new EvolutionFailure('Select an existing connector step.');
    const update = configureReviewAction(graph, target, change);
    updated = replace(update.node);
    connector = update.preview;
  } else if (change.kind === 'switch_action' || change.kind === 'add_action') {
    if (
      change.kind === 'switch_action' &&
      (target?.type !== 'action' || target.action === change.action)
    )
      throw new EvolutionFailure('Choose an existing action and a different connector.');
    if (change.kind === 'add_action' && target)
      throw new EvolutionFailure('The suggested new step already exists.');
    if (target?.type === 'action' && !canReviewMoveAction(target.action))
      throw new EvolutionFailure(
        'Changing a step with external writes requires a separate workflow edit.',
      );
    const node = reviewConnector(catalog.actions ?? [], change);
    updated =
      change.kind === 'add_action'
        ? {
            ...graph,
            ...insertStep(graph, node.id, change.before, change.after),
            nodes: [...graph.nodes, node],
          }
        : replace(node);
    connector = {
      step: node.id,
      action: node.action,
      settings: [
        {
          label: 'Connector',
          currentValue: target?.type === 'action' ? target.action : 'None',
          suggestedValue: node.action,
        },
      ],
    };
  } else if (change.kind === 'map_handoff') {
    ({ updated, preview: mappedHandoff } = attachHandoff(graph, change));
  } else if (change.kind === 'request_access') {
    requirement = accessRequirement(change, catalog);
  } else if (change.kind === 'move_step') {
    updated = { ...graph, ...reorderStep(graph, change) };
  } else if (change.kind === 'add_step') {
    const result = insertAgent(graph, change, resources);
    updated = result.updated;
    agentSettings = result.previews;
  } else {
    if (!target || target.type !== 'agent')
      throw new EvolutionFailure('The suggestion must identify an existing agent step.');
    if (change.kind === 'update_prompt') {
      if (target.instructions.trim() === change.instructions)
        throw new EvolutionFailure('The suggestion does not change the prompt.');
      updated = replace({ ...target, instructions: change.instructions });
    } else if (change.kind === 'markdown_report') {
      const report = useMarkdownReport(graph, target, change);
      updated = replace(report.node);
      agentSettings = [report.preview];
    } else if (change.kind === 'split_step') {
      const result = splitAgent(graph, target, change);
      updated = result.updated;
      agentSettings = result.previews;
    } else if (change.kind === 'change_handoff') {
      const result = changeWorkflowHandoff(graph, target, change);
      updated = replace(result.node);
      handoff = result.preview;
    } else if (change.kind === 'revise_skill') {
      validateReviewResources(target, resources);
      const result = reviseWorkflowSkill(target, change, catalog);
      updated = replace(result.node);
      skill = result.preview;
    } else {
      if (target.artifactName)
        throw new EvolutionFailure('Removing this step would remove a declared workflow artifact.');
      updated = detachStep(graph, target.id);
    }
  }

  if (change.kind !== 'map_handoff') preserveHandoffs(graph, updated);
  const validated = workflow.safeParse(updated);
  if (!validated.success)
    throw new EvolutionFailure(
      'This suggestion would leave an invalid step, handoff, or workflow connection.',
    );
  const changesInstructions = ['update_prompt', 'add_step', 'change_handoff'].includes(change.kind);
  return {
    graph: validated.data,
    change,
    preview: {
      currentInstructions:
        changesInstructions && target?.type === 'agent' ? redactInput(target.instructions) : null,
      instructions:
        changesInstructions && 'instructions' in change && change.instructions
          ? redactInput(change.instructions)
          : null,
      ...(agentSettings && { agentSettings }),
      ...(connector && { connector }),
      ...(skill && { skill }),
      ...(handoff && { handoff }),
      ...(requirement && { requirement }),
      ...(mappedHandoff && { mappedHandoff }),
      ...connectionDiff(graph, validated.data),
    },
  };
}

export type ReviewPreview = ReturnType<typeof validateReviewChange>['preview'];
