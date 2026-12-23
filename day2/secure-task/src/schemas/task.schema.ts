import { z } from 'zod';

const SAFE_TEXT = /^[\p{L}\p{N} .,!?'()_:-]*$/u;

export const CreateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(100).regex(SAFE_TEXT, 'title contains disallowed characters'),
    description: z.string().trim().max(500).regex(SAFE_TEXT, 'description contains disallowed characters').optional(),
    priority: z.enum(['low', 'medium', 'high']).default('medium'),
  })
  .strict();

export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;

export const TaskIdParamsSchema = z
  .object({
    id: z.coerce.number().int().positive(),
  })
  .strict();

export const DemoToggleSchema = z
  .object({
    enabled: z.boolean(),
  })
  .strict();
