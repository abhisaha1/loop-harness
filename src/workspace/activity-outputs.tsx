import { FileText } from 'lucide-react';
import type { ArtifactRecord, HandoffReceipt, RunReceipt } from './run-api';
import { HandoffsView } from './handoffs-view';

type Props = {
  tab: string;
  workflowId: string;
  handoffs: HandoffReceipt[];
  artifacts: ArtifactRecord[];
  runs: RunReceipt[];
};

export function ActivityOutputs(props: Props) {
  if (props.tab === 'Handoffs') return <HandoffsView items={props.handoffs} runs={props.runs} />;
  return <ArtifactsView items={props.artifacts} workflowId={props.workflowId} />;
}

function ArtifactsView({ items, workflowId }: { items: ArtifactRecord[]; workflowId: string }) {
  return (
    <div className="space-y-2 p-4">
      {items.length ? (
        items.map((artifact) => (
          <article
            key={artifact.id}
            className="flex items-center justify-between gap-3 rounded border border-border p-3 text-xs"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-medium">
                <FileText size={13} /> {artifact.name}
              </div>
              <p className="mt-1 text-muted">
                Run {artifact.run.slice(0, 8)} · {Number(artifact.size).toLocaleString()} bytes ·
                SHA-256 {artifact.checksum.slice(0, 12)}…
              </p>
            </div>
            <a
              className="shrink-0 underline"
              href={
                '/api/workflows/' +
                encodeURIComponent(workflowId) +
                '/artifacts/' +
                encodeURIComponent(artifact.id)
              }
            >
              Download
            </a>
          </article>
        ))
      ) : (
        <p className="text-xs text-muted">
          No artifacts yet. Run an action such as Write artifact, Google reports, or Newsroom to
          create one.
        </p>
      )}
    </div>
  );
}
