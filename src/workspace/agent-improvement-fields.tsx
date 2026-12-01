import type { AgentNode } from '../engine';

export function AgentImprovementFields({
  node,
  change,
}: {
  node: AgentNode;
  change: (node: AgentNode) => void;
}) {
  return (
    <>
      {node.skillRevision && (
        <div className="space-y-2 rounded border border-border p-3">
          <p>Workflow-specific skill revision</p>
          <button
            type="button"
            className="text-sm underline"
            onClick={() => {
              const updated = { ...node };
              delete updated.skillRevision;
              change(updated);
            }}
          >
            Use installed skill guidance
          </button>
        </div>
      )}
      {node.handoffFrom && (
        <div className="space-y-2 rounded border border-border p-3">
          <p>Handoff from {node.handoffFrom}</p>
          <button
            type="button"
            className="text-sm underline"
            onClick={() => {
              const updated = { ...node };
              delete updated.handoffFrom;
              change(updated);
            }}
          >
            Use all preceding outputs
          </button>
        </div>
      )}
    </>
  );
}
