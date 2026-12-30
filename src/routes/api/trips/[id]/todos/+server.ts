import type { RequestHandler } from './$types.js';
import { ok, parseBody, parseIntId } from '$lib/api/json.js';
import { ApiError, throwSvelteError } from '$lib/api/errors.js';
import * as tripsQ from '$lib/db/queries/trips.js';
import * as todosQ from '$lib/db/queries/todos.js';
import * as tripTodosQ from '$lib/db/queries/trip-todos.js';
import * as dismissedTodosQ from '$lib/db/queries/trip-dismissed-todos.js';
import { TripTodoAddRequest } from '$lib/schemas/api/trip-todo.js';

export const POST: RequestHandler = async ({ locals, params, request }) => {
  const tripId = parseIntId(params.id);
  const body = await parseBody(request, TripTodoAddRequest);

  const trip = await tripsQ.getById(locals.pool, tripId);
  if (!trip) throwSvelteError(new ApiError(404, 'trip_not_found'));

  let row;
  if ('todo_id' in body) {
    if (!(await todosQ.existsById(locals.pool, body.todo_id))) {
      throwSvelteError(new ApiError(404, 'todo_not_found'));
    }
    if (body.person_id && !(trip.travelers ?? []).includes(body.person_id)) {
      throwSvelteError(new ApiError(400, 'person_not_on_trip'));
    }
    const existing = await tripTodosQ.getByKey(locals.pool, tripId, {
      todoId: body.todo_id,
      personId: body.person_id ?? ''
    });
    if (existing) {
      throwSvelteError(new ApiError(409, 'todo_already_in_trip'));
    }
    row = await tripTodosQ.insertManualCatalog(locals.pool, tripId, body);
    await dismissedTodosQ.clear(locals.pool, tripId, body.todo_id, body.person_id ?? '');
  } else {
    row = await tripTodosQ.insertManualFreeText(locals.pool, tripId, body);
  }
  return ok({ todo: row }, { status: 201 });
};
