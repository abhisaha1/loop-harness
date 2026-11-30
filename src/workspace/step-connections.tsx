import { useState } from 'react';
import { Button } from '../components/ui/button';
import type { WorkspaceState } from './use-workspace';

type Props = Pick<
  WorkspaceState,
  'active' | 'edges' | 'nodes' | 'selected' | 'connect' | 'removeEdge' | 'removeStep'
>;

export function StepConnections({
  active,
  edges,
  nodes,
  selected,
  connect,
  removeEdge,
  removeStep,
}: Props) {
  const [linkTarget, setLinkTarget] = useState('');
  const outgoing = edges.filter((edge) => edge.source === selected);
  const conditional = active?.data.spec?.type === 'condition';
  const nextBranch = conditional
    ? !outgoing.some((edge) => edge.label === 'true')
      ? 'true'
      : !outgoing.some((edge) => edge.label === 'false')
        ? 'false'
        : undefined
    : undefined;
  const canConnect = conditional ? Boolean(nextBranch) : outgoing.length === 0;

  return (
    <>
      <section className="space-y-3 border-t border-border pt-4">
        <h3 className="font-medium text-foreground">Step connections</h3>
        {outgoing.map((edge) => (
          <div
            key={edge.id}
            className="flex items-center justify-between gap-2 rounded border border-border px-2 py-1.5"
          >
            <span className="truncate text-muted">
              {conditional ? `${String(edge.label).toUpperCase()} → ` : 'Next → '}
              {nodes.find((node) => node.id === edge.target)?.data.label ?? edge.target}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Remove link"
              onClick={() => removeEdge(edge.id)}
            >
              Remove
            </Button>
          </div>
        ))}
        <label className="block text-muted">
          Connect to
          <select
            className="mt-2 block min-h-10 w-full rounded bg-sidebar px-2"
            aria-label="Connect step to"
            value={linkTarget}
            onChange={(event) => setLinkTarget(event.target.value)}
          >
            <option value="">Choose a step</option>
            {nodes
              .filter((node) => node.id !== selected)
              .map((node) => (
                <option key={node.id} value={node.id}>
                  {node.data.label}
                </option>
              ))}
          </select>
        </label>
        {conditional && (
          <p className="text-muted">This link will use the {nextBranch ?? 'available'} branch.</p>
        )}
        {!conditional && !canConnect && (
          <p className="text-muted">
            Remove the current link before choosing a different next step.
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={!canConnect || !linkTarget}
          onClick={() => {
            connect({
              source: selected,
              target: linkTarget,
              sourceHandle: null,
              targetHandle: null,
            });
            setLinkTarget('');
          }}
        >
          Connect steps
        </Button>
      </section>
      <Button
        type="button"
        variant="secondary"
        className="w-full text-red-300 hover:text-red-200"
        onClick={() => removeStep(selected)}
      >
        Delete step
      </Button>
    </>
  );
}
