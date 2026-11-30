import { Textarea } from '../components/ui/textarea';
import { Button } from '../components/ui/button';
import { Brain, FileText, GitBranch } from 'lucide-react';
import type { ArtifactRecord, HandoffReceipt, LearningRecord } from './run-api';

type Props = {
  tab: string;
  workflowId: string;
  handoffs: HandoffReceipt[];
  learnings: LearningRecord[];
  artifacts: ArtifactRecord[];
  learningDraft: string;
  setLearningDraft: (value: string) => void;
  addLearning: () => Promise<void>;
  savingLearning: boolean;
};

export function ActivityOutputs(props: Props) {
  if (props.tab === 'Handoffs') return <HandoffsView items={props.handoffs} />;
  if (props.tab === 'Learnings') return <LearningsView {...props} />;
  return <ArtifactsView items={props.artifacts} workflowId={props.workflowId} />;
}

function HandoffsView({ items }: { items: HandoffReceipt[] }) {
  return (
    <div className="space-y-2 p-4">
      {items.length ? (
        items.map((handoff, index) => (
          <article
            key={`${handoff.run}-${handoff.job}-${index}`}
            className="rounded border border-border p-3 text-xs"
          >
            <div className="flex items-center gap-2 font-medium">
              <GitBranch size={13} /> {handoff.job}{' '}
              <span className="text-muted">run {handoff.run.slice(0, 8)}</span>
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-muted">{handoff.summary}</p>
            {handoff.nextActions.length > 0 && (
              <p className="mt-2">Next: {handoff.nextActions.join(' · ')}</p>
            )}
            {handoff.questions.length > 0 && (
              <p className="mt-1">Questions: {handoff.questions.join(' · ')}</p>
            )}
            {handoff.artifactIds.map((id) => (
              <p key={id} className="mt-1 text-muted">
                Artifact {id.slice(0, 8)}
              </p>
            ))}
          </article>
        ))
      ) : (
        <p className="text-xs text-muted">
          No handoffs yet. Run this workflow to save each step’s summary and artifact references
          here.
        </p>
      )}
    </div>
  );
}

function LearningsView({
  learnings,
  learningDraft,
  setLearningDraft,
  addLearning,
  savingLearning,
}: Props) {
  return (
    <div className="space-y-3 p-4">
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void addLearning();
        }}
      >
        <label className="flex-1 text-xs text-muted">
          Save a learning for future Agent steps
          <Textarea
            className="mt-1"
            rows={2}
            maxLength={4000}
            value={learningDraft}
            onChange={(event) => setLearningDraft(event.target.value)}
            placeholder="Record a useful finding or preference…"
          />
        </label>
        <Button size="sm" disabled={savingLearning || !learningDraft.trim()}>
          {savingLearning ? 'Saving…' : 'Save learning'}
        </Button>
      </form>
      {learnings.length ? (
        learnings.map((learning) => (
          <article key={learning.id} className="rounded border border-border p-3 text-xs">
            <div className="flex items-center gap-2 font-medium">
              <Brain size={13} /> {learning.source}{' '}
              <time className="text-muted">
                {new Date(Number(learning.created)).toLocaleString()}
              </time>
            </div>
            <p className="mt-2 whitespace-pre-wrap break-words text-muted">{learning.body}</p>
          </article>
        ))
      ) : (
        <p className="text-xs text-muted">
          No learnings saved yet. Add one above; matching learnings are included in later Agent
          prompts for this workflow.
        </p>
      )}
    </div>
  );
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
