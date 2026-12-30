import type { Pool } from 'mysql2/promise';
import { ApiError } from '$lib/api/errors.js';
import * as tripsQ from '$lib/db/queries/trips.js';
import * as itemsQ from '$lib/db/queries/items.js';
import * as todosQ from '$lib/db/queries/todos.js';
import * as parametersQ from '$lib/db/queries/parameters.js';
import * as tripItemsQ from '$lib/db/queries/trip-items.js';
import * as tripTodosQ from '$lib/db/queries/trip-todos.js';
import * as peopleQ from '$lib/db/queries/people.js';
import * as dismissedQ from '$lib/db/queries/trip-dismissed.js';
import * as dismissedTodosQ from '$lib/db/queries/trip-dismissed-todos.js';
import { generate, generateTodos } from '$lib/rules/generate.js';
import { mergeIntoTrip, mergeKey, type TripItemRow } from '$lib/rules/merge.js';
import { mergeTodosIntoTrip, type TripTodoRow } from '$lib/rules/merge-todos.js';
import type { Item } from '$lib/schemas/item.js';
import type { TripPatchRequest } from '$lib/schemas/api/trip.js';
import { conditionItemIds } from '$lib/util/condition-params.js';
import { requireTravelers, resolveTravelers } from './travelers.js';

const normalizeName = (name: string) => name.trim().toLocaleLowerCase();

/**
 * Catalog item ids currently present on a trip: every trip_items row with an item_id,
 * plus any catalog item whose normalized display_name matches a free-text row (DESIGN.md 17.1).
 */
export function resolvePresentItems(
  rows: readonly Pick<tripItemsQ.DbTripItemRow, 'item_id' | 'display_name_override'>[],
  catalogItems: readonly Pick<Item, 'id' | 'display_name'>[]
): Set<string> {
  const present = new Set<string>();
  const byName = new Map<string, string>();
  for (const item of catalogItems) {
    const n = normalizeName(item.display_name);
    if (n && !byName.has(n)) byName.set(n, item.id);
  }
  for (const r of rows) {
    if (r.item_id) {
      present.add(r.item_id);
    } else if (r.display_name_override) {
      const matched = byName.get(normalizeName(r.display_name_override));
      if (matched) present.add(matched);
    }
  }
  return present;
}

/**
 * Applies new trip settings (or none: the trip's own, for a catalog re-apply) and merges
 * the regenerated packing list and to-do list into the trip. Additions and count updates
 * are written; removals are only returned as `to_be_removed` (committed later via POST .../regenerate).
 */
