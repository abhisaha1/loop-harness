import { z } from 'zod';
import { timezone } from './primitives';
export const schedule = z.discriminatedUnion('type', [
  z.object({ type: z.literal('manual') }),
  z.object({ type: z.literal('continuous') }),
  z.object({ type: z.literal('interval'), seconds: z.number().int().positive() }),
  z.object({
    type: z.literal('daily'),
    time: z.string().regex(/^(?:[01]\\d|2[0-3]):[0-5]\\d$/),
    timezone,
  }),
  z.object({
    type: z.literal('cron'),
    expression: z.string().regex(/^(?:[0-9*,/-]+\\s+){4}[0-9*,/-]+$/),
    timezone,
  }),
]);
