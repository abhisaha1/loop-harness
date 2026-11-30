import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import type { WorkspaceState } from './use-workspace';

import { Workflow, Plus, Search, Layers, Circle, Sparkles } from 'lucide-react';
export function Sidebar({
  nav,
  setNav,
  setCreating,
  setSkillsOpen,
  query,
  setQuery,
  name,
  saved,
  load,
}: WorkspaceState) {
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
        className={
          (nav ? 'flex' : 'hidden') +
          ' fixed inset-y-0 left-0 z-40 w-[224px] flex-col border-r border-border bg-sidebar p-3 lg:static lg:flex'
        }
      >
        <div className="flex items-center gap-2 px-2 py-2 font-semibold">
          <span className="grid size-7 place-items-center rounded-md bg-primary text-white">
            <Workflow size={16} />
          </span>
          Loop Harness
        </div>
        <Button
          className="mt-5 w-full justify-start"
          variant="outline"
          onClick={() => {
            setCreating(true);
            setNav(false);
          }}
        >
          <Plus size={14} /> New workflow
        </Button>
        <Button
          className="mt-2 w-full justify-start"
          variant="ghost"
          onClick={() => {
            setSkillsOpen(true);
            setNav(false);
          }}
        >
          <Sparkles size={14} /> Skills
        </Button>
        <div className="relative mt-3">
          <Search size={14} className="absolute left-2.5 top-2.5 text-muted" />
          <Input
            className="pl-8"
            placeholder="Search workflows"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <div className="mt-6 px-2 text-[11px] font-medium text-muted">Workflows</div>
        {name.toLowerCase().includes(query.toLowerCase()) && (
          <Button
            variant="ghost"
            className="mt-2 w-full justify-start bg-accent px-2"
            onClick={() => setNav(false)}
          >
            <Layers size={15} />
            <span className="flex-1 truncate text-left">{name}</span>
            <Circle size={10} className="text-muted" />
          </Button>
        )}
        {saved
          .filter((s) => s.graph.goal.toLowerCase().includes(query.toLowerCase()))
          .map((s) => (
            <Button
              key={s.version}
              variant="ghost"
              className="mt-1 w-full justify-start"
              onClick={() => load(s)}
            >
              <Layers size={14} />
              <span className="truncate">{s.graph.goal}</span>
            </Button>
          ))}
        <div className="mt-auto border-t border-border px-2 pt-3 text-xs text-muted">
          <div className="flex items-center gap-2 text-foreground">
            <span className="size-1.5 rounded-full bg-emerald-400" /> Local workspace
          </div>
        </div>
      </aside>
    </>
  );
}
