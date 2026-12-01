import { edgeHandoff } from './handoff-edge';
import type { WorkspaceState } from './use-workspace';
import { useState } from 'react';
import { stepStates } from './run-status';

import { newSteps, type NewStep } from './saved-graph';
import { ReactFlow, Background, Controls, MarkerType } from '@xyflow/react';
import { EvolutionPanel } from './evolution-panel';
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
  selectedWorkflow,
  version,
}: WorkspaceState) {
  const [stepMenuOpen, setStepMenuOpen] = useState(false);
  const archived = selectedWorkflow?.archived;
  const status = stepStates(currentRun, runEvents);
  return (
    <>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-4 text-xs text-muted">
          <span>Workflow canvas</span>
          {!archived && (
            <div className="relative flex items-center gap-2">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={stepMenuOpen}
                onClick={() => setStepMenuOpen((open) => !open)}
                className="min-h-9 rounded border border-border bg-sidebar px-3 py-1.5 text-sm text-foreground hover:bg-muted/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Add step <span aria-hidden="true">⌄</span>
              </button>
              {stepMenuOpen && (
                <div
                  role="menu"
                  aria-label="Choose a step type"
                  className="absolute right-0 top-full z-20 mt-1 min-w-48 rounded-md border border-border bg-sidebar p-1 shadow-lg"
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setStepMenuOpen(false);
                  }}
                >
                  {Object.entries(newSteps).map(([step, label]) => (
                    <button
                      key={step}
                      type="button"
                      role="menuitem"
                      className="block min-h-10 w-full rounded px-3 py-2 text-left text-sm text-foreground hover:bg-muted/20 focus-visible:bg-muted/20 focus-visible:outline-none"
                      onClick={() => {
                        add(step as NewStep);
                        setStepMenuOpen(false);
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        <div className="min-h-0 min-w-0 flex-1">
          <ReactFlow
            nodes={nodes.map((node) => ({
              ...node,
              data: {
                ...node.data,
                executionState: status.get(node.id),
              },
            }))}
            edges={edges.map((edge) => (edgeHandoff(edge) ? { ...edge, label: 'Handoff' } : edge))}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={archived ? undefined : connect}
            nodesConnectable={!archived}
            nodesDraggable={!archived}
            deleteKeyCode={null}
            onNodeClick={(_, n) => {
              setSelected(n.id);
              if (!archived) setInspect(true);
            }}
            onEdgeClick={(_, edge) => {
              if (archived || !edgeHandoff(edge)) return;
              setSelected(edge.source);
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
        {selectedWorkflow && !archived && (
          <EvolutionPanel
            key={selectedWorkflow.graph.id}
            workflowId={selectedWorkflow.graph.id}
            version={version}
          />
        )}
      </section>
    </>
  );
}
