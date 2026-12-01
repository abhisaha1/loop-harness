import { redactInput } from '../redact-input';
import { z } from 'zod';
import type { Workflow } from '../../packages/shared/index';
import type { AgentNode } from '../engine';
import { EvolutionFailure } from '../evolution-response';

export const markdownReport = z
  .object({
    kind: z.literal('markdown_report'),
    step: z.string().trim().min(1).max(128),
    instructions: z.string().trim().min(1).max(4500),
  })
  .strict();

export function useMarkdownReport(
  graph: Workflow,
  node: AgentNode,
  change: z.infer<typeof markdownReport>,
) {
  if (
    !node.artifactName?.toLowerCase().endsWith('.json') ||
    graph.edges.some(({ from }) => from === node.id) ||
    graph.schedule.type === 'continuous'
  )
    throw new EvolutionFailure('Markdown conversion requires a terminal JSON report.');
  const artifactName = node.artifactName.slice(0, -5) + '.md';
  if (
    graph.nodes.some(
      (other) =>
        (other.type === 'agent' &&
          other.artifactName?.toLowerCase() === artifactName.toLowerCase()) ||
        (other.type === 'action' &&
          typeof other.input.name === 'string' &&
          other.input.name.toLowerCase() === artifactName.toLowerCase()),
    )
  )
    throw new EvolutionFailure('Another step already writes an artifact with this name.');
  return {
    node: { ...node, artifactName, instructions: change.instructions },
    preview: {
      step: node.id,
      settings: [
        { label: 'Output artifact', currentValue: node.artifactName, suggestedValue: artifactName },
      ],
      currentInstructions: redactInput(node.instructions),
      instructions: redactInput(change.instructions),
    },
  };
}
