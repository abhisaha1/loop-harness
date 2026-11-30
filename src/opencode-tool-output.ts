export function boundToolOutput(result: string, used: number, limit: number) {
  const remaining = limit - used;
  if (remaining <= 0)
    return {
      content: '',
      totalChars: used,
      error: `Agent tool output reached its ${limit}-character limit. Increase the step output budget or narrow the task.`,
    };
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
