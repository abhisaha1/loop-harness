export type WorkflowId = string;
export type Health = { status: 'ok' };

export { schedule } from './schedule';
export { node, edge } from './nodes';
export { workflow, type Workflow } from './workflow';
export { artifact, handoff, jobResult } from './results';
export { dataFreshness, businessOutcome } from './observations';
export { mutationProposal, applyProposal } from './mutations';
export { handoff as handoffMapping, type Handoff } from './handoff';
