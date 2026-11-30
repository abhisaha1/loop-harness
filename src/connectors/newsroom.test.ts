import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { configureNewsroom, summarizeNewsroomOutput } from './newsroom';

test('keeps verified receipt fields even when publication is followed by a worker failure', () => {
  const output = [
    { event: 'draft_created', remoteId: 'post-id' },
    { event: 'published', url: 'https://buildlog.letterpad.app/post/fixture' },
    { event: 'published', url: 'http://unexpected.example/post/fixture' },
    { event: 'run_finished', failures: 1 },
  ]
    .map((event) => JSON.stringify(event))
    .join('\n');
  expect(summarizeNewsroomOutput(output, 1)).toEqual({
    completed: false,
    drafts: ['post-id'],
    publications: ['https://buildlog.letterpad.app/post/fixture'],
  });
});

test('spawns an explicitly configured worker against the persistent database', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'loop-newsroom-worker-'));
  try {
    const database = join(directory, 'state.sqlite');
    const env = join(directory, 'worker.env');
    writeFileSync(env, 'NEWSROOM_MODE=publish\nNEWSROOM_DB=wrong\n');
    mkdirSync(join(directory, 'src'));
    writeFileSync(
      join(directory, 'src/main.js'),
      `
      if (process.env.NEWSROOM_MODE !== 'draft' || process.env.NEWSROOM_DB !== ${JSON.stringify(database)})
        process.exit(1);
      console.log(JSON.stringify({ event: 'draft_created', remoteId: 'original-id' }));
      console.log(JSON.stringify({ event: 'run_finished', failures: 0 }));
    `,
    );
    const run = configureNewsroom({
      LOOP_LETTERPAD_NEWSROOM_DIR: directory,
      LOOP_LETTERPAD_NEWSROOM_ENV_FILE: env,
      LOOP_LETTERPAD_NEWSROOM_DB: database,
      LOOP_LETTERPAD_NEWSROOM_MODE: 'draft',
    });
    expect(await run?.('draft')).toEqual({
      completed: true,
      drafts: ['original-id'],
      publications: [],
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
