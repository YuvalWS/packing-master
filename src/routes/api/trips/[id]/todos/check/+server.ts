import type { RequestHandler } from './$types.js';
import { ok, parseBody, parseIntId } from '$lib/api/json.js';
import { ApiError, throwSvelteError } from '$lib/api/errors.js';
import * as tripsQ from '$lib/db/queries/trips.js';
import * as tripTodosQ from '$lib/db/queries/trip-todos.js';
import { TripTodoCheckRequest } from '$lib/schemas/api/trip-todo.js';

export const POST: RequestHandler = async ({ locals, params, request }) => {
  const tripId = parseIntId(params.id);
  const body = await parseBody(request, TripTodoCheckRequest);
  const trip = await tripsQ.getById(locals.pool, tripId);
  if (!trip) throwSvelteError(new ApiError(404, 'trip_not_found'));
  const updated = await tripTodosQ.setChecked(locals.pool, tripId, body.row_ids, body.is_checked);
  return ok({ updated });
};
