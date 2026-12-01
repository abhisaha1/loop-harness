import { promptText, type PromptSnapshot } from './settings/prompts';
import { agentPromptLimit } from './agent-prompt';
import { jsonArtifactBytes } from './json-artifact';
import type { AgentNode } from './engine';
import type { Provider, ProviderResult, ProviderTool } from './providers';

const isMarkdownArtifact = (name?: string) => name?.toLowerCase().endsWith('.md') ?? false;
const isJsonArtifact = (name?: string) => name?.toLowerCase().endsWith('.json') ?? false;

export function agentArtifactInstructions(name?: string) {
  return isJsonArtifact(name)
    ? '\n\nOutput format: Return exactly one complete JSON value matching the requested output structure. Do not include surrounding prose or code fences.'
    : isMarkdownArtifact(name)
      ? '\n\nOutput format: Return a Markdown report within the configured response limit.'
      : '';
}

function compactJson(content: string): string | undefined {
  try {
    return JSON.stringify(JSON.parse(jsonArtifactBytes(content).toString('utf8')));
  } catch {
    return undefined;
  }
}

async function resolveAgentArtifact(
  result: ProviderResult,
  options: {
    name: string;
    maxOutputChars?: number;
    provider: Provider;
    signal: AbortSignal;
    prompts?: PromptSnapshot;
  },
): Promise<{ result: ProviderResult; repaired?: true }> {
  if (!isJsonArtifact(options.name)) return { result };
  const draft =
    result.oversizedOutput ?? (result.status === 'success' ? result.summary : undefined);
  if (!draft) return { result };
  const limit = options.maxOutputChars ?? 24000;
  const compact = compactJson(draft);
  if (compact && compact.length <= limit)
    return { result: { status: 'success', summary: compact } };
  if (options.signal.aborted)
    return { result: { status: 'cancelled', summary: 'Agent run was cancelled.' } };

  const prompt =
    'Convert the following agent output to one complete compact JSON value. This is a formatting-only pass. ' +
    `The JSON must fit within ${limit} characters. Aim for fewer than ${Math.floor(limit * 0.8)}. ` +
    promptText('jsonRepair', options.prompts) +
    '\n\n' +
    (compact ?? draft);
  if (prompt.length > agentPromptLimit)
    return {
      result: {
        status: 'blocked',
        summary: `Could not save ${options.name}: the draft was too large for formatting recovery.`,
      },
    };
  const formatted = await options.provider.run(prompt, options.signal, [], {
    ...(options.prompts && { prompts: options.prompts }),
    maxOutputChars: options.maxOutputChars,
  });
  if (formatted.status === 'cancelled') return { result: formatted };
  const rewritten =
    formatted.oversizedOutput ?? (formatted.status === 'success' ? formatted.summary : undefined);
  const json = rewritten && compactJson(rewritten);
  if (json && json.length <= limit)
    return { result: { status: 'success', summary: json }, repaired: true };
  return {
    result: {
      status: 'blocked',
      summary: `Could not save ${options.name}: the provider did not return one complete JSON value within ${limit} characters after a formatting-only retry.`,
    },
  };
}

export function agentArtifactContext(media: string, content: string): string {
  return (media === 'application/json' ? (compactJson(content) ?? content) : content).slice(
    0,
    4000,
  );
}

export async function runAgentOutput(options: {
  agent: AgentNode;
  prompt: string;
  provider: Provider;
  signal: AbortSignal;
  prompts?: PromptSnapshot;
  tools: ProviderTool[];
  save?: (name: string, media: string, bytes: Buffer) => string;
}): Promise<{ result: ProviderResult; artifact?: { summary: string; artifacts: string[] } }> {
  const { agent, prompt, provider, signal, tools, save } = options;
  const { artifactName: name, maxToolCalls, maxToolOutputChars, maxOutputChars } = agent;
  const initial = await provider.run(prompt, signal, tools, {
    ...(options.prompts && { prompts: options.prompts }),
    maxToolCalls,
    maxToolOutputChars,
    maxOutputChars,
  });
  if (!name || (initial.status !== 'success' && !initial.oversizedOutput))
    return { result: initial };
  const failedStore = {
    result: { status: 'blocked' as const, summary: 'Unable to store Agent output as ' + name },
  };
  if (!save) return initial.status === 'success' ? failedStore : { result: initial };
  const { result, repaired } = await resolveAgentArtifact(initial, {
    name,
    maxOutputChars,
    provider,
    signal,
    ...(options.prompts && { prompts: options.prompts }),
  });
  if (result.status !== 'success') return { result };
  try {
    const json = isJsonArtifact(name);
    const bytes = json ? jsonArtifactBytes(result.summary) : Buffer.from(result.summary);
    const media = json
      ? 'application/json'
      : isMarkdownArtifact(name)
        ? 'text/markdown'
        : 'text/plain';
    const id = save(name, media, bytes);
    if (!id) return failedStore;
    const summary =
      'Agent output saved as ' + name + (repaired ? ' (JSON formatting repaired)' : '');
    return { result, artifact: { summary, artifacts: [id] } };
  } catch {
    return failedStore;
  }
}
