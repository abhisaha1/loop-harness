export function describeBrowserAction(args: string[]) {
  const [command, kind, target] = args;
  if (!command || !/^[a-z][a-z-]{0,30}$/.test(command)) return 'browser command';
  if (['open', 'goto', 'navigate', 'read'].includes(command) && kind) {
    try {
      const url = new URL(kind.includes('://') ? kind : 'https://' + kind);
      if (['http:', 'https:'].includes(url.protocol)) return command + ' ' + url.hostname;
    } catch {
      return command;
    }
  }
  if (command === 'get' && ['text', 'attr', 'url', 'title', 'count'].includes(kind)) {
    return [command, kind, target && /^@?e\d+$/.test(target) ? target : '']
      .filter(Boolean)
      .join(' ');
  }
  if (['click', 'hover'].includes(command) && kind && /^@?e\d+$/.test(kind))
    return command + ' ' + kind;
  return command;
}

export function browserCommandError(error: unknown) {
  const failure = error as { stderr?: unknown; killed?: boolean; name?: string } | null;
  if (failure?.name === 'AbortError') return Error('Browser command cancelled.');
  if (failure?.killed) return Error('Browser command exceeded the tool timeout.');
  const detail = typeof failure?.stderr === 'string' ? failure.stderr : '';
  const load = detail.match(/Timed out after (\d+)ms waiting for load state '([a-z]+)'/i);
  if (load)
    return Error(
      `Navigation did not reach ${load[2]} within ${load[1]} ms. Check the current page before retrying.`,
    );
  if (/is covered by/i.test(detail))
    return Error(
      'The element is covered by another page element. Inspect the page before retrying.',
    );
  if (/unknown ref:/i.test(detail))
    return Error('The element reference expired. Take a new snapshot.');
  if (/element not found/i.test(detail))
    return Error(
      'The element was not found. Inspect the page for a current reference or selector.',
    );
  return Error('The browser CLI could not complete this action.');
}
