import { z } from 'zod';

const isoTime = z.string().datetime({ offset: true });
export const dataFreshness = z
  .object({
    status: z.enum(['fresh', 'stale', 'unknown', 'not_applicable']),
    observedFrom: isoTime.optional(),
    observedUntil: isoTime.optional(),
    collectedAt: isoTime.optional(),
    source: z.string().min(1).max(200).optional(),
  })
  .superRefine((value, context) => {
    if (
      value.observedFrom &&
      value.observedUntil &&
      Date.parse(value.observedFrom) > Date.parse(value.observedUntil)
    ) {
      context.addIssue({ code: 'custom', message: 'Data window is inverted' });
    }
  });
export const businessOutcome = z
  .object({
    status: z.enum(['none', 'brief_created', 'draft_created', 'published', 'skipped', 'held']),
    reason: z.string().min(1).max(1000).optional(),
    draftId: z.string().min(1).max(256).optional(),
    publishedUrl: z
      .string()
      .url()
      .max(2048)
      .refine((value) => value.startsWith('https://'), 'Published URL must use HTTPS')
      .optional(),
  })
  .superRefine((value, context) => {
    if ((value.status === 'skipped' || value.status === 'held') && !value.reason) {
      context.addIssue({ code: 'custom', message: 'Skipped or held outcome needs a reason' });
    }
    if (value.status === 'published' && !value.publishedUrl) {
      context.addIssue({ code: 'custom', message: 'Published outcome needs a URL' });
    }
    if (value.status === 'draft_created' && !value.draftId) {
      context.addIssue({ code: 'custom', message: 'Draft outcome needs an ID' });
    }
  });
