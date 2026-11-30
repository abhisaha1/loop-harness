import { ZodError } from 'zod';
import type { Job } from './job-card';

export function workflowErrorMessage(error: unknown, nodes: Job[]) {
  if (!(error instanceof ZodError))
    return error instanceof Error ? error.message : 'Unable to save workflow.';
  return error.issues
    .map((issue) => {
      if (issue.message !== 'Unreachable node' || issue.path[0] !== 'nodes') return issue.message;
      const node = nodes[Number(issue.path[1])];
      const label = node?.data.label || node?.id || 'A step';
      return (
        `${label} cannot be reached from the workflow entry. ` +
        'Connect it to the entry path or remove it, then save again.'
      );
    })
    .join(' ');
}
