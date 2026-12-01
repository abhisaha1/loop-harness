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
  maxToolCalls: number;
  maxOutputChars: number;
  failure(status: number, body: string, model: string): ProviderResult;
}): Promise<ProviderResult> {
  const messages = [
    ...options.messages,
    {
      role: 'user',
      content:
        `The per-step tool-call budget of ${options.maxToolCalls} is exhausted. Do not call more tools. ` +
        'Give your best final answer from the completed tool results, and clearly state any limits.',
    },
  ];
  const response = await options.request(options.url, {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + options.apiKey,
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
        `Agent used its ${options.maxToolCalls}-tool-call budget without producing a final answer. ` +
        'Increase this Agent step’s tool-call limit or narrow its task, then rerun.',
    };
  if (answer.length > options.maxOutputChars)
    return {
      status: 'failed',
      summary: `Agent final response exceeded its ${options.maxOutputChars}-character limit after using its tool-call budget. Increase the step output limit or reduce the requested output.`,
    };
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

function looksLikeToolRequest(value: string) {
  return /<｜DSML｜|<\|tool_call\|>|\bto=(?:Bash|functions\.)/i.test(value);
}
