import { HandoffSample } from './handoff-preview';
import type { SavedRecordedReview } from '../evolution-review';
export function ImprovementSuggestion({
  suggestion,
}: {
  suggestion: NonNullable<SavedRecordedReview['recommendation']>;
}) {
  const { change, preview } = suggestion;
  const title = describeChange(change);
  return (
    <>
      <div className="space-y-1">
        <p className="text-muted">
          {suggestion.evidenceStep} · {suggestion.evidenceKind}
        </p>
        <blockquote className="whitespace-pre-wrap border-l border-border pl-2">
          {suggestion.quote}
        </blockquote>
        {suggestion.evidenceContext?.clippedForReview && (
          <p className="text-muted">The reviewer saw excerpts of this record.</p>
        )}
        {suggestion.evidenceContext?.captureLimitReached && (
          <p className="text-muted">
            This record reached its capture limit. Later output may be missing.
          </p>
        )}
      </div>
      <p className="font-medium">{title}</p>
      {preview.connector && (
        <dl className="space-y-1 rounded border border-border p-3">
          {preview.connector.settings.map((item) => (
            <div key={item.label}>
              <dt className="font-medium">{item.label}</dt>
              <dd>
                {item.currentValue} → {item.suggestedValue}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {preview.handoff && (
        <p>
          Handoff for {preview.handoff.step} · {preview.handoff.previous ?? 'All preceding steps'} →{' '}
          {preview.handoff.source}
        </p>
      )}
      {preview.mappedHandoff && (
        <section className="space-y-2">
          <p className="text-muted">
            {preview.mappedHandoff.handoff.fields
              .map((field) => field.name + ' (' + field.type + ')')
              .join(', ')}
          </p>
          {preview.mappedHandoff.sample && <HandoffSample preview={preview.mappedHandoff.sample} />}
        </section>
      )}
      {preview.skill && (
        <section className="space-y-2">
          <h4 className="font-medium">{preview.skill.name} · Workflow-specific revision</h4>
          <p className="text-muted">
            {preview.skill.mode === 'append' ? 'Append guidance' : 'Replace guidance'}
          </p>
          <PromptDiff current={preview.skill.current} suggested={preview.skill.proposed} />
        </section>
      )}
      {preview.requirement && (
        <div className="space-y-2 rounded border border-border p-3">
          <p>
            {preview.requirement.label} requires{' '}
            {preview.requirement.resource === 'external_write'
              ? 'external write approval'
              : preview.requirement.resource + ' configuration'}
            .
          </p>
          <p className="text-muted">Resolve the requirement, then analyze this run again.</p>
          <a className="text-primary underline" href="/settings">
            Open Settings
          </a>
        </div>
      )}
      <PromptDiff current={preview.currentInstructions} suggested={preview.instructions} />
      {preview.agentSettings?.map((agent) => (
        <section key={agent.step} className="space-y-2 rounded border border-border p-3">
          <h4 className="font-medium">{agent.step}</h4>
          {agent.settings.length > 0 && (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-muted">
                  <th scope="col">Setting</th>
                  <th scope="col">Current</th>
                  <th scope="col">Suggested</th>
                </tr>
              </thead>
              <tbody>
                {agent.settings.map(({ label, currentValue, suggestedValue }) => (
                  <tr key={label}>
                    <th scope="row" className="pr-2 font-normal">
                      {label}
                    </th>
                    <td className="pr-2 break-all">{currentValue}</td>
                    <td className="break-all">{suggestedValue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <PromptDiff current={agent.currentInstructions} suggested={agent.instructions} />
        </section>
      ))}
      {(preview.entry || preview.addedEdges.length > 0 || preview.removedEdges.length > 0) && (
        <ul className="space-y-1 text-muted">
          {preview.entry && <li>Start at {preview.entry}</li>}
          {preview.removedEdges.map((edge) => (
            <li key={'remove:' + edge.from + edge.when + edge.to}>
              Remove connection {edge.from} → {edge.to}
              {edge.when === 'always' ? '' : ' (' + edge.when + ')'}
            </li>
          ))}
          {preview.addedEdges.map((edge) => (
            <li key={'add:' + edge.from + edge.when + edge.to}>
              Add connection {edge.from} → {edge.to}
              {edge.when === 'always' ? '' : ' (' + edge.when + ')'}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function PromptDiff({ current, suggested }: { current: string | null; suggested: string | null }) {
  if (!current && !suggested) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {[
        ['Current instructions', current],
        ['Suggested instructions', suggested],
      ].map(
        ([label, text]) =>
          text && (
            <div key={label} className="min-w-0 rounded border border-border p-3">
              <p className="mb-2 font-medium">{label}</p>
              <p className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-muted">
                {text}
              </p>
            </div>
          ),
      )}
    </div>
  );
}

function describeChange(change: NonNullable<SavedRecordedReview['recommendation']>['change']) {
  switch (change.kind) {
    case 'add_step':
      return 'Insert agent ' + change.step;
    case 'delete_step':
      return 'Remove step ' + change.step;
    case 'move_step':
      return 'Move ' + change.step + ' before ' + change.before;
    case 'split_step':
      return 'Split ' + change.step + ' and add ' + change.firstStep;
    case 'change_handoff':
      return 'Change handoff for ' + change.step;
    case 'map_handoff':
      return 'Map handoff from ' + change.from + ' to ' + change.to;
    case 'revise_skill':
      return 'Revise the skill used by ' + change.step;
    case 'configure_agents':
      return 'Update agent configuration';
    case 'configure_action':
      return 'Configure connector step ' + change.step;
    case 'switch_action':
      return 'Switch connector for ' + change.step;
    case 'add_action':
      return 'Insert connector step ' + change.step;
    case 'request_access':
      return 'Access required';
    case 'markdown_report':
      return 'Use Markdown for ' + change.step;
    case 'update_prompt':
      return 'Update instructions for ' + change.step;
  }
}
