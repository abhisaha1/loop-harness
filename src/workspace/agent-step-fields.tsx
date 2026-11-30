import { Input } from '../components/ui/input';
import type { WorkflowNode } from './saved-graph';

type AgentNode = Extract<WorkflowNode, { type: 'agent' }>;
type Capability = { id: string; name: string; description: string; available: boolean };

export function AgentStepFields({
  node,
  change,
  skills,
  capabilities,
  secrets,
}: {
  node: AgentNode;
  change: (next: WorkflowNode) => void;
  skills: { id: string; name: string }[];
  capabilities: Capability[];
  secrets: string[];
}) {
  return (
    <>
      <label className="block">
        Agent provider
        <select
          className="mt-2 block w-full bg-sidebar"
          value={node.provider}
          onChange={(event) =>
            change({ ...node, provider: event.target.value as typeof node.provider })
          }
        >
          <option value="mock">Mock</option>
          <option value="codex">Codex</option>
          <option value="opencode">OpenCode</option>
        </select>
      </label>
      <label className="block">
        Installed skill
        <select
          className="mt-2 block w-full bg-sidebar"
          value={node.skill ?? ''}
          onChange={(event) => {
            const skill = event.target.value;
            const next = { ...node };
            if (skill) next.skill = skill;
            else delete next.skill;
            change(next);
          }}
        >
          <option value="">No skill</option>
          {skills.map((skill) => (
            <option key={skill.id} value={skill.id}>
              {skill.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        Maximum tool calls
        <Input
          className="mt-2"
          type="number"
          min="1"
          max="128"
          value={node.maxToolCalls ?? 48}
          onChange={(event) => {
            const maxToolCalls = event.target.valueAsNumber;
            if (!Number.isInteger(maxToolCalls) || maxToolCalls < 1 || maxToolCalls > 128) return;
            change({ ...node, maxToolCalls });
          }}
        />
        <span className="mt-1 block text-muted">
          If the limit is reached, the agent is asked to summarize completed results. Maximum 128.
        </span>
      </label>
      <fieldset className="space-y-2 rounded border border-border p-3">
        <legend className="px-1 font-medium text-foreground">Executor permissions</legend>
        {capabilities.map((capability) => {
          const granted = node.capabilities ?? [];
          return (
            <label key={capability.id} className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={granted.includes(capability.id)}
                disabled={!capability.available}
                onChange={(event) => {
                  const next = event.target.checked
                    ? [...granted, capability.id]
                    : granted.filter((item) => item !== capability.id);
                  const updated = { ...node, capabilities: next };
                  if (capability.id === 'scripts' && !event.target.checked) delete updated.secrets;
                  change(updated);
                }}
              />
              <span>
                <span className="block text-foreground">{capability.name}</span>
                <span className="block text-muted">{capability.description}</span>
                {!capability.available && (
                  <span className="block text-amber-300">
                    Not configured on this Loop instance.
                  </span>
                )}
              </span>
            </label>
          );
        })}
        {capabilities.length === 0 && (
          <p className="text-muted">No executor capabilities installed.</p>
        )}
        <p className="text-muted">
          Only selected capabilities are exposed to this agent. Changes take effect after saving.
        </p>
      </fieldset>
      {node.capabilities?.includes('scripts') && (
        <fieldset className="space-y-2 rounded border border-border p-3">
          <legend className="px-1 font-medium text-foreground">Secrets available to scripts</legend>
          {secrets.map((name) => {
            const selected = node.secrets ?? [];
            return (
              <label key={name} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selected.includes(name)}
                  onChange={(event) =>
                    change({
                      ...node,
                      secrets: event.target.checked
                        ? [...selected, name]
                        : selected.filter((item) => item !== name),
                    })
                  }
                />
                <span>{name}</span>
              </label>
            );
          })}
          {secrets.length === 0 && (
            <p className="text-muted">
              No secrets configured. Add LOOP_EXECUTOR_SECRET_NAME to the host environment.
            </p>
          )}
          <p className="text-muted">
            Selected values go only to this step’s isolated script process, not the model prompt.
            Agent-controlled scripts can still use or transmit selected secrets; grant only keys
            intended for this workflow.
          </p>
        </fieldset>
      )}
      <label className="block">
        Save agent output as artifact (optional)
        <Input
          className="mt-2"
          value={node.artifactName ?? ''}
          placeholder="result.json"
          onChange={(event) => {
            const artifactName = event.target.value.trim();
            const next = { ...node };
            if (artifactName) next.artifactName = artifactName;
            else delete next.artifactName;
            change(next);
          }}
        />
        <span className="mt-1 block text-muted">
          A .json filename requires valid JSON from the Agent. Later steps receive prior summaries,
          artifacts, and matching workflow learnings.
        </span>
      </label>
      {node.skill && !skills.some((skill) => skill.id === node.skill) && (
        <p className="text-amber-300">This skill is not installed on this Loop Harness instance.</p>
      )}
    </>
  );
}
