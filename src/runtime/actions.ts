import { actionInputs } from '../../packages/shared/action-input';
import type { openArtifacts } from '../artifacts';
import type { ActionNode, ActionResult, Cursor } from '../engine';
import type { createGoogleCollector, GoogleSnapshot } from '../connectors/google';
import type { Newsroom } from '../connectors/newsroom';
import { assessSnapshot, rankOpportunity } from '../connectors/search-opportunity';

type LiveCollector = ReturnType<typeof createGoogleCollector>;
type Collector = (
  now: number,
  domain: string,
  lagDays: number,
  step: string,
) => ReturnType<LiveCollector>;

export function createActions(
  artifacts: Pick<ReturnType<typeof openArtifacts>, 'get' | 'save'>,
  collect?: Collector,
  newsroom?: Newsroom,
  now = Date.now,
) {
  const capabilities = {
    google_report: Boolean(collect),
    search_opportunity: Boolean(collect),
    newsroom_run: Boolean(newsroom),
    record_note: true,
    write_artifact: true,
  };
  function forRun(workflow: string, run: string, signal: AbortSignal) {
    const save = (name: string, value: unknown) =>
      artifacts.save(
        workflow,
        run,
        name,
        'application/json',
        Buffer.from(JSON.stringify(value ?? null, null, 2)),
      ).id;

    return async function execute(node: ActionNode, cursor: Cursor): Promise<ActionResult> {
      if (!capabilities[node.action])
        return { summary: 'Connector is unavailable', status: 'blocked' };
      switch (node.action) {
        case 'google_report': {
          const input = actionInputs.google_report.parse(node.input);
          const snapshot = await collect!(now(), input.domain, input.lagDays, node.id);
          const assessment = assessSnapshot(snapshot);
          const id = save('google-metrics.json', {
            ...snapshot,
            assessment,
            collectedAt: new Date(now()).toISOString(),
            timeZone: 'America/Los_Angeles',
          });
          const fresh = assessment.freshness === 'fresh';
          return {
            summary: fresh
              ? 'Finalized Google metrics for ' + snapshot.start + ' through ' + snapshot.end
              : assessment.reason,
            success: fresh,
            status: !fresh && input.requireFresh ? 'blocked' : undefined,
            outcome: assessment.freshness,
            artifacts: [id],
          };
        }
        case 'search_opportunity': {
          const input = actionInputs.search_opportunity.parse(node.input);
          const id = cursor.outputs?.[input.source]?.[0];
          const snapshot = id && artifacts.get(workflow, id);
          if (
            !snapshot ||
            snapshot.metadata.run !== run ||
            snapshot.metadata.name !== 'google-metrics.json'
          )
            return {
              summary: 'The configured Google report step produced no snapshot',
              status: 'blocked',
            };
          const data = JSON.parse(snapshot.bytes.toString()) as GoogleSnapshot;
          if (assessSnapshot(data).freshness !== 'fresh')
            return {
              summary: 'Search opportunity deferred because the report is incomplete',
              outcome: 'skipped',
              success: false,
            };
          const brief = rankOpportunity(data, input);
          return brief
            ? {
                summary: 'Opportunity brief created',
                outcome: 'brief_created',
                score: brief.baseline.impressions,
                artifacts: [save('opportunity-brief.json', { ...brief, snapshotId: id })],
              }
            : {
                summary: 'No page and query met the configured thresholds',
                outcome: 'skipped',
                success: false,
              };
        }
        case 'newsroom_run': {
          const input = actionInputs.newsroom_run.parse(node.input);
          const receipt = await newsroom!(input.mode, signal);
          const artifact = save('newsroom-receipt.json', receipt);
          const counts =
            receipt.publications.length + ' published, ' + receipt.drafts.length + ' drafted';
          return {
            summary: receipt.completed
              ? 'Newsroom completed with ' + counts
              : 'Newsroom needs reconciliation. Receipt contains ' + counts,
            status: receipt.completed ? undefined : 'blocked',
            outcome: !receipt.completed
              ? 'held'
              : receipt.publications.length
                ? 'published'
                : receipt.drafts.length
                  ? 'draft_created'
                  : 'skipped',
            artifacts: [artifact],
          };
        }
        case 'record_note':
          return { summary: actionInputs.record_note.parse(node.input).text };
        case 'write_artifact': {
          const { name, value } = actionInputs.write_artifact.parse(node.input);
          return { summary: 'Artifact saved', artifacts: [save(name, value)] };
        }
      }
    };
  }
  return { capabilities, forRun };
}
