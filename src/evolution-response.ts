import type { z } from 'zod';
import { jsonArtifactBytes } from './json-artifact';
import type { ProviderResult } from './providers';
import { redactInput } from './redact-input';

export class EvolutionFailure extends Error {}
export class EvolutionResponseFormatError extends EvolutionFailure {}

export function readEvolutionResponse<T>(
  response: ProviderResult,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  phase: string,
): T {
  if (response.status !== 'success') {
    throw new EvolutionFailure(
      `${phase} was ${response.status}. ${redactInput(response.summary).slice(0, 240)}`.trim(),
    );
  }
  let value: unknown;
  try {
    value = JSON.parse(jsonArtifactBytes(response.summary).toString('utf8'));
  } catch {
    throw new EvolutionResponseFormatError(
      `${phase} returned an incomplete or ambiguous JSON response.`,
    );
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path
      .filter((part) => typeof part === 'number' || /^[a-zA-Z]+$/.test(part))
      .join('.');
    throw new EvolutionResponseFormatError(
      `${phase} returned an unexpected JSON format${field ? ' for ' + field : ''}.`,
    );
  }
  return parsed.data;
}
