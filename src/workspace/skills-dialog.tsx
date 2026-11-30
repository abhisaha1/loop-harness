import { useState } from 'react';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import {
  browseSkills,
  installSkill,
  removeSkill,
  type SkillListing,
  type SkillSummary,
} from './api';

export function SkillsDialog({
  open,
  close,
  skills,
  refresh,
}: {
  open: boolean;
  close: () => void;
  skills: SkillSummary[];
  refresh: () => Promise<void>;
}) {
  const [source, setSource] = useState('');
  const [catalog, setCatalog] = useState<SkillListing[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  if (!open) return null;

  async function browse() {
    setBusy(true);
    setMessage('');
    try {
      setCatalog(await browseSkills(source));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to browse skills');
    } finally {
      setBusy(false);
    }
  }

  async function install(skill: SkillListing) {
    setBusy(true);
    setMessage('');
    try {
      await installSkill(skill);
      await refresh();
      setMessage(`Installed ${skill.name}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to install skill');
    } finally {
      setBusy(false);
    }
  }

  async function uninstall(skill: SkillSummary) {
    setBusy(true);
    setMessage('');
    try {
      await removeSkill(skill.id);
      await refresh();
      setMessage(`Removed ${skill.name}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to remove skill');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="skills-title"
        className="max-h-[85dvh] w-full max-w-2xl overflow-auto rounded-xl border border-border bg-sidebar p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="skills-title" className="font-semibold">
              Skill library
            </h2>
            <p className="mt-1 text-sm text-muted">
              Browse public GitHub repositories for SKILL.md files. Add ?ref=branch-name to browse a
              branch instead of the default branch, then install skills for Agent steps.
            </p>
          </div>
          <Button variant="ghost" onClick={close}>
            Close
          </Button>
        </div>
        <div className="my-4 flex gap-2">
          <Input
            aria-label="GitHub repository URL"
            placeholder="https://github.com/owner/repo?ref=branch-name"
            value={source}
            onChange={(event) => setSource(event.target.value)}
          />
          <Button disabled={busy || !source.trim()} onClick={() => void browse()}>
            {busy ? 'Loading…' : 'Browse'}
          </Button>
        </div>
        {message && (
          <p role="status" className="mb-3 text-sm text-muted">
            {message}
          </p>
        )}
        <div className="space-y-2">
          {catalog.map((skill) => {
            const installed = skills.some(
              (item) =>
                item.source === skill.source &&
                item.path === skill.path &&
                item.revision === skill.revision,
            );
            return (
              <article
                key={skill.path}
                className="flex items-center justify-between gap-3 rounded border border-border p-3"
              >
                <div className="min-w-0">
                  <div className="font-medium">{skill.name}</div>
                  <p className="text-xs text-muted">{skill.description}</p>
                  <p className="mt-1 truncate text-[11px] text-muted">{skill.path}</p>
                  {skill.tools.length > 0 && (
                    <p className="text-[11px] text-muted">Needs tools: {skill.tools.join(', ')}</p>
                  )}
                </div>
                <Button size="sm" disabled={busy || installed} onClick={() => void install(skill)}>
                  {installed ? 'Installed' : 'Install'}
                </Button>
              </article>
            );
          })}
          {catalog.length === 0 && (
            <p className="py-3 text-sm text-muted">Browse a repository to find skills.</p>
          )}
        </div>
        <h3 className="mt-6 border-t border-border pt-4 text-sm font-medium">Installed skills</h3>
        <div className="mt-2 space-y-2">
          {skills.map((skill) => (
            <article
              key={skill.id}
              className="flex items-center justify-between gap-3 rounded border border-border p-3"
            >
              <div className="min-w-0">
                <div className="font-medium">{skill.name}</div>
                <p className="text-xs text-muted">{skill.description}</p>
                {skill.tools.length > 0 && (
                  <p className="text-[11px] text-muted">Needs tools: {skill.tools.join(', ')}</p>
                )}
              </div>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void uninstall(skill)}
              >
                Remove
              </Button>
            </article>
          ))}
          {skills.length === 0 && <p className="py-2 text-sm text-muted">No skills installed.</p>}
        </div>
        <p className="mt-4 border-t border-border pt-3 text-xs text-muted">
          Skill files are instructions, not permissions. The selected Agent provider still controls
          available tools; review a skill before installing it.
        </p>
      </section>
    </div>
  );
}
