import { StepFields } from './step-fields';
import { ActionFields } from './action-fields';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import type { WorkspaceState } from './use-workspace';
import { StepConnections } from './step-connections';
import { StepHistory } from './step-history';

import { Settings2, X, Play } from 'lucide-react';
export function JobInspector({
  inspect,
  setInspect,
  active,
  inspectorTab,
  setInspectorTab,
  setNodes,
  selected,
  instructions,
  setInstructions,
  nodes,
  skills,
  capabilities,
  executorSecrets,
  runEvents,
  currentRun,
  edges,
  connect,
  removeStep,
  removeEdge,
}: WorkspaceState) {
  const stepEvents = runEvents.filter((event) => event.nodeId === selected);
  return (
    <>
      {inspect && (
        <button
          aria-label="Close inspector"
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setInspect(false)}
        />
      )}
      <aside
        className={
          (inspect ? 'block' : 'hidden') +
          ' fixed inset-x-0 bottom-0 z-40 max-h-[75dvh] overflow-auto rounded-t-xl border border-border bg-sidebar lg:static lg:block lg:w-[292px] lg:max-h-none lg:rounded-none lg:border-y-0 lg:border-r-0'
        }
      >
        <div className="flex h-11 items-center justify-between border-b border-border px-4 text-xs text-muted">
          <span className="flex items-center gap-2">
            <Settings2 size={14} /> Job inspector
          </span>
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Close inspector"
            onClick={() => setInspect(false)}
          >
            <X size={15} />
          </Button>
        </div>
        {active ? (
          <>
            <div className="px-4 pt-4 text-base font-semibold">{active.data.label}</div>
            <div className="mt-3 flex border-b border-border px-2">
              {['Configuration', 'Context', 'Step history'].map((t) => (
                <button
                  key={t}
                  onClick={() => setInspectorTab(t)}
                  className={
                    'px-2 py-2 text-[11px] ' +
                    (inspectorTab === t ? 'border-b border-primary text-foreground' : 'text-muted')
                  }
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="space-y-4 p-4 text-xs">
              {inspectorTab === 'Configuration' ? (
                <>
                  <label className="block text-muted">
                    Job name
                    <Input
                      className="mt-2"
                      value={active.data.label}
                      onChange={(e) =>
                        setNodes((ns) =>
                          ns.map((n) =>
                            n.id === selected
                              ? { ...n, data: { ...n.data, label: e.target.value } }
                              : n,
                          ),
                        )
                      }
                    />
                  </label>
                  {active.data.spec?.type === 'action' ? (
                    <ActionFields
                      node={active.data.spec}
                      nodes={nodes}
                      change={(key, value) =>
                        setNodes((items) =>
                          items.map((item) => {
                            const spec = item.data.spec;
                            if (item.id !== selected || spec?.type !== 'action') return item;
                            return {
                              ...item,
                              data: {
                                ...item.data,
                                spec: { ...spec, input: { ...spec.input, [key]: value } },
                              },
                            };
                          }),
                        )
                      }
                    />
                  ) : (
                    (!active.data.spec || active.data.spec.type === 'agent') && (
                      <label className="block text-muted">
                        Instructions
                        <Textarea
                          className="mt-2"
                          rows={5}
                          value={instructions[selected] ?? ''}
                          onChange={(e) =>
                            setInstructions((v) => ({ ...v, [selected]: e.target.value }))
                          }
                        />
                      </label>
                    )
                  )}
                  {active.data.spec && active.data.spec.type !== 'action' && (
                    <StepFields
                      node={active.data.spec}
                      skills={skills}
                      capabilities={capabilities}
                      secrets={executorSecrets}
                      change={(spec) =>
                        setNodes((items) =>
                          items.map((item) =>
                            item.id === selected
                              ? {
                                  ...item,
                                  data: {
                                    ...item.data,
                                    spec,
                                    provider:
                                      spec.type === 'agent' ? spec.provider : item.data.provider,
                                  },
                                }
                              : item,
                          ),
                        )
                      }
                    />
                  )}
                  <div className="flex justify-between text-muted">
                    Provider <span className="text-foreground">{active.data.provider}</span>
                  </div>
                  <div className="flex justify-between text-muted">
                    Job type <span className="text-foreground">{active.data.kind}</span>
                  </div>
                  <Button disabled variant="outline" className="w-full">
                    <Play size={13} /> Run standalone
                  </Button>
                  <StepConnections
                    active={active}
                    edges={edges}
                    nodes={nodes}
                    selected={selected}
                    connect={connect}
                    removeEdge={removeEdge}
                    removeStep={removeStep}
                  />
                </>
              ) : inspectorTab === 'Context' ? (
                <p className="text-muted">Target: 4K tokens. No execution context yet.</p>
              ) : (
                <StepHistory events={stepEvents} workflowId={currentRun?.workflowId} />
              )}
            </div>
          </>
        ) : (
          <p className="p-4 text-xs text-muted">Select a job to inspect it.</p>
        )}
      </aside>
    </>
  );
}
