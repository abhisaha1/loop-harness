export function jsonArtifactBytes(content: string): Buffer {
  let value: unknown;
  try {
    value = JSON.parse(content.trim()) as unknown;
  } catch {
    const blocks = [...content.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
    if (blocks.length === 1) {
      value = JSON.parse(blocks[0][1].trim()) as unknown;
    } else {
      const candidates = extractJsonValues(content);
      if (candidates.length !== 1) throw Error('Expected one unambiguous JSON value.');
      value = candidates[0];
    }
  }
  return Buffer.from(JSON.stringify(value, null, 2));
}

export function jsonArtifactSaveError(name: string) {
  return `Could not save ${name}: the Agent response did not contain one unambiguous JSON value. Use a single JSON object or array in the step instructions, then rerun.`;
}

function extractJsonValues(content: string): unknown[] {
  const found: unknown[] = [];
  for (let start = 0; start < content.length; start++) {
    if (content[start] !== '{' && content[start] !== '[') continue;
    const stack: string[] = [];
    let quoted = false;
    let escaped = false;
    for (let end = start; end < content.length; end++) {
      const character = content[end];
      if (quoted) {
        if (escaped) escaped = false;
        else if (character === '\\') escaped = true;
        else if (character === '"') quoted = false;
        continue;
      }
      if (character === '"') quoted = true;
      else if (character === '{' || character === '[') stack.push(character);
      else if (character === '}' || character === ']') {
        const opening = stack.pop();
        if ((character === '}' && opening !== '{') || (character === ']' && opening !== '[')) break;
        if (stack.length) continue;
        try {
          found.push(JSON.parse(content.slice(start, end + 1)) as unknown);
        } catch {
          // Keep scanning for another complete JSON value.
        }
        start = end;
        break;
      }
    }
  }
  return found;
}
