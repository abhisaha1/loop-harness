import type { Handoff } from '../../packages/shared/handoff';
import type { Provider } from '../providers';
import type { PromptSnapshot } from '../settings/prompts';
import { extractHandoff } from './extract';
import { mapFields, parseHandoffInput, type HandoffResult } from './map';

export const handoffArtifactLimit = 128 * 1024;
type ReadArtifacts = (ids: string[], mode?: 'handoff') => { name: string; content: string }[];

export type HandoffSource = { summary: string; artifactIds: string[] };

export function handoffSample(
  source: Handoff['source'],
  previous: HandoffSource,
  read?: ReadArtifacts,
): string | undefined {
  if (source.kind === 'summary') return previous.summary.trim() || undefined;
  const files = read?.(previous.artifactIds, 'handoff').filter((file) => file.name === source.name);
  return files?.length === 1 ? files[0].content : undefined;
}

export async function resolveHandoff(
  config: Handoff,
  previous: HandoffSource,
  read: ReadArtifacts | undefined,
  signal: AbortSignal,
  mapper?: Provider,
  prompts?: PromptSnapshot,
): Promise<HandoffResult> {
  const sample = handoffSample(config.source, previous, read);
  if (sample === undefined)
    return {
      ok: false,
      error:
        config.source.kind === 'artifact'
          ? 'The selected handoff artifact is missing or exceeds 128 KB.'
          : 'The sending step has no recorded output.',
    };
  return config.mode === 'fields'
    ? mapFields(config, parseHandoffInput(sample))
    : extractHandoff(config, sample, signal, mapper, prompts);
}
