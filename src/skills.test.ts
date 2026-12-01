import { afterEach, expect, test, vi } from 'vitest';
import { openSkillLibrary } from './skills';

afterEach(() => vi.unstubAllGlobals());

test('browses skills from an explicitly selected Git branch', async () => {
  const ref = 'feat/agent-capability-executor';
  const content = Buffer.from(
    '---\nname: Loop Harness browser\ndescription: Browser guidance\n---\nUse the granted browser tool.',
  ).toString('base64');
  const request = vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    if (url === 'https://api.github.com/repos/abhisaha1/loop-harness')
      return Response.json({ default_branch: 'main' });
    if (url.endsWith(`/git/trees/${encodeURIComponent(ref)}?recursive=1`))
      return Response.json({
        tree: [
          {
            type: 'blob',
            path: 'skills/loop-harness-browser/SKILL.md',
            sha: 'a'.repeat(40),
          },
        ],
      });
    if (url.includes('/contents/skills/loop-harness-browser/SKILL.md?ref='))
      return Response.json({ encoding: 'base64', content });
    throw new Error('Unexpected GitHub request: ' + url);
  });
  vi.stubGlobal('fetch', request);
  const library = openSkillLibrary('/tmp/loop-skill-branch-test');
  const skills = await library.browse(
    `https://github.com/abhisaha1/loop-harness?ref=${encodeURIComponent(ref)}`,
  );
  expect(skills).toHaveLength(1);
  expect(skills[0]).toMatchObject({ name: 'Loop Harness browser', ref });
  expect(request.mock.calls[1][0]).toContain(encodeURIComponent(ref));
});
