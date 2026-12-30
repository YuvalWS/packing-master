import type { RequestHandler } from './$types.js';
import { ok, parseBody, parseIntId } from '$lib/api/json.js';
import { ApiError, throwSvelteError } from '$lib/api/errors.js';
import * as tripsQ from '$lib/db/queries/trips.js';
import * as tripTodosQ from '$lib/db/queries/trip-todos.js';
import * as dismissedTodosQ from '$lib/db/queries/trip-dismissed-todos.js';
import { TripTodoPatchRequest } from '$lib/schemas/api/trip-todo.js';
import { withDomainErrors } from '$lib/api/domain-errors.js';

// {key}: a row id, a todo id (when the todo has one row on the trip), or todo_id:person_id.
function resolveKey(raw: string | undefined): tripTodosQ.TripTodoKey {
  if (!raw) throwSvelteError(new ApiError(400, 'invalid_key'));
  if (/^\d+$/.test(raw)) return { rowId: Number(raw) };
  const m = /^([a-z][a-z0-9_]*)(?::([a-z][a-z0-9_]*))?$/.exec(raw);
  if (m) return m[2] ? { todoId: m[1]!, personId: m[2] } : { todoId: m[1]! };
  throwSvelteError(new ApiError(400, 'invalid_key'));
}

async function requireTrip(pool: import('mysql2/promise').Pool, tripId: number) {
  const trip = await tripsQ.getById(pool, tripId);
  if (!trip) throwSvelteError(new ApiError(404, 'trip_not_found'));
}

export const PATCH: RequestHandler = async ({ locals, params, request }) => {
  const tripId = parseIntId(params.id);
  const key = resolveKey(params.key);
  const body = await parseBody(request, TripTodoPatchRequest);
  await requireTrip(locals.pool, tripId);

  const existing = await withDomainErrors(() => tripTodosQ.getByKey(locals.pool, tripId, key));
  if (!existing) throwSvelteError(new ApiError(404, 'trip_todo_not_found'));

  const updated = await tripTodosQ.updateOne(locals.pool, tripId, { rowId: existing.id }, body);
  return ok({ todo: updated });
};

export const DELETE: RequestHandler = async ({ locals, params }) => {
  const tripId = parseIntId(params.id);
  const key = resolveKey(params.key);
  await requireTrip(locals.pool, tripId);

  const row = await withDomainErrors(() => tripTodosQ.getByKey(locals.pool, tripId, key));
  if (!row) throwSvelteError(new ApiError(404, 'trip_todo_not_found'));
  await tripTodosQ.deleteRow(locals.pool, tripId, { rowId: row.id });
  if (row.todo_id) await dismissedTodosQ.add(locals.pool, tripId, row.todo_id, row.person_id);
  return ok({ deleted: true });
};
