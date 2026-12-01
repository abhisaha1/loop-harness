import { listReviewActions, type ReviewAction } from './connectors/review-catalog';
import { node, type Workflow } from '../packages/shared/index';
import type { CapabilityRegistry } from './executor/registry';
import type { SkillLibrary, SkillSummary } from './skills';
import { EvolutionFailure } from './evolution-response';
import { redactInput } from './redact-input';

type Agent = Extract<Workflow['nodes'][number], { type: 'agent' }>;
export type ReviewResources = {
  skills: Pick<SkillSummary, 'id' | 'name' | 'description' | 'tools'>[];
  capabilities: ReturnType<CapabilityRegistry['list']>;
  actions?: ReviewAction[];
  skillContent?: Record<string, string>;
};

const agent = node.options[0].shape;
export const reviewResourceFields = { skill: agent.skill, capabilities: agent.capabilities };
export const emptyReviewResources: ReviewResources = { skills: [], capabilities: [] };

export async function listReviewResources(
  skills?: SkillLibrary,
  capabilities?: CapabilityRegistry,
  actions?: ReviewAction[],
  graph?: Workflow,
): Promise<ReviewResources> {
  const installed = (await skills?.list()) ?? [];
  const assigned = new Set(
    graph?.nodes.flatMap((step) => (step.type === 'agent' && step.skill ? [step.skill] : [])),
  );
  const skillContent = Object.fromEntries(
    await Promise.all(
      installed
        .filter((skill) => assigned.has(skill.id))
        .map(async ({ id }) => [id, (await skills?.get(id))?.content ?? ''] as const),
    ),
  );
  return { skills: installed, capabilities: capabilities?.list() ?? [], actions, skillContent };
}

export function resourcesForReview(graph: Workflow, resources: ReviewResources) {
  const granted = new Set(
    graph.nodes.flatMap((step) => (step.type === 'agent' ? (step.capabilities ?? []) : [])),
  );
  return {
    ...resources,
    capabilities: resources.capabilities.filter((item) => item.available && granted.has(item.id)),
  };
}

export function describeReviewResources(resources: ReviewResources) {
  return {
    skills: resources.skills.slice(0, 40).map(({ id, name, description, tools }) => ({
      id,
      name: redactInput(name),
      description: redactInput(description).slice(0, 280),
      tools,
      ...(resources.skillContent?.[id] && {
        currentExcerpt: redactInput(resources.skillContent[id]).slice(0, 1000),
      }),
    })),
    capabilities: resources.capabilities,
    actions: resources.actions ?? [],
  };
}

export function validateReviewResources(agent: Agent, resources: ReviewResources) {
  const capabilityIds = new Set(agent.capabilities ?? []);
  const selected = resources.capabilities.filter((item) => capabilityIds.has(item.id));
  if (selected.length !== capabilityIds.size)
    throw new EvolutionFailure('Use available capabilities already granted in this workflow.');
  if (selected.length && agent.provider !== 'opencode')
    throw new EvolutionFailure('Executor capabilities require an OpenCode agent.');
  const tools = selected.flatMap((item) => item.tools);
  if (tools.length !== new Set(tools).size)
    throw new EvolutionFailure('The selected capabilities expose duplicate tool names.');
  if (agent.skill) {
    const skill = resources.skills.find((item) => item.id === agent.skill);
    if (!skill) throw new EvolutionFailure('The proposed skill must be installed.');
    if (skill.tools.some((name) => !tools.includes(name)))
      throw new EvolutionFailure('The proposed skill requires tools the step cannot use.');
  }
}

export function reviewResourceSettings(
  current: Agent | undefined,
  proposed: Agent,
  resources: ReviewResources,
) {
  const skillName = (id: string | undefined) =>
    id
      ? redactInput(resources.skills.find((item) => item.id === id)?.name ?? id) +
        ' (' +
        id.slice(0, 8) +
        ')'
      : 'None';
  const capabilityNames = (ids: string[] | undefined) =>
    ids?.length
      ? [...new Set(ids)]
          .sort()
          .map((id) => resources.capabilities.find((item) => item.id === id)?.name ?? id)
          .join(', ')
      : 'None';
  return [
    {
      label: 'Installed skill',
      currentValue: skillName(current?.skill),
      suggestedValue: skillName(proposed.skill),
    },
    {
      label: 'Tool capabilities',
      currentValue: capabilityNames(current?.capabilities),
      suggestedValue: capabilityNames(proposed.capabilities),
    },
  ].filter(({ currentValue, suggestedValue }) => currentValue !== suggestedValue);
}

export function reviewResourcesFor(
  skills: SkillLibrary | undefined,
  capabilities: CapabilityRegistry | undefined,
  actions: Parameters<typeof listReviewActions>[0],
) {
  return (graph?: Workflow) =>
    listReviewResources(skills, capabilities, listReviewActions(actions), graph);
}
