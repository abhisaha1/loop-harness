import type { Handoff } from '../../packages/shared/handoff';

export const handoffOutputLimit = 4000;

export type HandoffResult =
  | { ok: true; values: Record<string, unknown>; evidence?: Record<string, string> }
  | { ok: false; error: string };

export function parseHandoffInput(input: string): unknown {
  try {
    return JSON.parse(input) as unknown;
  } catch {
    return input;
  }
}

function lookup(value: unknown, path: string) {
  if (!path) return value;
  let current = value;
  for (const token of path.split('/').slice(1)) {
    const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (!current || typeof current !== 'object' || !Object.hasOwn(current, key)) return;
    if (Array.isArray(current) && !/^(?:0|[1-9]\d*)$/.test(key)) return;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

export function acceptsHandoffValue(value: unknown, type: Handoff['fields'][number]['type']) {
  switch (type) {
    case 'string':
      return typeof value === 'string' && value.trim().length > 0;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'array':
      return Array.isArray(value);
    case 'object':
      return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}

export function validatedHandoff(
  fields: Handoff['fields'],
  lookupField: (name: string) => unknown,
  evidence?: Record<string, string>,
): HandoffResult {
  const pairs: [string, unknown][] = [];
  const invalid: string[] = [];
  for (const { name, type, required } of fields) {
    const value = lookupField(name);
    if (acceptsHandoffValue(value, type)) pairs.push([name, value]);
    else if (required) invalid.push(name + ' (' + type + ')');
  }
  if (invalid.length)
    return { ok: false, error: 'Missing or invalid required fields: ' + invalid.join(', ') + '.' };
  const values = Object.fromEntries(pairs);
  const tooLarge = {
    ok: false as const,
    error:
      'Mapped output exceeds the handoff limit. Pass a smaller field or an artifact reference.',
  };
  try {
    if (JSON.stringify(values).length > handoffOutputLimit) return tooLarge;
  } catch {
    return tooLarge;
  }
  return {
    ok: true,
    values,
    ...(evidence && {
      evidence: Object.fromEntries(
        pairs.flatMap(([key]) => (evidence[key] ? [[key, evidence[key]]] : [])),
      ),
    }),
  };
}

export function mapFields(config: Extract<Handoff, { mode: 'fields' }>, input: unknown) {
  const paths = new Map(config.fields.map(({ name, path }) => [name, path]));
  return validatedHandoff(config.fields, (name) => lookup(input, paths.get(name)!));
}
