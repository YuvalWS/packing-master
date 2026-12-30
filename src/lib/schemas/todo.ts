import { z } from 'zod';
import { ConditionSchema } from './condition.js';
import { ItemScope } from './item.js';

const IdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9_]*$/, 'id must be snake_case ascii');

export const TodoObject = z
  .object({
    id: IdSchema,
    display_name: z.string().min(1).max(255),
    category: z.string().min(1).max(64).optional(),
    per: ItemScope.default('family'),
    split: z.boolean().default(true),
    person_id: IdSchema.optional(),
    is_optional: z.boolean().default(false),
    include_when: ConditionSchema,
    notes: z.string().optional(),
    sort_order: z.number().int().default(0)
  })
  .strict();

export const TodoSchema = TodoObject;
export type Todo = z.infer<typeof TodoSchema>;

export const TodosFileSchema = z.object({
  todos: z.array(TodoSchema)
});
export type TodosFile = z.infer<typeof TodosFileSchema>;
