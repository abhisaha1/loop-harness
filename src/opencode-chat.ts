import type { ProviderResult, ProviderTool } from './providers';

type Failure = (status: number, body: string, model: string) => ProviderResult;
type Message = Record<string, unknown>;
type ToolCall = { id?: unknown; function?: { name?: unknown; arguments?: unknown } };
type ChatMessage = { content?: unknown; tool_calls?: ToolCall[] } & Record<string, unknown>;
type ChatResponse = { choices?: { message?: ChatMessage }[] };

export async function chatWithTools(options: {
  request: typeof fetch;
  url: string;
  apiKey: string;
  model: string;
  prompt: string;
  signal: AbortSignal;
  tools: ProviderTool[];
  failure: Failure;
}): Promise<ProviderResult> {
  const messages: Message[] = [{ role: 'user', content: options.prompt }];
  const toolMap = new Map(options.tools.map((tool) => [tool.name, tool]));
  let calls = 0;
  let toolOutputBytes = 0;
  for (let turn = 0; turn < 9; turn++) {
    if (options.signal.aborted) return { status: 'cancelled', summary: 'Agent run was cancelled.' };
    const body: Record<string, unknown> = { model: options.model, messages };
    if (options.tools.length) {
      body.tools = options.tools.map(({ name, description, parameters }) => ({
        type: 'function',
        function: { name, description, parameters },
      }));
      body.tool_choice = 'auto';
    }
    const response = await options.request(options.url, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + options.apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: options.signal,
    });
    const raw = await response.text();
    if (raw.length > 128 * 1024)
      return {
        status: 'failed',
        summary: 'OpenCode returned a response larger than the 128 KB limit.',
      };
    if (!response.ok) return options.failure(response.status, raw, options.model);
    const choice = parse(raw)?.choices?.[0];
    const message = choice?.message;
    if (!message)
      return {
        status: 'failed',
        summary: 'OpenCode returned no message in the first response choice.',
      };
    const toolCalls = message.tool_calls;
    if (!Array.isArray(toolCalls) || toolCalls.length === 0) {
      const answer = textContent(message.content);
      if (looksLikeToolRequest(answer))
        return {
          status: 'blocked',
          summary:
            'Agent emitted a tool request as text. Use a model with native tool calling and grant the required step capability.',
        };
      return answer
        ? { status: 'success', summary: answer.slice(0, 4000) }
        : { status: 'failed', summary: 'OpenCode returned no text in the first response choice.' };
    }
    messages.push(message);
    for (const call of toolCalls) {
      if (++calls > 8) return { status: 'failed', summary: 'Agent reached the 8-tool-call limit.' };
      const name = call.function?.name;
      const tool = typeof name === 'string' ? toolMap.get(name) : undefined;
      const id = typeof call.id === 'string' ? call.id : '';
      if (!tool)
        return {
          status: 'blocked',
          summary:
            'OpenCode requested an executor tool that is not granted to this step: ' +
            String(name ?? 'unknown').slice(0, 80),
        };
      if (!id) return { status: 'failed', summary: 'OpenCode returned a tool call without an ID.' };
      const rawArgs = String(call.function?.arguments ?? '');
      if (rawArgs.length > 8000)
        return { status: 'failed', summary: 'OpenCode returned tool arguments larger than 8 KB.' };
      let result: string;
      try {
        const args = JSON.parse(rawArgs) as unknown;
        result = await tool.execute(args, options.signal);
        tool.onEvent?.(
          tool.name + ' completed.',
          tool.eventResult ? result.slice(0, 700) : undefined,
        );
      } catch (error) {
        result = 'Tool failed: ' + safeError(error);
        tool?.onEvent?.(tool.name + ' failed: ' + safeError(error));
      }
      const remaining = Math.max(0, 12000 - toolOutputBytes);
      const bounded = result.slice(0, Math.min(4000, remaining));
      toolOutputBytes += bounded.length;
      messages.push({
        role: 'tool',
        tool_call_id: id,
        content: bounded || 'Tool output omitted because the per-step output limit was reached.',
      });
    }
  }
  return {
    status: 'failed',
    summary: 'Agent reached the tool interaction limit without a final answer.',
  };
}

function looksLikeToolRequest(value: string) {
  return /<｜DSML｜|<\|tool_call\|>|\bto=(?:Bash|functions\.)/i.test(value);
}

function parse(value: string): ChatResponse | undefined {
  try {
    return JSON.parse(value) as ChatResponse;
  } catch {
    return undefined;
  }
}

function textContent(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (!Array.isArray(value)) return '';
  return value
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
}

function safeError(error: unknown): string {
  return (error instanceof Error ? error.message : 'Unknown tool error')
    .replace(/\s+/g, ' ')
    .slice(0, 300);
}
