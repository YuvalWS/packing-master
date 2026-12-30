import { z } from 'zod';

const ItemId = z.string().regex(/^[a-z][a-z0-9_]*$/);

export const RemoveItemKey = z.union([
  // Without person_id: every rule-generated row of the item.
  z.object({ item_id: ItemId, person_id: z.string().optional() }).strict(),
  z.object({ row_id: z.number().int().positive() }).strict()
]);
export type RemoveItemKey = z.infer<typeof RemoveItemKey>;

export const RemoveTodoKey = z.union([
  z.object({ todo_id: ItemId, person_id: z.string().optional() }).strict(),
  z.object({ row_id: z.number().int().positive() }).strict()
]);
export type RemoveTodoKey = z.infer<typeof RemoveTodoKey>;

// For the items/todos a settings change left behind (DESIGN.md 14.3, 17.3): remove them,
// keep them as manual rows, or keep them as manual and checked ("mark packed/done").
export const RegenerateRequest = z
  .object({
    remove_item_keys: z.array(RemoveItemKey).default([]),
    keep_item_keys: z.array(RemoveItemKey).optional(),
    pack_item_keys: z.array(RemoveItemKey).optional(),
    remove_todo_keys: z.array(RemoveTodoKey).optional(),
    keep_todo_keys: z.array(RemoveTodoKey).optional(),
    done_todo_keys: z.array(RemoveTodoKey).optional()
  })
  .strict();
export type RegenerateRequest = z.infer<typeof RegenerateRequest>;
