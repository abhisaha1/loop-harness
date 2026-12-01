import { z } from 'zod';

const reserved = new Set(['__proto__', 'prototype', 'constructor']);
const name = z
  .string()
  .regex(/^[A-Za-z][A-Za-z0-9_]{0,47}$/)
  .refine((value) => !reserved.has(value));
const pointer = z
  .string()
  .max(200)
  .refine((value) => {
    if (!value) return true;
    return (
      value.startsWith('/') &&
      value.split('/').slice(1).length <= 12 &&
      !/~(?![01])/.test(value) &&
      value
        .split('/')
        .slice(1)
        .every((part) => !reserved.has(part.replace(/~1/g, '/').replace(/~0/g, '~')))
    );
  }, 'Enter a JSON pointer such as /analytics/page_views. Leave it empty to copy the whole input.');

const source = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('summary') }).strict(),
  z
    .object({
      kind: z.literal('artifact'),
      name: z
        .string()
        .min(1)
        .max(255)
        .regex(/^[^/\\]+$/),
    })
    .strict(),
]);
const scalar = z.enum(['string', 'number', 'boolean']);
const field = { name, required: z.boolean().default(true) };

export const handoff = z
  .discriminatedUnion('mode', [
    z
      .object({
        mode: z.literal('fields'),
        source,
        fields: z
          .array(
            z
              .object({
                ...field,
                type: z.enum(['string', 'number', 'boolean', 'object', 'array']),
                path: pointer,
              })
              .strict(),
          )
          .min(1)
          .max(8),
      })
      .strict(),
    z
      .object({
        mode: z.literal('extract'),
        source,
        fields: z
          .array(
            z
              .object({
                ...field,
                type: scalar,
                description: z.string().trim().min(1).max(200),
              })
              .strict(),
          )
          .min(1)
          .max(8),
      })
      .strict(),
  ])
  .superRefine((config, ctx) => {
    const unique = new Set(config.fields.map((item) => item.name));
    if (unique.size !== config.fields.length)
      ctx.addIssue({
        code: 'custom',
        message: 'Handoff field names must be unique.',
        path: ['fields'],
      });
  });

export type Handoff = z.infer<typeof handoff>;
