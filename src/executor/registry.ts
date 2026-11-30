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

export function createCapabilityRegistry(implementations: CapabilityImplementation[]) {
  const registered = new Map(implementations.map((item) => [item.id, item]));
  if (registered.size !== implementations.length) throw Error('Duplicate capability ID');
  return {
    list: () =>
      implementations.map(({ id, name, description, tools, available }) => ({
        id,
        name,
        description,
        tools,
        available,
      })),
    validate(ids: string[]) {
      for (const id of new Set(ids)) {
        const capability = registered.get(id);
        if (!capability) throw Error('Unknown executor capability: ' + id);
        if (!capability.available) throw Error(capability.name + ' capability is not configured.');
      }
    },
    createTools(ids: string[], context: CapabilityContext): ProviderTool[] {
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
