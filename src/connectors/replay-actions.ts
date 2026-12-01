import { actionInputs } from '../../packages/shared/action-input';
import type { Workflow } from '../../packages/shared/index';
import { EvolutionFailure } from '../evolution-response';
import { createActions } from '../runtime/actions';
import type { openArtifacts } from '../artifacts';
import type { RunEvent } from '../run-history';
import { googleReplaySnapshot } from './google';

type ArtifactStore = Pick<ReturnType<typeof openArtifacts>, 'get' | 'save'>;
type ReadArtifact = (step: string, name: string) => Buffer | undefined;

export type RecordedActionCase = {
  baseline: Workflow;
  events: RunEvent[];
  runId: string;
  startedAt: number;
  artifacts: Pick<ArtifactStore, 'get'>;
};

function recordedArtifact(fixture: RecordedActionCase): ReadArtifact {
  return (step, name) => {
    for (const event of fixture.events.filter((item) => item.nodeId === step).reverse()) {
      for (const id of event.artifacts) {
        const record = fixture.artifacts.get(fixture.baseline.id, id);
        if (
          record?.metadata.run === fixture.runId &&
          record.metadata.name === name &&
          record.bytes.length <= 64 * 1024
        )
          return record.bytes;
      }
    }
  };
}

export function replayActions(
  fixture: RecordedActionCase,
  storage: ArtifactStore,
  signal: AbortSignal,
) {
  const read = recordedArtifact(fixture);
  const adapter = createActions(
    storage,
    async (_now, domain, lagDays, step) => {
      const matches = fixture.baseline.nodes.filter((node) => {
        if (node.type !== 'action' || node.action !== 'google_report') return false;
        const original = actionInputs.google_report.safeParse(node.input);
        return (
          original.success && original.data.domain === domain && original.data.lagDays === lagDays
        );
      });
      const recordedStep =
        matches.find((node) => node.id === step) ?? (matches.length === 1 ? matches[0] : undefined);
      const bytes = recordedStep && read(recordedStep.id, 'google-metrics.json');
      if (!bytes)
        throw new EvolutionFailure('No matching recorded connector input for step ' + step + '.');
      try {
        const snapshot = googleReplaySnapshot.parse(JSON.parse(bytes.toString('utf8')));
        if (snapshot.domain === domain) return snapshot;
      } catch {
        // Invalid recorded data cannot serve as a replay fixture.
      }
      throw new EvolutionFailure('Recorded connector data is invalid for step ' + step + '.');
    },
    undefined,
    () => fixture.startedAt,
  );
  return adapter.forRun(fixture.baseline.id, fixture.runId, signal);
}
