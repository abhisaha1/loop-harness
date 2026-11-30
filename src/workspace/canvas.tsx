import type { WorkspaceState } from './use-workspace';

import { newSteps, type NewStep } from './saved-graph';
import { ReactFlow, Background, Controls, MarkerType } from '@xyflow/react';
import { nodeTypes } from './job-card';
export function WorkflowCanvas({
  nodes,
  edges,
  onNodesChange,
  onEdgesChange,
  connect,
  setSelected,
  setInspect,
  add,
  currentRun,
  runEvents,
}: WorkspaceState) {
  return (
    <>
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-11 items-center justify-between border-b border-border px-4 text-xs text-muted">
          <span>Workflow canvas</span>
          <div className="flex items-center gap-2">
            <select
              aria-label="Add step"
              className="rounded bg-sidebar p-2"
              value=""
              onChange={(event) => add(event.target.value as NewStep)}
            >
              <option value="" disabled>
                Add step
              </option>
              {Object.entries(newSteps).map(([action, label]) => (
                <option key={action} value={action}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="h-[480px] min-h-[420px] flex-1 lg:h-[540px]">
          <ReactFlow
            nodes={nodes.map((node) => ({
              ...node,
              data: {
                ...node.data,
                executionState:
                  runEvents.filter((event) => event.nodeId === node.id).at(-1)?.state ??
                  (currentRun?.currentNode === node.id ? 'running' : undefined),
              },
            }))}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={connect}
            onNodeClick={(_, n) => {
              setSelected(n.id);
              setInspect(true);
            }}
            fitView
            fitViewOptions={{ padding: 0.22, maxZoom: 1 }}
            defaultEdgeOptions={{
              type: 'smoothstep',
              markerEnd: { type: MarkerType.ArrowClosed, color: '#8580a0' },
              style: { stroke: '#777785' },
            }}
            colorMode="dark"
          >
            <Background gap={20} size={1} color="#303138" />
            <Controls showInteractive={false} />
          </ReactFlow>
        </div>
      </section>
    </>
  );
}
