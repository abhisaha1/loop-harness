import { z } from 'zod';
import { id, text } from './primitives';
import { handoff } from './handoff';
export const node = z.discriminatedUnion('type', [
  z.object({
    id,
    type: z.literal('agent'),
    instructions: text,
    provider: z.enum(['mock', 'codex', 'opencode']),
    skill: id.optional(),
    skillRevision: z
      .object({
        source: id,
        mode: z.enum(['append', 'replace']),
        instructions: z.string().trim().min(1).max(4500),
      })
      .strict()
      .optional(),
    handoffFrom: id.optional(),
    maxToolCalls: z.number().int().min(1).max(128).optional(),
    maxToolOutputChars: z.number().int().min(4000).max(128000).optional(),
    maxOutputChars: z.number().int().min(4000).max(128000).optional(),
    artifactName: z.string().min(1).max(255).optional(),
    capabilities: z
      .array(z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/))
      .max(16)
      .optional(),
    secrets: z
      .array(z.string().regex(/^[A-Z][A-Z0-9_]{0,63}$/))
      .max(16)
      .optional(),
  }),
  z.object({ id, type: z.literal('timer'), seconds: z.number().int().positive() }),
  z.object({
    id,
    type: z.literal('condition'),
    predicate: z.object({
      field: z.enum(['success', 'score']),
      operator: z.enum(['eq', 'gte', 'lte']),
      value: z.union([z.boolean(), z.number()]),
    }),
  }),
  z.object({
    id,
    type: z.literal('action'),
    action: z.enum([
      'write_artifact',
      'record_note',
      'google_report',
      'search_opportunity',
      'newsroom_run',
    ]),
    input: z.record(z.unknown()),
  }),
]);
export const edge = z.object({
  from: id,
  to: id,
  when: z.enum(['always', 'true', 'false']).default('always'),
  handoff: handoff.optional(),
});
