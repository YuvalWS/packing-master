import { z } from 'zod';

const Id = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9_]*$/, 'id must be snake_case ascii');

export const TripTodoPatchRequest = z
  .object({
    is_checked: z.boolean().optional(),
    notes: z.string().nullable().optional()
  })
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one field required' });
export type TripTodoPatchRequest = z.infer<typeof TripTodoPatchRequest>;

export const TripTodoAddCatalogRequest = z
  .object({
    todo_id: Id,
    person_id: Id.optional(),
    notes: z.string().nullable().optional()
  })
  .strict();

export const TripTodoAddFreeTextRequest = z
  .object({
    display_name: z.string().min(1).max(255),
    notes: z.string().nullable().optional()
  })
  .strict();

export const TripTodoAddRequest = z.union([TripTodoAddCatalogRequest, TripTodoAddFreeTextRequest]);
export type TripTodoAddRequest = z.infer<typeof TripTodoAddRequest>;

export const TripTodoCheckRequest = z
  .object({
    row_ids: z.array(z.number().int().positive()).min(1).max(500),
    is_checked: z.boolean()
  })
  .strict();
export type TripTodoCheckRequest = z.infer<typeof TripTodoCheckRequest>;
