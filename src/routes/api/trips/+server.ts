import type { RequestHandler } from './$types.js';
import { ok, parseBody } from '$lib/api/json.js';
import { withDomainErrors } from '$lib/api/domain-errors.js';
import { defaultTravelers, requireTravelers, resolveTravelers } from '$lib/server/travelers.js';
import { ApiError, throwSvelteError } from '$lib/api/errors.js';
import * as tripsQ from '$lib/db/queries/trips.js';
import * as itemsQ from '$lib/db/queries/items.js';
import * as todosQ from '$lib/db/queries/todos.js';
import * as parametersQ from '$lib/db/queries/parameters.js';
import * as tripItemsQ from '$lib/db/queries/trip-items.js';
import * as tripTodosQ from '$lib/db/queries/trip-todos.js';
import { generate, generateTodos } from '$lib/rules/generate.js';
import { TripCreateRequest } from '$lib/schemas/api/trip.js';

export const GET: RequestHandler = async ({ locals }) => {
  const trips = await tripsQ.listAll(locals.pool);
  return ok({ trips });
};

export const POST: RequestHandler = async ({ locals, request }) => {
  const body = await parseBody(request, TripCreateRequest);
  const travelerIds = await withDomainErrors(async () =>
    body.travelers ? requireTravelers(locals.pool, body.travelers) : defaultTravelers(locals.pool)
  );
  const travelers = await resolveTravelers(locals.pool, travelerIds);

  const [items, todos, parameters] = await Promise.all([
    itemsQ.listAll(locals.pool),
    todosQ.listAll(locals.pool),
    parametersQ.listAll(locals.pool)
  ]);

  let generated;
  try {
    generated = generate({
      items,
      parameters,
      userParams: body.parameters,
      startISO: body.start_date,
      endISO: body.end_date,
      extraContext: body.extras,
      travelers
    });
  } catch (err) {
    throwSvelteError(
      new ApiError(400, 'generate_failed', err instanceof Error ? err.message : String(err))
    );
  }

  const generatedTodos = generateTodos({
    todos,
    parameters,
    userParams: body.parameters,
    startISO: body.start_date,
    endISO: body.end_date,
    extraContext: body.extras,
    travelers,
    presentItems: generated.presentItems
  });

  const tripId = await tripsQ.create(locals.pool, {
    name: body.name ?? null,
    template_id: body.template_id ?? null,
    start_date: body.start_date,
    end_date: body.end_date,
    destination: body.destination ?? null,
    context: { parameters: body.parameters, extras: body.extras },
    travelers: travelerIds
  });

  await tripItemsQ.insertGeneratedAll(locals.pool, tripId, generated.items);
  await tripTodosQ.insertGeneratedAll(locals.pool, tripId, generatedTodos.todos);

  const trip = await tripsQ.getById(locals.pool, tripId);
  const [tripItems, tripTodos] = await Promise.all([
    tripItemsQ.listByTrip(locals.pool, tripId),
    tripTodosQ.listByTrip(locals.pool, tripId)
  ]);
  return ok({ trip, items: tripItems, todos: tripTodos, derived: generated.derived }, { status: 201 });
};
