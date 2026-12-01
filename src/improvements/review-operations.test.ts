import { expect, test } from 'vitest';
import { workflow } from '../../packages/shared/index';
import { listReviewActions } from '../connectors/review-catalog';
import { validateReviewChange } from '../evolution-review-change';
import { applySkillRevision, declaredSkillTools } from '../skill-tools';

const graph = workflow.parse({
  id: 'sample',
  goal: 'Gather verified information',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
  entry: 'a',
  nodes: [
    { id: 'a', type: 'agent', provider: 'mock', instructions: 'Collect' },
    { id: 'b', type: 'agent', provider: 'mock', instructions: 'Verify', skill: 'source-skill' },
    {
      id: 'c',
      type: 'agent',
      provider: 'mock',
      instructions: 'Write',
      artifactName: 'report.json',
    },
  ],
  edges: [
    { from: 'a', to: 'b' },
    { from: 'b', to: 'c' },
  ],
});
const content = '---\nname: Source selection\nallowed-tools: Bash\n---\nUse the primary source.';
const catalog = {
  capabilities: [],
  skills: [
    { id: 'source-skill', name: 'Source selection', description: 'Find sources', tools: [] },
  ],
  skillContent: { 'source-skill': content },
  actions: listReviewActions({ newsroom_run: true, record_note: true, write_artifact: true }),
};

test('reorders and splits agents, and pins an explicit handoff', () => {
  const moved = validateReviewChange(graph, { kind: 'move_step', step: 'b', before: 'a' }).graph;
  expect(moved.entry).toBe('b');
  expect(moved.edges).toContainEqual({ from: 'b', to: 'a', when: 'always' });
  const split = validateReviewChange(graph, {
    kind: 'split_step',
    step: 'c',
    firstStep: 'outline',
    firstInstructions: 'Outline the report',
    remainingInstructions: 'Write using the outline',
  }).graph;
  expect(split.nodes.find((node) => node.id === 'c')).toMatchObject({
    artifactName: 'report.json',
    handoffFrom: 'outline',
  });
  const pinned = validateReviewChange(graph, {
    kind: 'change_handoff',
    step: 'c',
    from: 'b',
  });
  expect(pinned.graph.nodes[2]).toMatchObject({ handoffFrom: 'b' });
  expect(() =>
    validateReviewChange(graph, { kind: 'change_handoff', step: 'c', from: 'a' }),
  ).toThrow('immediately preceding');
});

test('scopes a replacement skill to one workflow step and retains tool metadata', () => {
  const plan = validateReviewChange(
    graph,
    {
      kind: 'revise_skill',
      step: 'b',
      mode: 'replace',
      instructions: 'Use only canonical links.',
    },
    catalog,
  );
  const updated = plan.graph.nodes[1];
  expect(updated).toMatchObject({ skillRevision: { source: 'source-skill', mode: 'replace' } });
  if (updated.type !== 'agent') throw Error('Expected an agent');
  const next = applySkillRevision(content, updated.skillRevision);
  expect(next).toContain('Use only canonical links.');
  expect(next).not.toContain('Use the primary source.');
  expect(declaredSkillTools(next)).toEqual(['Bash']);
  expect(graph.nodes[1]).not.toHaveProperty('skillRevision');
});

test('inserts and switches registered connector actions and exposes missing access', () => {
  const inserted = validateReviewChange(
    graph,
    {
      kind: 'add_action',
      step: 'note',
      before: 'a',
      action: 'record_note',
      input: { text: 'Start here' },
    },
    catalog,
  ).graph;
  expect(inserted.entry).toBe('note');
  expect(
    validateReviewChange(
      inserted,
      {
        kind: 'switch_action',
        step: 'note',
        action: 'write_artifact',
        input: { name: 'input.json', value: 'sample' },
      },
      catalog,
    ).graph.nodes.find(({ id }) => id === 'note'),
  ).toMatchObject({ action: 'write_artifact' });
  expect(() =>
    validateReviewChange(
      inserted,
      {
        kind: 'switch_action',
        step: 'note',
        action: 'newsroom_run',
        input: { mode: 'publish' },
      },
      catalog,
    ),
  ).toThrow('authorization');
  expect(
    validateReviewChange(
      graph,
      {
        kind: 'request_access',
        resource: 'integration',
        id: 'google_report',
      },
      catalog,
    ).preview.requirement,
  ).toMatchObject({ label: 'Google reports', available: false });
});

test('can switch a terminal report to Markdown with an explicit artifact diff', () => {
  const plan = validateReviewChange(graph, {
    kind: 'markdown_report',
    step: 'c',
    instructions: 'Write a concise Markdown report with citations.',
  });
  expect(plan.graph.nodes[2]).toMatchObject({ artifactName: 'report.md' });
  expect(plan.preview.agentSettings?.[0].settings[0]).toMatchObject({
    currentValue: 'report.json',
    suggestedValue: 'report.md',
  });
  const intermediate = workflow.parse({
    ...graph,
    nodes: graph.nodes.map((node) =>
      node.id === 'b' ? { ...node, artifactName: 'sources.json' } : node,
    ),
  });
  expect(() =>
    validateReviewChange(intermediate, {
      kind: 'markdown_report',
      step: 'b',
      instructions: 'Write a Markdown report',
    }),
  ).toThrow('terminal');
});
