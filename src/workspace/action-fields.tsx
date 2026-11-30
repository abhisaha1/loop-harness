import { Input } from '../components/ui/input';
import type { Job } from './job-card';

type Action = Extract<NonNullable<Job['data']['spec']>, { type: 'action' }>;

export function ActionFields({
  node,
  nodes,
  change,
}: {
  node: Action;
  nodes: Job[];
  change: (key: string, value: unknown) => void;
}) {
  const text = (label: string, key: string, placeholder = '') => (
    <label className="block text-muted">
      {label}
      <Input
        className="mt-2"
        placeholder={placeholder}
        value={String(node.input[key] ?? '')}
        onChange={(event) => change(key, event.target.value)}
      />
    </label>
  );
  const number = (label: string, key: string, initial: number, step = 1) => (
    <label className="block text-muted">
      {label}
      <Input
        className="mt-2"
        type="number"
        step={step}
        value={String(node.input[key] ?? initial)}
        onChange={(event) => change(key, event.target.valueAsNumber)}
      />
    </label>
  );
  switch (node.action) {
    case 'google_report':
      return (
        <>
          {text('Domain', 'domain', 'example.com')}
          {number('Reporting lag in days', 'lagDays', 3)}
          <label>
            <input
              type="checkbox"
              checked={node.input.requireFresh !== false}
              onChange={(event) => change('requireFresh', event.target.checked)}
            />{' '}
            Stop if the reporting window is incomplete
          </label>
        </>
      );
    case 'search_opportunity':
      return (
        <>
          <label className="block">
            Google report step
            <select
              className="mt-2 block w-full bg-sidebar"
              value={String(node.input.source ?? '')}
              onChange={(event) => change('source', event.target.value)}
            >
              <option value="">Select a step</option>
              {nodes
                .filter(
                  (item) =>
                    item.data.spec?.type === 'action' && item.data.spec.action === 'google_report',
                )
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.data.label}
                  </option>
                ))}
            </select>
          </label>
          {number('Minimum impressions', 'minImpressions', 100)}
          {number('Maximum CTR as a fraction', 'maxCtr', 0.02, 0.01)}
          {number('Maximum position', 'maxPosition', 15)}
        </>
      );
    case 'newsroom_run':
      return (
        <label className="block">
          Mode
          <select
            className="mt-2 block w-full bg-sidebar"
            value={String(node.input.mode ?? 'draft')}
            onChange={(event) => change('mode', event.target.value)}
          >
            <option value="draft">Create drafts</option>
            <option value="publish">Publish reviewed stories</option>
          </select>
        </label>
      );
    case 'record_note':
      return text('Note', 'text');
    case 'write_artifact':
      return (
        <>
          {text('Filename', 'name')}
          {text('Content', 'value')}
        </>
      );
  }
}