export async function applyRules(pool: Pool, tripId: number, body: TripPatchRequest | null) {
  const existing = await tripsQ.getById(pool, tripId);
  if (!existing) throw new ApiError(404, 'trip_not_found');

  const nextParameters = body?.parameters ?? existing.context.parameters;
  const nextExtras = body?.extras !== undefined ? body.extras : existing.context.extras;
  const nextStart = body?.start_date ?? existing.start_date;
  const nextEnd = body?.end_date ?? existing.end_date;
  const nextTravelerIds = body?.travelers
    ? await requireTravelers(pool, body.travelers)
    : existing.travelers;
  const travelers = await resolveTravelers(pool, nextTravelerIds);

  const [items, todos, parameters, existingItems, existingTodos, dismissed, dismissedTodos] =
    await Promise.all([
      itemsQ.listAll(pool),
      todosQ.listAll(pool),
      parametersQ.listAll(pool),
      tripItemsQ.listByTrip(pool, tripId),
      tripTodosQ.listByTrip(pool, tripId),
      dismissedQ.listByTrip(pool, tripId),
      dismissedTodosQ.listByTrip(pool, tripId)
    ]);

  const dismissedItemKeys = new Set(dismissed.map((d) => mergeKey(d.item_id, d.person_id)));
  const manualPresentItems = resolvePresentItems(
    existingItems.filter((r) => r.is_manual),
    items
  );

  let generated;
  try {
    generated = generate({
      items,
      parameters,
      userParams: nextParameters,
      startISO: nextStart,
      endISO: nextEnd,
      extraContext: nextExtras,
      travelers,
      extraPresentItems: manualPresentItems,
      dismissedKeys: dismissedItemKeys
    });
  } catch (err) {
    throw new ApiError(400, 'generate_failed', err instanceof Error ? err.message : String(err));
  }

  const mergeInput: TripItemRow[] = existingItems
    .filter((r) => r.item_id !== null)
    .map((r) => ({
      itemId: r.item_id as string,
      personId: r.person_id,
      count: r.count,
      isManual: r.is_manual,
      countWasEdited: r.count_was_edited,
      isChecked: r.is_checked,
      ruleSnapshot: r.rule_snapshot ?? undefined
    }));

  const diff = mergeIntoTrip(mergeInput, generated.items, {
    dismissed: dismissedItemKeys,
    freeText: existingItems
      .filter((r) => r.item_id === null && r.display_name_override)
      .map((r) => ({ rowId: r.id, name: r.display_name_override! })),
    catalogNames: new Map(items.map((i) => [i.id, i.display_name]))
  });

  // Effective packing items after this rule run (excluding items marked to_be_removed).
  const effectivePresentItems = new Set<string>(manualPresentItems);
  for (const g of diff.added) effectivePresentItems.add(g.itemId);
  for (const u of diff.updated) effectivePresentItems.add(u.itemId);
  for (const l of diff.linked) effectivePresentItems.add(l.itemId);

  const generatedTodos = generateTodos({
    todos,
    parameters,
    userParams: nextParameters,
    startISO: nextStart,
    endISO: nextEnd,
    extraContext: nextExtras,
    travelers,
    presentItems: effectivePresentItems
  });

  const todoMergeInput: TripTodoRow[] = existingTodos
    .filter((r) => r.todo_id !== null)
    .map((r) => ({
      todoId: r.todo_id as string,
      personId: r.person_id,
      isManual: r.is_manual,
      isChecked: r.is_checked,
      ruleSnapshot: r.rule_snapshot ?? undefined
    }));

  const todosDiff = mergeTodosIntoTrip(todoMergeInput, generatedTodos.todos, {
    dismissed: new Set(dismissedTodos.map((d) => mergeKey(d.todo_id, d.person_id))),
    freeText: existingTodos
      .filter((r) => r.todo_id === null && r.display_name_override)
      .map((r) => ({ rowId: r.id, name: r.display_name_override! })),
    catalogNames: new Map(todos.map((t) => [t.id, t.display_name]))
  });

  if (body) {
    await tripsQ.updateSettings(pool, tripId, {
      name: body.name,
      template_id: body.template_id,
      start_date: nextStart,
      end_date: nextEnd,
      destination: body.destination,
      context: { parameters: nextParameters, extras: nextExtras },
      travelers: nextTravelerIds
    });
  }

  await tripItemsQ.applyDiff(pool, tripId, diff);
  await tripTodosQ.applyDiff(pool, tripId, todosDiff);

  const trip = await tripsQ.getById(pool, tripId);
  // Archived items/todos can still sit on the trip, so names come from the whole catalog.
  const [catalogItems, catalogTodos, allPeople] = await Promise.all([
    itemsQ.listCatalog(pool, true),
    todosQ.listCatalog(pool, true),
    peopleQ.listAll(pool, true)
  ]);
  const catalogById = new Map(catalogItems.map((i) => [i.id, i]));
  const todoCatalogById = new Map(catalogTodos.map((t) => [t.id, t]));
  const rowKey = (id: string, personId: string) => `${id}|${personId}`;
  const existingByKey = new Map(
    existingItems.filter((r) => r.item_id).map((r) => [rowKey(r.item_id!, r.person_id), r])
  );
  const existingTodoByKey = new Map(
    existingTodos.filter((r) => r.todo_id).map((r) => [rowKey(r.todo_id!, r.person_id), r])
  );
  const names = new Map(allPeople.map((p) => [p.id, p.display_name]));
  const who = (personId: string) =>
    personId
      ? { person_id: personId, person_name: names.get(personId) ?? personId }
      : { person_id: null, person_name: null };

  return {
    trip,
    diff: {
      added: diff.added.map((g) => ({
        item_id: g.itemId,
        ...who(g.personId),
        display_name: catalogById.get(g.itemId)?.display_name ?? g.itemId,
        count: g.count
      })),
      updated: diff.updated.map((u) => ({
        item_id: u.itemId,
        ...who(u.personId),
        display_name: catalogById.get(u.itemId)?.display_name ?? u.itemId,
        previous_count: u.previousCount,
        new_count: u.newCount,
        count_preserved: u.countPreserved,
        unchecked: u.unchecked
      })),
      linked: diff.linked.map((l) => ({
        row_id: l.rowId,
        item_id: l.itemId,
        display_name: catalogById.get(l.itemId)?.display_name ?? l.itemId
      })),
      to_be_removed: diff.toBeRemoved.map((r) => {
        const row = existingByKey.get(rowKey(r.itemId, r.personId));
        return {
          row_id: row?.id ?? null,
          item_id: r.itemId,
          ...who(r.personId),
          display_name: catalogById.get(r.itemId)?.display_name ?? r.itemId,
          count: r.count,
          is_checked: row?.is_checked ?? false
        };
      })
    },
    todos_diff: {
      added: todosDiff.added.map((g) => ({
        todo_id: g.todoId,
        ...who(g.personId),
        display_name: todoCatalogById.get(g.todoId)?.display_name ?? g.todoId
      })),
      linked: todosDiff.linked.map((l) => ({
        row_id: l.rowId,
        todo_id: l.todoId,
        display_name: todoCatalogById.get(l.todoId)?.display_name ?? l.todoId
      })),
      to_be_removed: todosDiff.toBeRemoved.map((r) => {
        const row = existingTodoByKey.get(rowKey(r.todoId, r.personId));
        return {
          row_id: row?.id ?? null,
          todo_id: r.todoId,
          ...who(r.personId),
          display_name: todoCatalogById.get(r.todoId)?.display_name ?? r.todoId,
          is_checked: row?.is_checked ?? false
        };
      })
    }
  };
}

