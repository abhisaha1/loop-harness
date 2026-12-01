import { Input } from '../components/ui/input';
import type { WorkflowNode } from './saved-graph';

type AgentNode = Extract<WorkflowNode, { type: 'agent' }>;

export function AgentExecutionLimits({
  node,
  change,
}: {
  node: AgentNode;
  change: (next: WorkflowNode) => void;
}) {
  return (
    <fieldset className="space-y-3 rounded border border-border p-3">
      <legend className="px-1 font-medium text-foreground">Agent execution limits</legend>
      <LimitField
        label="Maximum tool calls"
        value={node.maxToolCalls ?? 48}
        min={1}
        max={128}
        onChange={(value) => change({ ...node, maxToolCalls: value })}
      />
      <LimitField
        label="Tool output budget (characters)"
        value={node.maxToolOutputChars ?? 48000}
        min={4000}
        max={128000}
        onChange={(value) => change({ ...node, maxToolOutputChars: value })}
      />
      <LimitField
        label="Final response limit (characters)"
        value={node.maxOutputChars ?? 24000}
        min={4000}
        max={128000}
        onChange={(value) => change({ ...node, maxOutputChars: value })}
      />
      <p className="text-muted">
        Limits prevent runaway calls and oversized model output. Responses are rejected when too
        large instead of silently truncated.
      </p>
    </fieldset>
  );
}

function LimitField({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange(value: number): void;
}) {
  return (
    <label className="block text-xs">
      {label}
      <Input
        className="mt-1"
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(event) => {
          const next = event.target.valueAsNumber;
          if (Number.isInteger(next) && next >= min && next <= max) onChange(next);
        }}
      />
    </label>
  );
}
