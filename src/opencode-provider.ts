import type { Provider, ProviderResult } from './providers';
import { getOpenCodeModels } from './opencode-models';

const endpoint = 'https://opencode.ai/inference/openai/v1/chat/completions';
const modelListEndpoint = 'https://opencode.ai/inference/v1/models';

export type OpenCodeProvider = Provider & {
  getModel(): string;
  setModel(model: string): void;
  models(): Promise<Awaited<ReturnType<typeof getOpenCodeModels>>>;
};

export function openCodeProvider(options: {
  apiKey: string;
  model: string;
  baseUrl?: string;
  request?: typeof fetch;
}): OpenCodeProvider {
  const request = options.request ?? fetch;
  let model = options.model.trim();
  const baseUrl = (options.baseUrl ?? endpoint.replace('/chat/completions', '')).replace(
    /\/+$/,
    '',
  );
  return {
    getModel: () => model,
    setModel(next) {
      model = validateModel(next);
    },
    models: () => getOpenCodeModels(options.apiKey, modelListEndpoint, request),
    async run(prompt, signal): Promise<ProviderResult> {
      if (!options.apiKey)
        return { status: 'blocked', summary: 'OpenCode API key is missing. Set OPENCODE_API_KEY.' };
      if (!model)
        return {
          status: 'blocked',
          summary: 'Choose an OpenCode model in AI Settings before running this step.',
        };
      try {
        const response = await request(baseUrl + '/chat/completions', {
          method: 'POST',
          headers: {
            authorization: 'Bearer ' + options.apiKey,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: prompt }],
          }),
          signal,
        });
        const text = await response.text();
        if (!response.ok) return httpFailure(response.status, text, model);
        const body = JSON.parse(text);
        const content = body?.choices?.[0]?.message?.content;
        const answer =
          typeof content === 'string'
            ? content
            : Array.isArray(content)
              ? content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('')
              : '';
        return answer.trim()
          ? { status: 'success', summary: answer.slice(0, 4000) }
          : {
              status: 'failed',
              summary: 'OpenCode returned no text in the first response choice.',
            };
      } catch (error) {
        if (signal.aborted)
          return {
            status: 'cancelled',
            summary: 'OpenCode inference request was cancelled or timed out.',
          };
        return {
          status: 'failed',
          summary: 'OpenCode inference request failed: ' + safeDetail(errorMessage(error)),
        };
      }
    },
  };
}

export function validateModel(value: string) {
  const model = value.trim();
  if (!model || model.length > 160 || /[\u0000-\u001f]/.test(model))
    throw new Error('Choose a valid model ID from the OpenCode model list.');
  return model;
}

function httpFailure(status: number, body: string, model: string): ProviderResult {
  const detail = apiError(body);
  if (status === 401 || status === 403)
    return {
      status: 'blocked',
      summary:
        'OpenCode authentication or model access failed (HTTP ' +
        status +
        '). Check OPENCODE_API_KEY and account access.',
    };
  if (
    status === 402 ||
    status === 429 ||
    /insufficient credit|quota|rate limit|billing/i.test(detail)
  )
    return {
      status: 'blocked',
      summary:
        'OpenCode usage or credit limit reached (HTTP ' +
        status +
        '). Check account balance and model limits.',
    };
  if (status === 410)
    return {
      status: 'blocked',
      summary:
        'OpenCode model is deprecated (HTTP 410): ' +
        (detail || model) +
        ' Choose an available model in AI Settings.',
    };
  if (status === 404)
    return {
      status: 'blocked',
      summary:
        'OpenCode model or endpoint not found (HTTP 404). Check model ' +
        model +
        ' and the configured API URL.',
    };
  if (status >= 500)
    return {
      status: 'failed',
      summary:
        'OpenCode inference service returned HTTP ' +
        status +
        (detail ? ': ' + detail : '. Retry later.'),
    };
  return {
    status: 'failed',
    summary:
      'OpenCode rejected the request (HTTP ' +
      status +
      ')' +
      (detail ? ': ' + detail : '. Check the prompt and model configuration.'),
  };
}

function apiError(body: string) {
  try {
    const parsed = JSON.parse(body);
    const error = parsed?.error;
    return safeDetail(
      typeof error === 'string' ? error : (error?.message ?? parsed?.message ?? ''),
    );
  } catch {
    return safeDetail(body);
  }
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unknown network error';
}

function safeDetail(message: string) {
  return message
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\b(?:oc_sk|sk|sess|key)[-_][A-Za-z0-9_-]{6,}\b/gi, '[redacted credential]')
    .replace(/(api[_-]?key\s*[=:]\s*)\S+/gi, '$1[redacted]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted email]')
    .replace(/\s+/g, ' ')
    .slice(0, 300);
}
