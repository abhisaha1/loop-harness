import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';

const modeSchema = z.enum(['draft', 'publish']);
const publicUrl = z
  .string()
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.pathname.startsWith('/post/') &&
      !url.username &&
      !url.password
    );
  });
const eventSchema = z.discriminatedUnion('event', [
  z.object({ event: z.literal('draft_created'), remoteId: z.string().min(1).max(100) }),
  z.object({ event: z.literal('published'), url: publicUrl }),
  z.object({ event: z.literal('run_already_active') }),
  z.object({ event: z.literal('run_finished'), failures: z.number().int().nonnegative() }),
]);

type NewsroomEvent = z.infer<typeof eventSchema>;
export type NewsroomResult = {
  drafts: string[];
  publications: string[];
  completed: boolean;
};
export type Newsroom = {
  (mode: z.infer<typeof modeSchema>, signal?: AbortSignal): Promise<NewsroomResult>;
  allowsPublish?: boolean;
};

export function summarizeNewsroomOutput(output: string, exitCode: number | null): NewsroomResult {
  const drafts = new Set<string>();
  const publications = new Set<string>();
  let finish: Extract<NewsroomEvent, { event: 'run_finished' }> | undefined;
  let busy = false;
  for (const line of output.split('\n')) {
    if (!line.startsWith('{')) continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      continue;
    }
    const { data } = eventSchema.safeParse(value);
    if (data?.event === 'draft_created') drafts.add(data.remoteId);
    if (data?.event === 'published') publications.add(data.url);
    if (data?.event === 'run_already_active') busy = true;
    if (data?.event === 'run_finished') finish = data;
  }
  return {
    drafts: [...drafts],
    publications: [...publications],
    completed: exitCode === 0 && !busy && finish?.failures === 0,
  };
}

export function configureNewsroom(env: NodeJS.ProcessEnv): Newsroom | undefined {
  const directory = env.LOOP_LETTERPAD_NEWSROOM_DIR;
  const credentials = env.LOOP_LETTERPAD_NEWSROOM_ENV_FILE;
  const database = env.LOOP_LETTERPAD_NEWSROOM_DB;
  const mode = env.LOOP_LETTERPAD_NEWSROOM_MODE;
  if (!directory && !credentials && !database && !mode) return;
  if (
    !directory ||
    !credentials ||
    !database ||
    !mode ||
    ![directory, credentials, database].every((path) => path.startsWith('/'))
  ) {
    throw Error(
      'Newsroom requires absolute worker, environment and database paths plus an explicit mode',
    );
  }
  const verifiedMode = modeSchema.parse(mode);
  const run: Newsroom = (requested, signal) => {
    if (requested === 'publish' && verifiedMode !== 'publish') {
      return Promise.reject(Error('Newsroom publishing is disabled'));
    }
    return new Promise((resolveResult) => {
      const child = spawn(
        process.execPath,
        ['--env-file=' + credentials, resolve(directory, 'src/main.js')],
        {
          cwd: directory,
          env: {
            NEWSROOM_MODE: requested,
            NEWSROOM_DB: database,
            NEWSROOM_HOMEPAGE_FILE: resolve(dirname(database), 'homepage.json'),
          },
          stdio: ['ignore', 'pipe', 'ignore'],
          signal: signal
            ? AbortSignal.any([signal, AbortSignal.timeout(10 * 60 * 1000)])
            : AbortSignal.timeout(10 * 60 * 1000),
          killSignal: 'SIGKILL',
        },
      );
      let output = '';
      // Worker details are private, and only known receipt fields are persisted.
      child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
        output = (output + chunk).slice(-128 * 1024);
      });
      child.on('error', () => undefined);
      child.on('close', (code) => resolveResult(summarizeNewsroomOutput(output, code)));
    });
  };
  run.allowsPublish = verifiedMode === 'publish';
  return run;
}
