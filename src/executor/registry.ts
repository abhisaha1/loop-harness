import type { ProviderTool } from '../providers';

export type CapabilityContext = {
  workflowId: string;
  runId: string;
  secrets: string[];
  onEvent?: (summary: string) => void;
};
export type CapabilityImplementation = {
  id: string;
  name: string;
  description: string;
  tools: string[];
  available: boolean;
  createTools(context: CapabilityContext): ProviderTool[];
};

export function createCapabilityRegistry(
  implementations: CapabilityImplementation[],
  dynamic: () => CapabilityImplementation[] = () => [],
) {
  if (new Set(implementations.map((item) => item.id)).size !== implementations.length)
    throw Error('Duplicate capability ID');
  function availableImplementations() {
    return [...implementations, ...dynamic()];
  }
  function lookup() {
    const items = availableImplementations();
    return new Map(items.map((item) => [item.id, item]));
  }
  return {
    list: () =>
      availableImplementations().map(({ id, name, description, tools, available }) => ({
        id,
        name,
        description,
        tools,
        available,
      })),
    validate(ids: string[]) {
      const registered = lookup();
      for (const id of new Set(ids)) {
        const capability = registered.get(id);
        if (!capability) throw Error('Unknown executor capability: ' + id);
        if (!capability.available) throw Error(capability.name + ' capability is not configured.');
      }
    },
    createTools(ids: string[], context: CapabilityContext): ProviderTool[] {
      const registered = lookup();
      const tools: ProviderTool[] = [];
      for (const id of new Set(ids)) {
        const capability = registered.get(id);
        if (!capability) throw Error('Unknown executor capability: ' + id);
        if (!capability.available) throw Error(capability.name + ' capability is not configured.');
        tools.push(...capability.createTools(context));
      }
      const names = tools.map((tool) => tool.name);
      if (new Set(names).size !== names.length) throw Error('Executor tool names must be unique.');
      return tools;
    },
  };
}

export type CapabilityRegistry = ReturnType<typeof createCapabilityRegistry>;
