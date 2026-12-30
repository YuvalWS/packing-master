import type { RequestHandler } from './$types.js';
import { ok, parseBody, parseIntId } from '$lib/api/json.js';
import { ApiError, throwSvelteError } from '$lib/api/errors.js';
import * as tripsQ from '$lib/db/queries/trips.js';
import * as itemsQ from '$lib/db/queries/items.js';
import * as todosQ from '$lib/db/queries/todos.js';
import * as tripItemsQ from '$lib/db/queries/trip-items.js';
import * as tripTodosQ from '$lib/db/queries/trip-todos.js';
import * as kitQ from '$lib/db/queries/trip-kit-components.js';
import * as peopleQ from '$lib/db/queries/people.js';
import * as dismissedQ from '$lib/db/queries/trip-dismissed.js';
import * as dismissedTodosQ from '$lib/db/queries/trip-dismissed-todos.js';
import { withDomainErrors } from '$lib/api/domain-errors.js';
import { applyRules } from '$lib/server/trip-rules.js';
import { TripPatchRequest } from '$lib/schemas/api/trip.js';

interface EnrichedItem {
  row_id: number;
  item_id: string | null;
  person_id: string | null;
  person_name: string | null;
  display_name: string;
  category: string | null;
  default_bag: string | null;
  is_kit: boolean;
  is_optional: boolean;
  kit_contents: { id: string; display_name: string; default_count: number }[] | null;
  count: number;
  is_checked: boolean;
  is_manual: boolean;
  bag_distribution: Record<string, unknown> | null;
  notes: string | null;
  count_was_edited: boolean;
}

interface EnrichedTodo {
  row_id: number;
  todo_id: string | null;
  person_id: string | null;
  person_name: string | null;
  display_name: string;
  category: string | null;
  is_optional: boolean;
  is_checked: boolean;
  is_manual: boolean;
  notes: string | null;
  sort_order: number;
}

export const GET: RequestHandler = async ({ locals, params }) => {
  const tripId = parseIntId(params.id);
  const trip = await tripsQ.getById(locals.pool, tripId);
  if (!trip) throwSvelteError(new ApiError(404, 'trip_not_found'));

  const [rows, todoRows, kitComponents, people, dismissedRows, dismissedTodoRows] = await Promise.all([
    tripItemsQ.listByTrip(locals.pool, tripId),
    tripTodosQ.listByTrip(locals.pool, tripId),
    kitQ.listByTrip(locals.pool, tripId),
    peopleQ.listAll(locals.pool, true),
    dismissedQ.listByTrip(locals.pool, tripId),
    dismissedTodosQ.listByTrip(locals.pool, tripId)
  ]);
  const names = new Map(people.map((p) => [p.id, p.display_name]));

  const catalogIds = [
    ...new Set(
      [...rows.map((r) => r.item_id), ...dismissedRows.map((d) => d.item_id)].filter(
        (x): x is string => !!x
      )
    )
  ];
  const todoCatalogIds = [
    ...new Set(
      [...todoRows.map((r) => r.todo_id), ...dismissedTodoRows.map((d) => d.todo_id)].filter(
        (x): x is string => !!x
      )
    )
  ];
  const [catalog, todoCatalog] = await Promise.all([
    Promise.all(catalogIds.map((id) => itemsQ.getById(locals.pool, id))),
    Promise.all(todoCatalogIds.map((id) => todosQ.getById(locals.pool, id)))
  ]);
  const byId = new Map(catalog.filter((c) => c).map((c) => [c!.id, c!]));
  const todoById = new Map(todoCatalog.filter((c) => c).map((c) => [c!.id, c!]));

  const items: EnrichedItem[] = rows.map((r) => {
    const cat = r.item_id ? byId.get(r.item_id) : undefined;
    return {
      row_id: r.id,
      item_id: r.item_id,
      person_id: r.person_id || null,
      person_name: r.person_id ? (names.get(r.person_id) ?? r.person_id) : null,
      display_name: cat?.display_name ?? r.display_name_override ?? '(unnamed)',
      category: cat?.category ?? null,
      default_bag: cat?.default_bag ?? null,
      is_kit: cat?.is_kit ?? false,
      is_optional: cat?.is_optional ?? false,
      kit_contents: cat?.is_kit && cat.kit_contents ? cat.kit_contents : null,
      count: r.count,
      is_checked: r.is_checked,
      is_manual: r.is_manual,
      bag_distribution: r.bag_distribution,
      notes: r.notes,
      count_was_edited: r.count_was_edited
    };
  });

  const todos: EnrichedTodo[] = todoRows.map((r) => {
    const cat = r.todo_id ? todoById.get(r.todo_id) : undefined;
    return {
      row_id: r.id,
      todo_id: r.todo_id,
      person_id: r.person_id || null,
      person_name: r.person_id ? (names.get(r.person_id) ?? r.person_id) : null,
      display_name: cat?.display_name ?? r.display_name_override ?? '(unnamed)',
      category: cat?.category ?? null,
      is_optional: cat?.is_optional ?? false,
      is_checked: r.is_checked,
      is_manual: r.is_manual,
      notes: r.notes,
      sort_order: cat?.sort_order ?? 0
    };
  });

  const dismissed = dismissedRows.map((d) => ({
    item_id: d.item_id,
    person_id: d.person_id || null,
    person_name: d.person_id ? (names.get(d.person_id) ?? d.person_id) : null,
    display_name: byId.get(d.item_id)?.display_name ?? d.item_id
  }));

  const dismissed_todos = dismissedTodoRows.map((d) => ({
    todo_id: d.todo_id,
    person_id: d.person_id || null,
    person_name: d.person_id ? (names.get(d.person_id) ?? d.person_id) : null,
    display_name: todoById.get(d.todo_id)?.display_name ?? d.todo_id
  }));

  return ok({ trip, items, todos, kit_components: kitComponents, dismissed, dismissed_todos });
};

export const PATCH: RequestHandler = async ({ locals, params, request }) => {
  const tripId = parseIntId(params.id);
  const body = await parseBody(request, TripPatchRequest);
  return ok(await withDomainErrors(() => applyRules(locals.pool, tripId, body)));
};

export const DELETE: RequestHandler = async ({ locals, params }) => {
  const tripId = parseIntId(params.id);
  const deleted = await tripsQ.deleteById(locals.pool, tripId);
  if (!deleted) throwSvelteError(new ApiError(404, 'trip_not_found'));
  return ok({ deleted: true });
};
