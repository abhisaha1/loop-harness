import type { z } from 'zod';
import type { Workflow } from '../../packages/shared/index';
import type { AgentNode } from '../engine';
import type { ReviewResources } from '../evolution-review-resources';
import { EvolutionFailure } from '../evolution-response';
import { redactInput } from '../redact-input';
import type { requestAccess } from '../connectors/review-catalog';
import type { changeHandoff, reviseSkill } from './graph-changes';

export function reviseWorkflowSkill(
  node: AgentNode,
  change: z.infer<typeof reviseSkill>,
  catalog: ReviewResources,
) {
  const installed = catalog.skills.find((skill) => skill.id === node.skill);
  if (!installed || !node.skill)
    throw new EvolutionFailure(
      'Attach an installed skill to this step before proposing a revision.',
    );
  const previous = node.skillRevision;
  if (previous?.mode === change.mode && previous.instructions === change.instructions)
    throw new EvolutionFailure('The skill revision is unchanged.');
  return {
    node: {
      ...node,
      skillRevision: { source: node.skill, mode: change.mode, instructions: change.instructions },
    },
    preview: {
      step: node.id,
      name: installed.name,
      mode: change.mode,
      current: redactInput(
        previous?.instructions ?? (catalog.skillContent?.[installed.id] || ''),
      ).slice(0, 4500),
      proposed: redactInput(change.instructions),
    },
  };
}

export function changeWorkflowHandoff(
  graph: Workflow,
  node: AgentNode,
  change: z.infer<typeof changeHandoff>,
) {
  if (
    !graph.edges.some((edge) => edge.from === change.from && edge.to === node.id) ||
    node.id === graph.entry ||
    change.from === node.id
  )
    throw new EvolutionFailure('Select an immediately preceding step as the handoff source.');
  if (
    node.handoffFrom === change.from &&
    (!change.instructions || change.instructions === node.instructions)
  )
    throw new EvolutionFailure('The handoff is unchanged.');
  const updated = {
    ...node,
    handoffFrom: change.from,
    instructions: change.instructions ?? node.instructions,
  };
  return {
    node: updated,
    preview: { step: node.id, source: change.from, previous: node.handoffFrom ?? null },
  };
}

export function accessRequirement(change: z.infer<typeof requestAccess>, catalog: ReviewResources) {
  if (change.resource === 'capability') {
    const capability = catalog.capabilities.find((item) => item.id === change.id);
    if (!capability) throw new EvolutionFailure('Select a known executor capability.');
    return { label: capability.name, available: capability.available, resource: change.resource };
  }
  const action = catalog.actions?.find((item) => item.id === change.id);
  if (!action || (change.resource === 'external_write' && action.effect !== 'external write'))
    throw new EvolutionFailure('Select a known integration that matches the requested access.');
  return { label: action.label, available: action.available, resource: change.resource };
}
