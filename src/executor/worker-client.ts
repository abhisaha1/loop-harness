import { request } from 'node:http';

type WorkspaceRequest = {
  workflowId: string;
  operation: 'list' | 'read' | 'write' | 'run';
  path?: string;
  content?: string;
  cwd?: string;
  argv?: string[];
  timeoutMs?: number;
  secrets?: Record<string, string>;
};

export type WorkerRequest =
  | WorkspaceRequest
  | { operation: 'runtimes' }
  | { operation: 'install_runtime'; name: string; source: string; sha256: string };

export function createWorkerClient(url: string, token: string) {
  const endpoint = new URL(url);
  if (
    endpoint.protocol !== 'http:' ||
    !['executor', 'localhost', '127.0.0.1'].includes(endpoint.hostname)
  )
    throw Error('Executor worker must use HTTP on the private local network.');
  return {
    execute(input: WorkerRequest, signal: AbortSignal): Promise<unknown> {
      return new Promise((resolve, reject) => {
        const body = JSON.stringify(input);
        const req = request(
          endpoint.origin + '/execute',
          {
            method: 'POST',
            headers: {
              authorization: 'Bearer ' + token,
              'content-type': 'application/json',
              'content-length': Buffer.byteLength(body),
            },
            signal,
            timeout: 125000,
          },
          (response) => {
            const chunks: Buffer[] = [];
            let size = 0;
            response.on('data', (chunk) => {
              size += chunk.length;
              if (size > 64 * 1024)
                req.destroy(Error('Executor response exceeded the size limit.'));
              else chunks.push(Buffer.from(chunk));
            });
            response.on('end', () => {
              const text = Buffer.concat(chunks).toString('utf8');
              let parsed: Record<string, unknown> | undefined;
              try {
                const value: unknown = JSON.parse(text);
                if (typeof value !== 'object' || value === null || Array.isArray(value))
                  throw Error();
                parsed = value as Record<string, unknown>;
              } catch {
                reject(Error('Executor worker returned an invalid response.'));
                return;
              }
              if (response.statusCode !== 200)
                reject(Error(String(parsed.error ?? 'Executor worker rejected the request.')));
              else resolve(parsed);
            });
          },
        );
        req.on('error', () => reject(Error('Executor worker is unavailable.')));
        req.end(body);
      });
    },
  };
}