export interface SyncedTodoRef {
  todo_id: string;
  person_id: string | null;
  person_name: string | null;
  display_name: string;
}

/**
 * Re-evaluates only item-conditioned to-dos after a packing item is added or deleted on a live trip
 * (DESIGN.md 17.3): adds newly matching to-dos (skipping dismissed/manual) and removes unchecked
 * rule-generated to-dos whose condition no longer holds (never touches checked or manual rows).
 */
export async function syncItemConditionedTodos(
  pool: Pool,
  tripId: number
): Promise<{ added_todos: SyncedTodoRef[]; removed_todos: SyncedTodoRef[] }> {
  const trip = await tripsQ.getById(pool, tripId);
  if (!trip) return { added_todos: [], removed_todos: [] };

  const [todos, items, parameters, existingItems, existingTodos, dismissedTodos] = await Promise.all([
    todosQ.listAll(pool),
    itemsQ.listAll(pool),
    parametersQ.listAll(pool),
    tripItemsQ.listByTrip(pool, tripId),
    tripTodosQ.listByTrip(pool, tripId),
    dismissedTodosQ.listByTrip(pool, tripId)
  ]);

  const condTodos = todos.filter((t) => conditionItemIds(t.include_when).length > 0);
  if (condTodos.length === 0) return { added_todos: [], removed_todos: [] };

  const condTodoIds = new Set(condTodos.map((t) => t.id));
  const travelers = await resolveTravelers(pool, trip.travelers);
  const presentItems = resolvePresentItems(existingItems, items);

  let generatedTodos;
  try {
    generatedTodos = generateTodos({
      todos: condTodos,
      parameters,
      userParams: trip.context.parameters,
      startISO: trip.start_date,
      endISO: trip.end_date,
      extraContext: trip.context.extras,
      travelers,
      presentItems
    });
  } catch {
    return { added_todos: [], removed_todos: [] };
  }

  const relevantExisting: TripTodoRow[] = existingTodos
    .filter((r) => r.todo_id !== null && condTodoIds.has(r.todo_id))
    .map((r) => ({
      todoId: r.todo_id as string,
      personId: r.person_id,
      isManual: r.is_manual,
      isChecked: r.is_checked,
      ruleSnapshot: r.rule_snapshot ?? undefined
    }));

  const diff = mergeTodosIntoTrip(relevantExisting, generatedTodos.todos, {
    dismissed: new Set(dismissedTodos.map((d) => mergeKey(d.todo_id, d.person_id))),
    freeText: existingTodos
      .filter((r) => r.todo_id === null && r.display_name_override)
      .map((r) => ({ rowId: r.id, name: r.display_name_override! })),
    catalogNames: new Map(condTodos.map((t) => [t.id, t.display_name]))
  });

  await tripTodosQ.applyDiff(pool, tripId, diff);

  const removable = diff.toBeRemoved.filter((r) => !r.isChecked);
  if (removable.length > 0) {
    await tripTodosQ.removeAutoTodos(
      pool,
      tripId,
      removable.map((r) => ({ todoId: r.todoId, personId: r.personId }))
    );
  }

  const [allPeople] = await Promise.all([peopleQ.listAll(pool, true)]);
  const names = new Map(allPeople.map((p) => [p.id, p.display_name]));
  const todoName = new Map(condTodos.map((t) => [t.id, t.display_name]));
  const fmt = (todoId: string, personId: string): SyncedTodoRef => ({
    todo_id: todoId,
    person_id: personId || null,
    person_name: personId ? (names.get(personId) ?? personId) : null,
    display_name: todoName.get(todoId) ?? todoId
  });

  return {
    added_todos: diff.added.map((g) => fmt(g.todoId, g.personId)),
    removed_todos: removable.map((r) => fmt(r.todoId, r.personId))
  };
}
