import { useEffect, useRef, useState } from 'react';
import { Settings2, X } from 'lucide-react';
import { StepFields } from './step-fields';
import { ActionFields } from './action-fields';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import type { WorkspaceState } from './use-workspace';
import { StepConnections } from './step-connections';
import { connectWorkflowSteps } from './graph-editing';
import { finishedRunId } from './handoff-api';
import type { WorkflowNode } from './saved-graph';

export function StepEditor({ inspect, active, selectedWorkflow, ...workspace }: WorkspaceState) {
  if (!inspect || !active || selectedWorkflow?.archived) return null;
  return (
    <Editor
      key={active.id}
      step={active}
      workspace={workspace}
      workflowId={selectedWorkflow?.graph.id}
    />
  );
}

function Editor({
  step,
  workspace,
  workflowId,
}: {
  step: NonNullable<WorkspaceState['active']>;
  workspace: Omit<WorkspaceState, 'inspect' | 'active' | 'selectedWorkflow'>;
  workflowId?: string;
}) {
  const {
    instructions,
    nodes,
    skills,
    capabilities,
    executorSecrets,
    setNodes,
    setInstructions,
    setEdges,
    setInspect,
    setMessage,
    removeStep,
    currentRun,
  } = workspace;
  const dialog = useRef<HTMLDialogElement>(null);
  const [label, setLabel] = useState(step.data.label);
  const [prompt, setPrompt] = useState(instructions[step.id] ?? '');
  const [spec, setSpec] = useState(step.data.spec);
  const [edges, changeEdges] = useState(workspace.edges);
  const [remove, setRemove] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  const runId = finishedRunId(currentRun, workflowId);
  const close = () => dialog.current?.close();
  function save() {
    if (remove) {
      removeStep(step.id);
      return;
    }
    setNodes((items) =>
      items.map((item) =>
        item.id === step.id
          ? {
              ...item,
              data: {
                ...item.data,
                label,
                spec,
                provider: spec?.type === 'agent' ? spec.provider : item.data.provider,
              },
            }
          : item,
      ),
    );
    setInstructions((previous) => ({ ...previous, [step.id]: prompt }));
    setEdges(edges);
    setMessage('Step updated. Save changes to update the workflow.');
    close();
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="step-editor-title"
      onClose={() => setInspect(false)}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border border-border bg-background text-foreground shadow-2xl backdrop:bg-black/65 sm:m-auto sm:h-[min(48rem,90dvh)] sm:w-[min(46rem,92vw)] sm:rounded-xl"
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-border p-4">
          <h2 id="step-editor-title" className="flex min-w-0 items-center gap-2 font-semibold">
            <Settings2 size={17} className="shrink-0 text-primary" />
            <span className="truncate">Configure {step.data.label}</span>
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Close configuration"
            onClick={close}
          >
            <X size={17} />
          </Button>
        </header>
        <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4 text-sm sm:p-6">
          {remove ? (
            <p>Remove this step and its connections from the workflow draft?</p>
          ) : (
            <>
              <label className="block">
                Step name
                <Input
                  className="mt-1"
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                />
              </label>
              {spec?.type === 'action' ? (
                <ActionFields
                  node={spec}
                  nodes={nodes}
                  change={(key, value) =>
                    setSpec({ ...spec, input: { ...spec.input, [key]: value } })
                  }
                />
              ) : (
                <>
                  {(!spec || spec.type === 'agent') && (
                    <label className="block">
                      Instructions
                      <Textarea
                        className="mt-1"
                        rows={8}
                        value={prompt}
                        onChange={(event) => setPrompt(event.target.value)}
                      />
                    </label>
                  )}
                  {spec && (
                    <StepFields
                      node={spec}
                      skills={skills}
                      capabilities={capabilities}
                      secrets={executorSecrets}
                      change={(node: WorkflowNode) => setSpec(node)}
                    />
                  )}
                </>
              )}
              <StepConnections
                active={step}
                workflowId={workflowId}
                runId={runId}
                updateHandoff={(id, handoff) =>
                  changeEdges((items) =>
                    items.map((edge) =>
                      edge.id === id ? { ...edge, data: { ...edge.data, handoff } } : edge,
                    ),
                  )
                }
                selected={step.id}
                nodes={nodes}
                edges={edges}
                connect={(connection) =>
                  changeEdges((items) =>
                    connectWorkflowSteps(
                      items,
                      connection.source,
                      connection.target,
                      spec?.type === 'condition',
                      connection,
                    ),
                  )
                }
                removeEdge={(id) => changeEdges((items) => items.filter((edge) => edge.id !== id))}
                removeStep={() => setRemove(true)}
              />
            </>
          )}
        </div>
        <footer className="flex shrink-0 justify-end gap-2 border-t border-border p-4">
          <Button type="button" variant="outline" onClick={remove ? () => setRemove(false) : close}>
            {remove ? 'Keep step' : 'Cancel'}
          </Button>
          <Button type="button" onClick={save} disabled={!remove && !label.trim()}>
            {remove ? 'Remove step' : 'Save step'}
          </Button>
        </footer>
      </div>
    </dialog>
  );
}
