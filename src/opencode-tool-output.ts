export function boundToolOutput(result: string, used: number, limit: number) {
  const remaining = limit - used;
  const output = result.slice(0, Math.min(8000, remaining));
  return {
    content:
      (output || '(empty tool result)') +
      (result.length > output.length
        ? `\n[Tool output truncated at ${output.length} characters.]`
        : ''),
    totalChars: used + output.length,
  };
}
