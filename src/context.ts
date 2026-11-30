export type ContextInput = {
  goal: string;
  instructions: string;
  handoff?: string;
  learning?: { id: string; text: string }[];
};
export function buildContext(input: ContextInput, target = 4000) {
  if (!Number.isInteger(target) || target < 256 || target > 32000)
    throw new Error('Invalid context target');
  const limit = target * 3;
  let remaining = limit;
  const sections: string[] = [];
  const omitted: string[] = [];
  function append(label: string, value: string) {
    const prefix = label + ':\n';
    const room = remaining - prefix.length - 2;
    if (room <= 0) return false;
    const clipped = value.slice(0, room);
    const section = prefix + clipped + '\n\n';
    sections.push(section);
    remaining -= section.length;
    return clipped.length === value.length;
  }
  if (!append('Objective', input.goal)) omitted.push('objective truncated');
  if (!append('Instructions', input.instructions)) omitted.push('instructions truncated');
  if (input.handoff && !append('Prior handoff', input.handoff)) omitted.push('handoff truncated');
  for (const item of input.learning ?? []) {
    if (!append('Learning ' + item.id, item.text)) omitted.push(item.id);
  }
  const prompt = sections.join('');
  return {
    prompt,
    estimatedTokens: Math.ceil(prompt.length / 3),
    target,
    omitted,
    measurement: 'estimate' as const,
    hardLimitEnforced: false,
  };
}
