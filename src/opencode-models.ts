export type OpenCodeModel = {
  id: string;
  name: string;
  inputPrice?: number;
  outputPrice?: number;
};

export async function getOpenCodeModels(
  apiKey: string,
  endpoint: string,
  request: typeof fetch = fetch,
  options: { requiresKey?: boolean; allModels?: boolean } = {},
): Promise<OpenCodeModel[]> {
  if (!apiKey && options.requiresKey !== false)
    throw new Error('OpenCode API key is missing. Set OPENCODE_API_KEY.');
  const response = await request(endpoint, {
    headers: apiKey ? { authorization: 'Bearer ' + apiKey } : {},
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error(
      response.status === 401 || response.status === 403
        ? 'OpenCode rejected model-list access. Check the key and its Models read permission.'
        : 'OpenCode model list failed with HTTP ' + response.status + '.',
    );
  const body = await response.json();
  if (!Array.isArray(body?.data)) throw new Error('OpenCode returned an invalid model list.');
  return body.data
    .filter(
      (model: CatalogModel) =>
        typeof model?.id === 'string' &&
        (options.allModels || model.type === 'chat' || Boolean(model.api?.['chat-completions'])),
    )
    .map((model: CatalogModel) => ({
      id: String(model.id),
      name: typeof model.name === 'string' ? model.name : String(model.id),
      inputPrice: model.cost?.text?.input?.price,
      outputPrice: model.cost?.text?.output?.price,
    }))
    .filter((model: OpenCodeModel) => model.id && model.id.length <= 160)
    .sort((left: OpenCodeModel, right: OpenCodeModel) => left.name.localeCompare(right.name));
}

type CatalogModel = {
  id?: string;
  name?: string;
  type?: string;
  api?: Record<string, unknown>;
  cost?: { text?: { input?: { price?: number }; output?: { price?: number } } };
};
