export function redactInput(value: string) {
  return value
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(
      /\b(?:oc_sk|sk|sess|key|ghp|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{6,}\b/gi,
      '[redacted credential]',
    )
    .replace(/(api[_-]?key\s*[=:]\s*)\S+/gi, '$1[redacted]');
}
