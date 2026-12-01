import { redactInput } from './redact-input';

export function artifactLearnings(value: unknown): string[] {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
  const { workflow_learnings } = value as Record<string, unknown>;
  if (!Array.isArray(workflow_learnings)) return [];
  return workflow_learnings
    .slice(0, 20)
    .flatMap((text: unknown) =>
      typeof text === 'string' && text.trim() && text.length <= 4000
        ? [redactInput(text.trim())]
        : [],
    );
}
