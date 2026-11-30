import { z } from 'zod';
import { id } from './primitives';
import { dataFreshness, businessOutcome } from './observations';
export const artifact = z.object({ id, path: z.string().min(1).max(1024), mediaType: id });
export const handoff = z.object({
  summary: z.string().max(4000),
  artifactIds: z.array(id).max(20),
});
export const jobResult = z.object({
  status: z.enum(['success', 'failed', 'waiting']),
  freshness: dataFreshness,
  outcome: businessOutcome,
  handoff: handoff.optional(),
  artifacts: z.array(artifact).max(20),
  score: z.number().finite().optional(),
});
