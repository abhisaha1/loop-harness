import { Input } from '../components/ui/input';
import type { WorkflowNode } from './saved-graph';

export function StepFields({
  node,
  change,
}: {
  node: Exclude<WorkflowNode, { type: 'action' }>;
  change: (next: WorkflowNode) => void;
}) {
  if (node.type === 'timer')
    return (
      <label className="block">
        Wait in seconds
        <Input
          className="mt-2"
          type="number"
          min="1"
          value={node.seconds || ''}
          onChange={(event) => change({ ...node, seconds: event.target.valueAsNumber })}
        />
      </label>
    );
  if (node.type === 'agent')
    return (
      <label className="block">
        Agent provider
        <select
          className="mt-2 block w-full bg-sidebar"
          value={node.provider}
          onChange={(event) =>
            change({ ...node, provider: event.target.value as typeof node.provider })
          }
        >
          <option value="mock">Mock</option>
          <option value="codex">Codex</option>
          <option value="opencode">OpenCode</option>
        </select>
      </label>
    );
  const predicate = node.predicate;
  return (
    <>
      <label className="block">
        Evaluate
        <select
          className="mt-2 block w-full bg-sidebar"
          value={predicate.field}
          onChange={(event) =>
            change({
              ...node,
              predicate:
                event.target.value === 'success'
                  ? { field: 'success', operator: 'eq', value: true }
                  : { field: 'score', operator: 'gte', value: 0 },
            })
          }
        >
          <option value="success">Previous step succeeded</option>
          <option value="score">Previous step score</option>
        </select>
      </label>
      {predicate.field === 'score' && (
        <>
          <label className="block">
            Comparison
            <select
              className="mt-2 block w-full bg-sidebar"
              value={predicate.operator}
              onChange={(event) =>
                change({
                  ...node,
                  predicate: {
                    ...predicate,
                    operator: event.target.value as typeof predicate.operator,
                  },
                })
              }
            >
              <option value="gte">At least</option>
              <option value="lte">At most</option>
              <option value="eq">Equal to</option>
            </select>
          </label>
          <Input
            aria-label="Threshold"
            type="number"
            value={String(predicate.value)}
            onChange={(event) =>
              change({ ...node, predicate: { ...predicate, value: event.target.valueAsNumber } })
            }
          />
        </>
      )}
      <p className="text-muted">
        The first connection is the true branch. The second is the false branch.
      </p>
    </>
  );
}
