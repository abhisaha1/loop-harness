import { it, expect } from 'vitest';
import { planDraft } from './planner';

it('preserves the original goal and rejects malformed output', async () => {
  const signal = new AbortController().signal;
  const graph = await planDraft(
    'read',
    {
      async run() {
        return {
          status: 'success',
          summary: JSON.stringify({
            goal: 'changed',
            status: 'active',
            metric: { name: 'quality', direction: 'maximize' },
            entry: 'a',
            nodes: [{ id: 'a', type: 'agent', provider: 'mock', instructions: 'read' }],
            edges: [],
          }),
        };
      },
    },
    signal,
  );
  expect(graph.goal).toBe('read');
  expect(graph.status).toBe('draft');
  await expect(
    planDraft(
      'read',
      {
        async run() {
          return { status: 'success', summary: 'bad' };
        },
      },
      signal,
    ),
  ).rejects.toThrow();
});

it('plans with registered skills and capabilities and grants skill-required tools dynamically', async () => {
  let prompt = '';
  const graph = await planDraft(
    'Research current product updates',
    {
      async run(input) {
        prompt = input;
        return {
          status: 'success',
          summary: JSON.stringify({
            metric: { name: 'quality', direction: 'maximize' },
            entry: 'a',
            nodes: [
              {
                id: 'a',
                type: 'agent',
                provider: 'opencode',
                skill: 'skill-search',
                instructions: 'Search for product updates.',
              },
            ],
            edges: [],
          }),
        };
      },
    },
    new AbortController().signal,
    {
      agentProvider: 'opencode',
      capabilities: [
        {
          id: 'web_access',
          name: 'Web access',
          description: 'Read web pages.',
          tools: ['fetch_page'],
          available: true,
        },
      ],
      skills: [
        {
          id: 'skill-search',
          name: 'Product research',
          description: 'Research product updates.',
          tools: ['fetch_page'],
        },
      ],
    },
  );
  expect(graph.nodes[0]).toMatchObject({ provider: 'opencode', skill: 'skill-search' });
  expect(graph.nodes[0]).toMatchObject({ capabilities: ['web_access'] });
  expect(prompt).toContain('web_access');
  expect(prompt).toContain('skill-search');
});

it('rejects capabilities that are not configured on the Loop instance', async () => {
  await expect(
    planDraft(
      'Research current updates',
      {
        async run() {
          return {
            status: 'success',
            summary: JSON.stringify({
              metric: { name: 'quality', direction: 'maximize' },
              entry: 'a',
              nodes: [
                {
                  id: 'a',
                  type: 'agent',
                  provider: 'opencode',
                  capabilities: ['web_access'],
                  instructions: 'Research updates.',
                },
              ],
              edges: [],
            }),
          };
        },
      },
      new AbortController().signal,
      {
        agentProvider: 'opencode',
        capabilities: [
          {
            id: 'web_access',
            name: 'Web access',
            description: 'Read pages.',
            tools: [],
            available: false,
          },
        ],
        skills: [],
      },
    ),
  ).rejects.toThrow('unavailable executor capability');
});
