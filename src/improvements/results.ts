import { createHash } from 'node:crypto';
import type { Workflow } from '../../packages/shared/index';

export type ReplayGrade = {
  state: string;
  steps: number;
  score: number;
  passed: boolean;
  reason: string;
};
export type Comparison = {
  runId: string;
  before: ReplayGrade;
  after: ReplayGrade;
};
export type ImprovementTest = {
  case: Comparison;
  regression: Comparison;
  passed: boolean;
  stamp: string;
};

export function replayStamp(
  candidate: Workflow,
  rubric: string,
  fixture: string,
  promptRevision: number,
) {
  return createHash('sha256')
    .update(JSON.stringify({ candidate, rubric, fixture, promptRevision }))
    .digest('hex');
}
