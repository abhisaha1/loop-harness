import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { workflow } from '../packages/shared/index';
import { openEvolutionHistory } from './evolution-history';
import { evolveAtBoundary, rollbackRegression } from './evolution-loop';
import { createEvolutionEvaluator } from './evolution-evaluator';
import type { Evaluation } from './evolution';
import type { Provider } from './providers';
import { openVersions } from './versions';

const fixture = 'Atlas shipped 12 fixes.';
const graph = workflow.parse({
  id: 'evolution-demo',
  goal: 'Summarize the shipment and verify the figure',
  metric: { name: 'quality', direction: 'maximize' },
  status: 'active',
  schedule: { type: 'manual' },
  entry: 'extract',
  nodes: ['extract', 'draft', 'summarize'].map((id) => ({
    id,
    type: 'agent',
    provider: 'opencode',
    instructions: id,
  })),
  edges: [
    { from: 'extract', to: 'draft' },
    { from: 'draft', to: 'summarize' },
  ],
});
const verificationStep = {
  id: 'verify',
  type: 'agent',
  provider: 'opencode',
  instructions: 'verify',
};
const success = (summary: string) => ({ status: 'success' as const, summary });

export async function runEvolutionDemo() {
  const dir = mkdtempSync(join(tmpdir(), 'evolution-demo-'));
  const file = join(dir, 'loop.sqlite');
  try {
    const versions = openVersions(file);
    try {
      const receipts = openEvolutionHistory(file);
      try {
        let regression = false;
        const executor: Provider = {
          async run(prompt) {
            if (prompt.startsWith('verify')) {
              return success(regression ? 'Atlas shipped 99 fixes.' : fixture + ' Verified.');
            }
            return success(fixture);
          },
        };
        const judge: Provider = {
          async run(prompt) {
            const { output } = JSON.parse(prompt.slice(prompt.indexOf('\n') + 1)) as {
              output: string;
            };
            const passed = output.includes(fixture);
            return success(
              JSON.stringify({
                passed,
                score: passed ? (output.includes('Verified.') ? 100 : 70) : 20,
              }),
            );
          },
        };
        const initial = versions.activate(graph, undefined, true);
        const options: Parameters<typeof evolveAtBoundary>[0] = {
          versions,
          minimumImprovement: 5,
          atomic: true,
          record: receipts.record,
          validate: (candidate) => {
            workflow.parse(candidate);
          },
          evaluate: createEvolutionEvaluator(
            executor,
            judge,
            'Check the number and whether it was verified.',
          ),
          propose: async (candidate, version) => ({
            baseVersion: version,
            rationale:
              version === initial ? 'Add a verification step' : 'Remove the verification step',
            entry: candidate.entry,
            nodes: version === initial ? [...candidate.nodes, verificationStep] : graph.nodes,
            edges:
              version === initial
                ? [...candidate.edges, { from: 'summarize', to: 'verify' }]
                : graph.edges,
          }),
        };
        const promoted = await evolveAtBoundary(options, graph.id, fixture, initial);
        if (!promoted || versions.head(graph.id) !== promoted) throw Error('Demo promotion failed');
        const promotedSteps = versions.get(graph.id, promoted)?.nodes.length;
        if (await evolveAtBoundary(options, graph.id, fixture, promoted))
          throw Error('Demo accepted the inferior proposal');
        regression = true;
        const restored = await rollbackRegression(options, graph.id, promoted, initial, fixture);
        if (!restored || versions.head(graph.id) !== restored) throw Error('Demo rollback failed');
        const restoredSteps = versions.get(graph.id, restored)?.nodes.length;
        const decisions = receipts
          .list(graph.id)
          .reverse()
          .map((row) => {
            const outcome = JSON.parse(String(row.payload)) as {
              before: Evaluation;
              after: Evaluation;
            };
            return {
              decision: String(row.decision),
              baseline: outcome.before.score,
              candidate: outcome.after.score,
            };
          });
        return {
          steps: { original: graph.nodes.length, promoted: promotedSteps, restored: restoredSteps },
          decisions,
        };
      } finally {
        receipts.close();
      }
    } finally {
      versions.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
