import { promptText, type PromptSnapshot } from './settings/prompts';
import type { ProviderResult } from './providers';

type Message = Record<string, unknown>;
type FinalMessage = { content?: unknown; tool_calls?: unknown[] };

export async function finalizeAtToolLimit(options: {
  request: typeof fetch;
  url: string;
  apiKey: string;
  model: string;
  messages: Message[];
  signal: AbortSignal;
  prompts?: PromptSnapshot;
  maxToolCalls: number;
  toolOutputLimit?: number;
  maxOutputChars: number;
  failure(status: number, body: string, model: string): ProviderResult;
}): Promise<ProviderResult> {
  if (options.signal.aborted) return { status: 'cancelled', summary: 'Agent run was cancelled.' };
  const limit = options.toolOutputLimit
    ? `tool-output budget of ${options.toolOutputLimit} characters`
    : `tool-call budget of ${options.maxToolCalls}`;
  const messages = [
    ...options.messages,
    {
      role: 'user',
      content:
        `The per-step ${limit} is exhausted. Do not call more tools. ` +
        `Return a complete answer within ${options.maxOutputChars} characters. ` +
        promptText('toolFinal', options.prompts),
    },
  ];
  const response = await options.request(options.url, {
    method: 'POST',
    redirect: 'error',
    headers: {
      ...(options.apiKey && { authorization: 'Bearer ' + options.apiKey }),
      'content-type': 'application/json',
    },
    body: JSON.stringify({ model: options.model, messages }),
    signal: options.signal,
  });
  const raw = await response.text();
  if (!response.ok) return options.failure(response.status, raw, options.model);
  if (raw.length > 128 * 1024)
    return {
      status: 'failed',
      summary: 'OpenCode returned a response larger than the 128 KB limit.',
    };
  const message = parse(raw)?.choices?.[0]?.message;
  const answer = typeof message?.content === 'string' ? message.content.trim() : '';
  if (!answer || message?.tool_calls?.length || looksLikeToolRequest(answer))
    return {
      status: 'failed',
      summary:
        `Agent reached its ${limit} without producing a final answer. ` +
        'Adjust this Agent step’s budget or narrow its task, then rerun.',
    };
  if (answer.length > options.maxOutputChars)
    return {
      status: 'failed',
      oversizedOutput: answer,
      summary: `Agent final response exceeded its ${options.maxOutputChars}-character limit after reaching its ${limit}. Increase the step output limit or reduce the requested output.`,
    };
  if (options.toolOutputLimit) return { status: 'success', summary: answer };
  return {
    status: 'success',
    summary: `Tool-call limit reached (${options.maxToolCalls}). Partial answer:\n${answer}`,
  };
}

function parse(value: string): { choices?: { message?: FinalMessage }[] } | undefined {
  try {
    return JSON.parse(value) as { choices?: { message?: FinalMessage }[] };
  } catch {
    return;
  }
}

export function looksLikeToolRequest(value: string) {
  return /<｜DSML｜|<\|tool_call\|>|\bto=(?:Bash|functions\.)/i.test(value);
}
