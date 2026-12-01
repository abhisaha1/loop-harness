import { z } from 'zod';
import { node, type Workflow } from '../packages/shared/index';
import { EvolutionFailure } from './evolution-response';
import {
  reviewResourceFields,
  reviewResourceSettings,
  validateReviewResources,
  type ReviewResources,
} from './evolution-review-resources';
import { redactInput } from './redact-input';

type Agent = Extract<Workflow['nodes'][number], { type: 'agent' }>;
const agentShape = node.options[0].shape;
const settings = [
  { key: 'artifactName', label: 'Output artifact', fallback: 'None' },
  { key: 'maxToolCalls', label: 'Maximum tool calls', fallback: 48 },
  { key: 'maxToolOutputChars', label: 'Tool output budget (characters)', fallback: 48000 },
  { key: 'maxOutputChars', label: 'Final response limit (characters)', fallback: 24000 },
] as const;

export const stepId = z.string().trim().min(1).max(128);
export const reviewInstructions = z.string().trim().min(1).max(4500);

export const agentSettingsChange = z
  .object({
    kind: z.literal('configure_agents'),
    steps: z
      .array(
        z
          .object({
            step: stepId,
            ...reviewResourceFields,
            instructions: reviewInstructions.optional(),
            artifactName: z
              .string()
              .regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,254}$/)
              .optional(),
            maxToolCalls: agentShape.maxToolCalls,
            maxToolOutputChars: agentShape.maxToolOutputChars,
            maxOutputChars: agentShape.maxOutputChars,
          })
          .strict(),
      )
      .min(1)
      .max(6),
  })
  .strict();

export function reviewAgentSettings(agent: Agent) {
  return {
    provider: agent.provider,
    capabilities: agent.capabilities ?? [],
    skill: agent.skill ?? null,
    artifactName: agent.artifactName ?? null,
    maxToolCalls: agent.maxToolCalls ?? 48,
    maxToolOutputChars: agent.maxToolOutputChars ?? 48000,
    maxOutputChars: agent.maxOutputChars ?? 24000,
  };
}

export function configureAgents(
  graph: Workflow,
  change: z.infer<typeof agentSettingsChange>,
  resources: ReviewResources,
) {
  const updates = new Map(change.steps.map(({ step, ...patch }) => [step, patch]));
  if (updates.size !== change.steps.length)
    throw new EvolutionFailure('The suggestion lists the same agent step more than once.');

  const revisedNodes = new Map<string, Agent>();
  const usedNames = new Set(
    graph.nodes.flatMap((step) => {
      if (step.type === 'agent' && step.artifactName) return [step.artifactName.toLowerCase()];
      if (step.type === 'action' && typeof step.input.name === 'string')
        return [step.input.name.toLowerCase()];
      return [];
    }),
  );
  const previews = change.steps.map(({ step }) => {
    const current = graph.nodes.find((node) => node.id === step);
    if (current?.type !== 'agent')
      throw new EvolutionFailure('Each settings change must identify an existing agent step.');
    const patch = updates.get(step)!;
    const updated = { ...current, ...patch };
    if (patch.skill && patch.skill !== current.skill) delete updated.skillRevision;
    if (patch.skill || patch.capabilities) validateReviewResources(updated, resources);
    if (patch.artifactName && patch.artifactName !== current.artifactName) {
      if (current.artifactName)
        throw new EvolutionFailure('The suggestion would rename a declared workflow artifact.');
      const name = patch.artifactName.toLowerCase();
      if (usedNames.has(name))
        throw new EvolutionFailure('The suggested artifact name is already in use.');
      usedNames.add(name);
    }
    const settingsChanges = settings.flatMap<{
      label: string;
      currentValue: string | number;
      suggestedValue: string | number;
    }>(({ key, label, fallback }) => {
      const currentValue = current[key] ?? fallback;
      const suggestedValue = updated[key] ?? fallback;
      return currentValue === suggestedValue ? [] : [{ label, currentValue, suggestedValue }];
    });
    settingsChanges.push(...reviewResourceSettings(current, updated, resources));
    const promptChanged = current.instructions.trim() !== updated.instructions.trim();
    if (!settingsChanges.length && !promptChanged)
      throw new EvolutionFailure('The suggested settings and instructions match the current step.');
    revisedNodes.set(step, updated);
    return {
      step,
      settings: settingsChanges,
      currentInstructions: promptChanged ? redactInput(current.instructions) : null,
      instructions: promptChanged ? redactInput(updated.instructions) : null,
    };
  });

  if (previews.every((preview) => !preview.settings.length))
    throw new EvolutionFailure('Use a prompt change when no execution setting changes.');
  return {
    nodes: graph.nodes.map((node) => revisedNodes.get(node.id) ?? node),
    previews,
  };
}

export type AgentSettingsPreview = ReturnType<typeof configureAgents>['previews'][number];
