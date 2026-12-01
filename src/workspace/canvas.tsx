import type { WorkspaceState } from './use-workspace';
import { useEffect, useRef, useState } from 'react';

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
  setTab,
  setInspectorTab,
  add,
  currentRun,
  runEvents,
  selectedWorkflow,
  version,
  load,
  setSaved,
}: WorkspaceState) {
  const [stepMenuOpen, setStepMenuOpen] = useState(false);
  const focusedFailure = useRef('');
  useEffect(() => {
    if (!currentRun || !['failed', 'blocked'].includes(currentRun.state)) return;
    const failure = [...runEvents]
      .reverse()
      .find(
        (event) => event.runId === currentRun.id && ['failed', 'blocked'].includes(event.state),
      );
    if (!failure) return;
    const key = currentRun.id + ':' + failure.nodeId;
    if (focusedFailure.current === key) return;
    focusedFailure.current = key;
    setSelected(failure.nodeId);
    setInspect(true);
    setTab('Logs');
    setInspectorTab('Step history');
  }, [currentRun?.id, currentRun?.state, runEvents]);
  return (
    <>
      <section className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-border px-4 text-xs text-muted">
          <span>Workflow canvas</span>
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
        </div>
        <div className="min-h-0 min-w-0 flex-1">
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
        {selectedWorkflow && (
          <EvolutionPanel
            key={selectedWorkflow.graph.id}
            workflowId={selectedWorkflow.graph.id}
            version={version}
            onApplied={(item) => {
              setSaved((all) =>
                all.map((current) => (current.graph.id === item.graph.id ? item : current)),
              );
              load(item, false);
            }}
          />
        )}
      </section>
    </>
  );
}
