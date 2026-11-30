import { z } from 'zod';

const label = z.string().min(1).max(100).optional();
export const actionInputs = {
  google_report: z.object({
    label,
    domain: z
      .string()
      .regex(/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/),
    lagDays: z.number().int().min(1).max(14).default(3),
    requireFresh: z.boolean().default(true),
  }),
  search_opportunity: z.object({
    label,
    source: z.string().min(1).max(128),
    minImpressions: z.number().int().positive().default(100),
    maxCtr: z.number().min(0).max(1).default(0.02),
    maxPosition: z.number().min(1).max(100).default(15),
  }),
  newsroom_run: z.object({ label, mode: z.enum(['draft', 'publish']).default('draft') }),
  record_note: z.object({ label, text: z.string().min(1).max(4000) }),
  write_artifact: z.object({ label, name: z.string().min(1).max(100), value: z.unknown() }),
};
