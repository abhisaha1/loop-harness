import type { ProviderResult, ProviderTool } from './providers';
import { finalizeAtToolLimit } from './opencode-chat-final';
import { boundToolOutput } from './opencode-tool-output';
import { parseDsmlToolCalls, type ToolCall } from './opencode-dsml';

type Failure = (status: number, body: string, model: string) => ProviderResult;
type Message = Record<string, unknown>;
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
  maxToolCalls?: number;
  maxToolOutputChars?: number;
  maxOutputChars?: number;
  failure: Failure;
}): Promise<ProviderResult> {
  const messages: Message[] = options.tools.length
    ? [
        {
          role: 'system',
          content:
            'You are executing a workflow step. Use the provided function tools to perform requested actions. Never pretend to browse or run commands. Do not write tool calls as prose or markup; call only the provided tools. If no available tool can do the task, explain the limitation without claiming it was completed.\n\nTools granted to this step:\n' +
            options.tools.map((tool) => `${tool.name}: ${tool.description}`).join('\n'),
        },
        { role: 'user', content: options.prompt },
      ]
    : [{ role: 'user', content: options.prompt }];
  const toolMap = new Map(options.tools.map((tool) => [tool.name, tool]));
  const maxToolCalls = Math.max(1, Math.min(128, Math.floor(options.maxToolCalls ?? 48)));
  const maxToolOutputChars = boundedLimit(options.maxToolOutputChars, 48000);
  const maxOutputChars = boundedLimit(options.maxOutputChars, 24000);
  let calls = 0;
  let toolOutputChars = 0;
  while (true) {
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
    const answer = textContent(message.content);
    const textToolCalls = parseDsmlToolCalls(answer);
    const toolCalls = Array.isArray(message.tool_calls) ? message.tool_calls : textToolCalls;
    if (!toolCalls || toolCalls.length === 0) {
      if (looksLikeToolRequest(answer))
        return {
          status: 'blocked',
          summary:
            'Agent emitted an unsupported tool request as text. Grant the matching capability and use a model that returns native tool calls or a supported DSML function block.',
        };
      if (!answer)
        return {
          status: 'failed',
          summary: 'OpenCode returned no text in the first response choice.',
        };
      if (answer.length > maxOutputChars)
        return {
          status: 'failed',
          oversizedOutput: answer,
          summary: `Agent final response exceeded its ${maxOutputChars}-character limit. Increase the step output limit or reduce the requested output.`,
        };
      return { status: 'success', summary: answer };
    }
    if (calls + toolCalls.length > maxToolCalls) {
      return finalizeAtToolLimit({ ...options, messages, maxToolCalls, maxOutputChars });
    }
    messages.push(
      Array.isArray(message.tool_calls) ? message : { role: 'assistant', tool_calls: toolCalls },
    );
    for (const call of toolCalls) {
      const id = typeof call.id === 'string' ? call.id : '';
      if (!id) return { status: 'failed', summary: 'OpenCode returned a tool call without an ID.' };
      if (toolOutputChars >= maxToolOutputChars) {
        messages.push({
          role: 'tool',
          tool_call_id: id,
          content: 'Tool skipped: output budget exhausted.',
        });
        continue;
      }
      calls++;
      const name = call.function?.name;
      const tool = typeof name === 'string' ? toolMap.get(name) : undefined;
      if (!tool)
        return {
          status: 'blocked',
          summary:
            'OpenCode requested an executor tool that is not granted to this step: ' +
            String(name ?? 'unknown').slice(0, 80),
        };
      const rawArgs = String(call.function?.arguments ?? '');
      if (rawArgs.length > 8000)
        return { status: 'failed', summary: 'OpenCode returned tool arguments larger than 8 KB.' };
      const started = performance.now();
      let action: string | undefined;
      let errorMessage: string | undefined;
      let result: string;
      try {
        const args = JSON.parse(rawArgs) as unknown;
        action = tool.describeCall?.(args);
        result = await tool.execute(args, options.signal);
      } catch (error) {
        errorMessage = safeError(error);
        result = 'Tool failed: ' + errorMessage;
      }
      const bounded = boundToolOutput(result, toolOutputChars, maxToolOutputChars);
      const label = action ? tool.name + ' ' + action : tool.name;
      const status = errorMessage === undefined ? ' completed.' : ' failed: ' + errorMessage;
      const metrics = action
        ? ` ${Math.round(performance.now() - started)} ms · ${result.length} chars · budget ${bounded.totalChars}/${maxToolOutputChars} chars.`
        : '';
      tool.onEvent?.(
        label + status + metrics,
        tool.eventResult && errorMessage === undefined ? result.slice(0, 700) : undefined,
      );
      toolOutputChars = bounded.totalChars;
      messages.push({
        role: 'tool',
        tool_call_id: id,
        content: bounded.content,
      });
    }
    if (toolOutputChars >= maxToolOutputChars) {
      return finalizeAtToolLimit({
        ...options,
        messages,
        maxToolCalls,
        maxOutputChars,
        toolOutputLimit: maxToolOutputChars,
      });
    }
  }
}

function boundedLimit(value: number | undefined, fallback: number) {
  return Math.max(4000, Math.min(128000, Math.floor(value ?? fallback)));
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
