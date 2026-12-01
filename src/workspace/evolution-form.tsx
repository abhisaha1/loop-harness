import type { FormEvent } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import type { EvolutionControls } from '../evolution-config';

export type EvolutionStatus = ReturnType<EvolutionControls['status']> & {
  learning: { id: string; body: string } | null;
};

export function EvolutionForm({
  status,
  busy,
  save,
}: {
  status: EvolutionStatus;
  busy: boolean;
  save: (settings: EvolutionStatus['settings'], run: boolean) => Promise<void>;
}) {
  function enable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void save(
      {
        enabled: true,
        fixture: String(data.get('fixture')),
        rubric: String(data.get('rubric')),
        judgeModel: String(data.get('judgeModel')),
      },
      true,
    );
  }

  return (
    <form className="space-y-3" onSubmit={enable}>
      <p className="text-muted">
        {status.settings.enabled ? 'Enabled.' : 'Disabled.'} After a successful run, Loop checks the
        latest learning against step outputs before testing a change. Experiments use OpenCode
        credits.
      </p>
      {!status.supported && (
        <p role="status">
          Activate a text-only OpenCode workflow with no browser, scripts, skills, secrets, or
          artifacts. Continuous schedules are unsupported.
        </p>
      )}
      {status.supported && !status.available && (
        <p role="status">Configure an OpenCode key and select a model in AI Settings.</p>
      )}
      {status.learning ? (
        <div className="rounded border border-border p-2">
          <p className="font-medium">Latest learning</p>
          <p className="line-clamp-3 whitespace-pre-wrap text-muted">{status.learning.body}</p>
        </div>
      ) : (
        <p role="status">Save a learning in the Learnings tab before enabling evolution.</p>
      )}
      <label className="block">
        Sample input
        <Textarea
          name="fixture"
          defaultValue={status.settings.fixture}
          required
          maxLength={3800}
          rows={3}
        />
      </label>
      <label className="block">
        How to judge improvements
        <Textarea
          name="rubric"
          defaultValue={status.settings.rubric}
          required
          maxLength={4000}
          rows={4}
        />
      </label>
      <label className="block">
        Judge model (optional)
        <Input
          name="judgeModel"
          defaultValue={status.settings.judgeModel}
          placeholder={status.currentModel || 'Use the current OpenCode model'}
          maxLength={120}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          type="submit"
          disabled={busy || !status.available || !status.supported || !status.learning}
        >
          {status.settings.enabled ? 'Save and run' : 'Enable and run'}
        </Button>
        {status.settings.enabled && (
          <Button
            size="sm"
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => void save({ ...status.settings, enabled: false }, false)}
          >
            Disable evolution
          </Button>
        )}
      </div>
    </form>
  );
}
