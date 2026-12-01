export async function settingsRequest<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api/settings/' + path, {
    method,
    ...(body !== undefined && {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  const result = await response.json().catch(() => undefined);
  if (!response.ok) throw Error(result?.error || 'Settings request failed.');
  return result as T;
}

export const selectClass = 'h-9 w-full rounded-md border border-border bg-background px-3 text-sm';
export const panelClass = 'rounded-xl border border-border bg-sidebar p-4 sm:p-5';
