import { createHash } from 'node:crypto';
import { openCodeProvider, type OpenCodeProvider } from '../opencode-provider';
import type { openProviderSettings } from '../provider-settings';
import {
  openCodeBase,
  type DefaultConnectionRole,
  type openConnectionStore,
} from './connection-store';
import type { openCredentials } from './credentials';

export function providerConnections(
  connections: ReturnType<typeof openConnectionStore>,
  credentials: ReturnType<typeof openCredentials>,
  legacy: ReturnType<typeof openProviderSettings>,
  env: NodeJS.ProcessEnv = process.env,
) {
  function configured(id: string) {
    return id === 'opencode'
      ? {
          id,
          name: 'OpenCode',
          baseUrl: env.LOOP_OPENCODE_BASE_URL ?? openCodeBase,
          model: legacy.getModel(),
          requiresKey: true,
        }
      : connections.get(id);
  }
  function keyId(id: string) {
    const item = configured(id);
    if (!item) throw Error('Provider connection does not exist.');
    const endpoint = item.baseUrl.replace(/\/+$/, '');
    return 'provider:' + id + ':' + createHash('sha256').update(endpoint).digest('hex');
  }
  function source(id: string) {
    if (id === 'opencode' && env.OPENCODE_API_KEY) return 'environment';
    return credentials.has(keyId(id)) ? 'settings' : 'missing';
  }
  function open(id: string, model?: string) {
    const item = configured(id);
    if (!item) throw Error('Provider connection does not exist.');
    return openCodeProvider({
      apiKey: (id === 'opencode' && env.OPENCODE_API_KEY) || credentials.get(keyId(id)) || '',
      model: model || item.model,
      baseUrl: id === 'opencode' ? item.baseUrl : connections.allowedUrl(item.baseUrl),
      requiresKey: item.requiresKey,
      openCodeCatalog: id === 'opencode' && item.baseUrl.replace(/\/+$/, '') === openCodeBase,
    });
  }
  function available(role: DefaultConnectionRole) {
    const item = configured(connections.role(role));
    return Boolean(item?.model && (!item.requiresKey || source(item.id) !== 'missing'));
  }
  function forRole(role: DefaultConnectionRole, model?: string) {
    return open(connections.role(role), model);
  }
  function live(role?: DefaultConnectionRole): OpenCodeProvider {
    const id = () => (role ? connections.role(role) : 'opencode');
    return {
      getModel: () => configured(id())?.model ?? '',
      setModel: (model) => {
        legacy.setModel(model);
      },
      models: async () => open(id()).models(),
      async run(...args) {
        try {
          return await open(id()).run(...args);
        } catch {
          return {
            status: 'blocked',
            summary: 'Check the provider connection and credential in Settings.',
          };
        }
      },
    };
  }
  function optional(role: 'handoffMapper') {
    const id = connections.assigned(role);
    const item = id && configured(id);
    if (!item || !item.model || (item.requiresKey && source(item.id) === 'missing')) return;
    try {
      return open(item.id);
    } catch {
      return;
    }
  }
  function list() {
    return [configured('opencode')!, ...connections.list()].map(({ baseUrl, ...item }) => ({
      ...item,
      baseUrl: item.id === 'opencode' ? undefined : baseUrl,
      credentialSource: source(item.id),
    }));
  }
  return {
    configured,
    source,
    open,
    forRole,
    live,
    available,
    list,
    optional,
    keyId,
  };
}
