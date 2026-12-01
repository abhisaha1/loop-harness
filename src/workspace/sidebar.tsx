import { useState } from 'react';
import { Workflow, Plus, Search, Layers, MoreHorizontal, Sparkles, Settings } from 'lucide-react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import type { SavedWorkflow } from './api';
import type { WorkspaceState } from './use-workspace';
import { WorkflowTrashDialog } from './workflow-trash-dialog';

export function Sidebar({
  nav,
  setNav,
  setCreating,
  setSkillsOpen,
  setProviderSettingsOpen,
  query,
  setQuery,
  saved,
  selectedWorkflow,
  load,
  setSaved,
  setMessage,
}: WorkspaceState) {
  const [target, setTarget] = useState<SavedWorkflow>();
  const [menu, setMenu] = useState('');
  const visible = saved.filter((item) =>
    item.graph.goal.toLowerCase().includes(query.trim().toLowerCase()),
  );
  function renderWorkflow(item: SavedWorkflow) {
    const id = item.graph.id;
    const selected = id === selectedWorkflow?.graph.id;
    return (
      <li key={id} className={'rounded-md ' + (selected ? 'bg-accent ring-1 ring-border' : '')}>
        <div className="flex items-start">
          <button
            type="button"
            aria-current={selected ? 'page' : undefined}
            className="flex min-w-0 flex-1 items-start gap-2 px-2 py-2.5 text-left text-sm hover:bg-accent/70 focus-visible:outline focus-visible:outline-primary"
            onClick={() => {
              setMenu('');
              load(item);
            }}
          >
            <Layers className="mt-1 shrink-0 text-muted" size={14} />
            <span className="min-w-0 break-words">{item.graph.goal}</span>
          </button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-expanded={menu === id}
            aria-label={'Actions for ' + item.graph.goal}
            className="shrink-0"
            onClick={() => setMenu(menu === id ? '' : id)}
          >
            <MoreHorizontal size={17} />
          </Button>
        </div>
        {menu === id && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className={'mb-1 ml-7 ' + (item.archived ? '' : 'text-red-300')}
            onClick={() => {
              setMenu('');
              setTarget(item);
            }}
          >
            {item.archived ? 'Restore workflow' : 'Delete workflow'}
          </Button>
        )}
      </li>
    );
  }
  const workflows = visible.filter((item) => !item.archived);
  const trash = visible.filter((item) => item.archived);
  return (
    <>
      {nav && (
        <button
          aria-label="Close navigation"
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setNav(false)}
        />
      )}
      <aside
        aria-label="Workflows"
        className={
          (nav ? 'flex' : 'hidden') +
          ' fixed inset-y-0 left-0 z-40 w-[min(85vw,300px)] shrink-0 flex-col border-r border-border bg-sidebar p-3 lg:static lg:flex lg:w-[clamp(224px,22vw,272px)]'
        }
      >
        <div className="flex items-center gap-2 px-2 py-2 font-semibold">
          <span className="grid size-7 place-items-center rounded-md bg-primary text-white">
            <Workflow size={16} />
          </span>
          Loop Harness
        </div>
        <Button
          className="mt-3 w-full justify-start"
          onClick={() => {
            setCreating(true);
            setNav(false);
          }}
        >
          <Plus size={14} /> New workflow
        </Button>
        <div className="relative my-3">
          <Search size={14} className="absolute left-2.5 top-2.5 text-muted" />
          <Input
            className="pl-8"
            aria-label="Search workflows"
            placeholder="Search workflows"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-1 pb-3">
          <ul className="space-y-1">
            {workflows.map(renderWorkflow)}
            {!workflows.length && (
              <li className="px-2 py-3 text-sm text-muted">
                {query ? 'No matching workflows' : 'No saved workflows'}
              </li>
            )}
          </ul>
          {trash.length > 0 && (
            <details className="border-t border-border pt-3">
              <summary className="cursor-pointer px-2 pb-2 text-sm text-muted">
                Trash ({trash.length})
              </summary>
              <ul className="space-y-1">{trash.map(renderWorkflow)}</ul>
            </details>
          )}
        </div>
        <div className="shrink-0 border-t border-border pt-2">
          <Button
            variant="ghost"
            className="w-full justify-start"
            onClick={() => {
              setSkillsOpen(true);
              setNav(false);
            }}
          >
            <Sparkles size={14} /> Skills
          </Button>
          <Button
            variant="ghost"
            className="w-full justify-start"
            onClick={() => {
              setProviderSettingsOpen(true);
              setNav(false);
            }}
          >
            <Settings size={14} /> AI model settings
          </Button>
        </div>
      </aside>
      {target && (
        <WorkflowTrashDialog
          item={target}
          close={() => setTarget(undefined)}
          changed={(item) => {
            setSaved((all) =>
              all.map((current) => (current.graph.id === item.graph.id ? item : current)),
            );
            if (selectedWorkflow?.graph.id === item.graph.id) load(item, false);
            setMessage(
              item.archived
                ? 'Workflow moved to Trash.'
                : 'Workflow restored. Its schedule is paused.',
            );
          }}
        />
      )}
    </>
  );
}
