export type ToolCall = { id?: unknown; function?: { name?: unknown; arguments?: unknown } };

export function parseDsmlToolCalls(value: string): ToolCall[] | undefined {
  if (!value.includes('<｜DSML｜function_calls>')) return undefined;
  const block = value.match(/<｜DSML｜function_calls>([\s\S]*?)<｜DSML｜\/function_calls>/)?.[1];
  if (!block) return undefined;
  const invocations = [
    ...block.matchAll(/<｜DSML｜invoke name="([^"<>]{1,80})">([\s\S]*?)<｜DSML｜\/invoke>/g),
  ];
  if (!invocations.length) return undefined;
  return invocations.map(([, name, body], index) => {
    const args: Record<string, unknown> = {};
    const parameters = [
      ...body.matchAll(
        /<｜DSML｜parameter name="([^"<>]{1,80})">([\s\S]*?)(?=<｜DSML｜parameter name=|$)/g,
      ),
    ];
    for (const [, key, raw] of parameters) {
      if (Object.hasOwn(args, key)) throw new Error('Duplicate DSML tool parameter.');
      const content = raw.trim();
      try {
        args[key] = JSON.parse(content) as unknown;
      } catch {
        args[key] = content;
      }
    }
    return { id: 'dsml-' + index, function: { name, arguments: JSON.stringify(args) } };
  });
}
