import type { RequestHandler } from './$types.js';
import { ok, parseBody, parseIntId } from '$lib/api/json.js';
import { ApiError, throwSvelteError } from '$lib/api/errors.js';
import * as tripsQ from '$lib/db/queries/trips.js';
import * as tripItemsQ from '$lib/db/queries/trip-items.js';
import * as tripTodosQ from '$lib/db/queries/trip-todos.js';
import { RegenerateRequest, type RemoveItemKey, type RemoveTodoKey } from '$lib/schemas/api/regenerate.js';

const toKey = (k: RemoveItemKey): tripItemsQ.RemoveItem =>
  'item_id' in k ? { itemId: k.item_id, personId: k.person_id } : { rowId: k.row_id };

const toTodoKey = (k: RemoveTodoKey): tripTodosQ.RemoveTodo =>
  'todo_id' in k ? { todoId: k.todo_id, personId: k.person_id } : { rowId: k.row_id };

export const POST: RequestHandler = async ({ locals, params, request }) => {
  const tripId = parseIntId(params.id);
  const body = await parseBody(request, RegenerateRequest);

  const trip = await tripsQ.getById(locals.pool, tripId);
  if (!trip) throwSvelteError(new ApiError(404, 'trip_not_found'));

  const result = await tripItemsQ.removeAutoItems(locals.pool, tripId, body.remove_item_keys.map(toKey));
  if (result.blockedManual > 0) {
    throwSvelteError(
      new ApiError(400, 'cannot_remove_manual_item', { blocked: result.blockedManual })
    );
  }
  const kept = await tripItemsQ.adoptAutoItems(locals.pool, tripId, (body.keep_item_keys ?? []).map(toKey), false);
  const packed = await tripItemsQ.adoptAutoItems(locals.pool, tripId, (body.pack_item_keys ?? []).map(toKey), true);

  const todoResult = await tripTodosQ.removeAutoTodos(
    locals.pool,
    tripId,
    (body.remove_todo_keys ?? []).map(toTodoKey)
  );
  if (todoResult.blockedManual > 0) {
    throwSvelteError(
      new ApiError(400, 'cannot_remove_manual_todo', { blocked: todoResult.blockedManual })
    );
  }
  const todos_kept = await tripTodosQ.adoptAutoTodos(
    locals.pool,
    tripId,
    (body.keep_todo_keys ?? []).map(toTodoKey),
    false
  );
  const todos_done = await tripTodosQ.adoptAutoTodos(
    locals.pool,
    tripId,
    (body.done_todo_keys ?? []).map(toTodoKey),
    true
  );

  return ok({
    deleted: result.deleted,
    kept,
    packed,
    todos_deleted: todoResult.deleted,
    todos_kept,
    todos_done
  });
};
