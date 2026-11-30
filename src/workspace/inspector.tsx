import { StepFields } from './step-fields';
import { ActionFields } from './action-fields';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { Textarea } from '../components/ui/textarea';
import type { WorkspaceState } from './use-workspace';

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
  runEvents,
  currentRun,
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
                </>
              ) : inspectorTab === 'Context' ? (
                <p className="text-muted">Target: 4K tokens. No execution context yet.</p>
              ) : (
                stepEvents.length ? (
                  <div className="space-y-3">
                    {stepEvents.map((event, index) => (
                      <article key={`${event.runId}-${index}`} className="border-b border-border pb-3">
                        <div className="font-medium text-foreground">{event.state}</div>
                        <p className="mt-1 whitespace-pre-wrap break-words text-muted">{event.summary}</p>
                        <time className="mt-1 block text-muted">{new Date(event.occurredAt).toLocaleString()}</time>
                        {event.artifacts.map((id) => (
                          <a
                            key={id}
                            className="mt-2 block underline"
                            href={'/api/workflows/' + encodeURIComponent(currentRun?.workflowId ?? '') + '/artifacts/' + encodeURIComponent(id)}
                          >
                            Download artifact
                          </a>
                        ))}
                      </article>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted">No executions of this step in the latest run. See workflow run history in the activity panel below.</p>
                )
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
