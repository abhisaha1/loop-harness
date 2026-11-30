import type { WorkflowNode } from './saved-graph';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Search, CheckCircle2, FileText, Circle } from 'lucide-react';
export type Job = Node<
  { label: string; kind: string; provider: string; executionState?: string; spec?: WorkflowNode },
  'job'
>;
function JobCard({ data, selected }: NodeProps<Job>) {
  const Icon =
    data.kind === 'Research' ? Search : data.kind === 'Evaluate' ? CheckCircle2 : FileText;
  return (
    <div
      className={
        'w-[210px] rounded-lg border bg-[#202126] shadow-sm ' +
        (selected ? 'border-[#8984e9] ring-1 ring-[#8984e9]/30' : 'border-[#393a42]')
      }
    >
      <Handle type="target" position={Position.Top} />
      <div className="flex items-center gap-2.5 px-3 py-3">
        <div className="rounded-md bg-[#30303c] p-2 text-[#a6a2ee]">
          <Icon size={15} />
        </div>
        <div className="min-w-0">
          <div className="truncate font-medium text-[13px]">{data.label}</div>
          <div className="text-[11px] text-muted">
            {data.kind} · {data.provider}
          </div>
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-border px-3 py-2 text-[10px] text-muted">
        <span className="flex items-center gap-1.5">
          <Circle size={10} /> {data.executionState ?? 'Idle'}
        </span>
        {(!data.spec || data.spec.type === 'agent') && <span>4K context</span>}
      </div>
      <Handle type="source" position={Position.Bottom} />
    </div>
  );
}
export const nodeTypes = { job: JobCard };
