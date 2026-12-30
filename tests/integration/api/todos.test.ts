import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  setupSeededPool,
  teardownSeededPool,
  resetTripData,
  type SeededPool
} from '../../helpers/seeded-pool.js';
import { buildEvent, expectJson } from '../../helpers/request-event.js';
import { GET as todosList, POST as todosCreate } from '../../../src/routes/api/todos/+server.js';
import {
  GET as todoGet,
  PATCH as todoPatch,
  DELETE as todoDelete
} from '../../../src/routes/api/todos/[id]/+server.js';
import { POST as itemsCreate } from '../../../src/routes/api/items/+server.js';
import { GET as catalogGet } from '../../../src/routes/api/catalog/+server.js';
import { POST as previewPost } from '../../../src/routes/api/catalog/preview/+server.js';
import { GET as tripsList, POST as tripsCreate } from '../../../src/routes/api/trips/+server.js';
import { GET as tripGet, PATCH as tripPatch } from '../../../src/routes/api/trips/[id]/+server.js';
import { POST as tripReapply } from '../../../src/routes/api/trips/[id]/reapply/+server.js';
import { POST as tripRegenerate } from '../../../src/routes/api/trips/[id]/regenerate/+server.js';
import { POST as tripItemAdd } from '../../../src/routes/api/trips/[id]/items/+server.js';
import { DELETE as tripItemDelete } from '../../../src/routes/api/trips/[id]/items/[key]/+server.js';
import { POST as tripTodoAdd } from '../../../src/routes/api/trips/[id]/todos/+server.js';
import {
  PATCH as tripTodoPatch,
  DELETE as tripTodoDelete
} from '../../../src/routes/api/trips/[id]/todos/[key]/+server.js';
import { POST as tripTodosCheck } from '../../../src/routes/api/trips/[id]/todos/check/+server.js';
import { seedCatalog } from '../../../src/lib/seed/seed.js';
import { exportSnapshot, restoreSnapshot, Snapshot } from '../../../src/lib/server/backup.js';

let s: SeededPool;

beforeAll(async () => {
  s = await setupSeededPool();
});
afterAll(async () => {
  await teardownSeededPool(s);
});
beforeEach(async () => {
  await resetTripData(s.pool);
  await seedCatalog(s.pool, s.catalog);
});

async function expectHttpError(promise: unknown, status: number, code?: string) {
  try {
    await promise;
    expect.unreachable(`expected HTTP ${status}`);
  } catch (err) {
    const e = err as { status?: number; body?: { error?: string } };
    expect(e.status).toBe(status);
    if (code) expect(e.body?.error).toBe(code);
  }
}

async function createTodo(body: Record<string, unknown>) {
  const res = await todosCreate(buildEvent(s.pool, { method: 'POST', body }));
  expect(res.status).toBe(201);
  return (await expectJson(res)) as { todo: { id: string; display_name: string } };
}

async function createTrip(parameters: string[]) {
  const res = await tripsCreate(
    buildEvent(s.pool, {
      method: 'POST',
      body: { start_date: '2026-06-01', end_date: '2026-06-03', parameters }
    })
  );
  expect(res.status).toBe(201);
  return (await expectJson(res)) as {
    trip: { id: number };
    items: { item_id: string | null }[];
    todos: { id: number; todo_id: string | null }[];
  };
}

describe('todos catalog API & item-condition validation (DESIGN.md 17)', () => {
  it('supports full CRUD, archive-on-use, and export in /api/catalog', async () => {
    await createTodo({
      id: 'todo_take_milk',
      display_name: 'Take milk from fridge',
      category: 'last_minute',
      include_when: { item: 'item_when_env_a' },
      sort_order: 10
    });

    const list = (await expectJson(await todosList(buildEvent(s.pool, { method: 'GET' })))) as {
      todos: { id: string }[];
    };
    expect(list.todos.map((t) => t.id)).toEqual(['todo_take_milk']);

    const one = (await expectJson(
      await todoGet(buildEvent(s.pool, { method: 'GET', params: { id: 'todo_take_milk' } }))
    )) as { todo: { display_name: string } };
    expect(one.todo.display_name).toBe('Take milk from fridge');

    const patched = (await expectJson(
      await todoPatch(
        buildEvent(s.pool, {
          method: 'PATCH',
          params: { id: 'todo_take_milk' },
          body: { notes: 'bottom shelf', sort_order: 5 }
        })
      )
    )) as { todo: { notes: string; sort_order: number } };
    expect(patched.todo.notes).toBe('bottom shelf');
    expect(patched.todo.sort_order).toBe(5);

    const cat = (await expectJson(await catalogGet(buildEvent(s.pool, { method: 'GET' })))) as {
      todos: { id: string }[];
    };
    expect(cat.todos.map((t) => t.id)).toEqual(['todo_take_milk']);

    // Unused todo is hard-deleted.
    const delUnused = (await expectJson(
      await todoDelete(buildEvent(s.pool, { method: 'DELETE', params: { id: 'todo_take_milk' } }))
    )) as { deleted: boolean };
    expect(delUnused.deleted).toBe(true);

    // Re-create and use in a trip -> DELETE archives it.
    await createTodo({
      id: 'todo_lock',
      display_name: 'Lock doors',
      include_when: true
    });
    const trip = await createTrip(['accom_a']);
    const archived = (await expectJson(
      await todoDelete(buildEvent(s.pool, { method: 'DELETE', params: { id: 'todo_lock' } }))
    )) as { archived: boolean; used_by_trips: number[] };
    expect(archived.archived).toBe(true);
    expect(archived.used_by_trips).toEqual([trip.trip.id]);
  });

  it('rejects unknown item ids and circular item-to-item conditions', async () => {
    await expectHttpError(
      todosCreate(
        buildEvent(s.pool, {
          method: 'POST',
          body: { id: 'bad_todo', display_name: 'Bad', include_when: { item: 'does_not_exist' } }
        })
      ),
      400,
      'unknown_item'
    );

    await itemsCreate(
      buildEvent(s.pool, {
        method: 'POST',
        body: {
          id: 'item_dep_a',
          display_name: 'Dep A',
          include_when: { item: 'item_always' },
          quantity: { fixed: 1 }
        }
      })
    );

    await expectHttpError(
      itemsCreate(
        buildEvent(s.pool, {
          method: 'POST',
          body: {
            id: 'item_self',
            display_name: 'Self',
            include_when: { item: 'item_self' },
            quantity: { fixed: 1 }
          }
        })
      ),
      400,
      'unknown_item'
    );

    await itemsCreate(
      buildEvent(s.pool, {
        method: 'POST',
        body: {
          id: 'item_cycle_1',
          display_name: 'Cycle 1',
          include_when: true,
          quantity: { fixed: 1 }
        }
      })
    );
    await itemsCreate(
      buildEvent(s.pool, {
        method: 'POST',
        body: {
          id: 'item_cycle_2',
          display_name: 'Cycle 2',
          include_when: { item: 'item_cycle_1' },
          quantity: { fixed: 1 }
        }
      })
    );

    const { PATCH: itemPatch } = await import('../../../src/routes/api/items/[id]/+server.js');
    await expectHttpError(
      itemPatch(
        buildEvent(s.pool, {
          method: 'PATCH',
          params: { id: 'item_cycle_1' },
          body: { include_when: { item: 'item_cycle_2' } }
        })
      ),
      400,
      'circular_item_condition'
    );
  });

  it('previews item-conditioned todos with parameters or explicit present_items', async () => {
    await createTodo({
      id: 'todo_milk',
      display_name: 'Take milk',
      include_when: { item: 'item_when_env_a' }
    });

    const withEnv = (await expectJson(
      await previewPost(
        buildEvent(s.pool, {
          method: 'POST',
          body: {
            todo_id: 'todo_milk',
            start_date: '2026-06-01',
            end_date: '2026-06-03',
            parameters: ['accom_a', 'env_a']
          }
        })
      )
    )) as { included: boolean; count: number };
    expect(withEnv.included).toBe(true);
    expect(withEnv.count).toBe(1);

    const withoutEnv = (await expectJson(
      await previewPost(
        buildEvent(s.pool, {
          method: 'POST',
          body: {
            todo_id: 'todo_milk',
            start_date: '2026-06-01',
            end_date: '2026-06-03',
            parameters: ['accom_a']
          }
        })
      )
    )) as { included: boolean };
    expect(withoutEnv.included).toBe(false);

    const withOverride = (await expectJson(
      await previewPost(
        buildEvent(s.pool, {
          method: 'POST',
          body: {
            todo_id: 'todo_milk',
            start_date: '2026-06-01',
            end_date: '2026-06-03',
            parameters: ['accom_a'],
            present_items: ['item_when_env_a']
          }
        })
      )
    )) as { included: boolean };
    expect(withOverride.included).toBe(true);
  });
});

describe('trip todos lifecycle & live sync on item add/delete', () => {
  it('generates item-conditioned todos on trip creation and reports counts in GET /api/trips', async () => {
    await createTodo({
      id: 'todo_always',
      display_name: 'Lock windows',
      include_when: true
    });
    await createTodo({
      id: 'todo_for_env_item',
      display_name: 'Grab env_a item from fridge',
      include_when: { item: 'item_when_env_a' }
    });

    const t1 = await createTrip(['accom_a']);
    expect(t1.todos.map((t) => t.todo_id)).toEqual(['todo_always']);

    const t2 = await createTrip(['accom_a', 'env_a']);
    expect(t2.todos.map((t) => t.todo_id).sort()).toEqual(['todo_always', 'todo_for_env_item']);

    const trips = (await expectJson(await tripsList(buildEvent(s.pool, { method: 'GET' })))) as {
      trips: { id: number; todo_count: number; todo_checked_count: number }[];
    };
    const found = trips.trips.find((t) => t.id === t2.trip.id)!;
    expect(found.todo_count).toBe(2);
    expect(found.todo_checked_count).toBe(0);
  });

  it('auto-adds and auto-removes unchecked item-conditioned todos on manual item add/delete', async () => {
    await createTodo({
      id: 'todo_fridge',
      display_name: 'Take from fridge',
      include_when: { item: 'item_when_env_a' }
    });

    const trip = await createTrip(['accom_a']);
    const tripId = trip.trip.id;
    expect(trip.todos).toHaveLength(0);

    // Manually add the item -> todo is auto-added.
    const addRes = (await expectJson(
      await tripItemAdd(
        buildEvent(s.pool, {
          method: 'POST',
          params: { id: String(tripId) },
          body: { item_id: 'item_when_env_a' }
        })
      )
    )) as { added_todos: { todo_id: string }[] };
    expect(addRes.added_todos.map((t) => t.todo_id)).toEqual(['todo_fridge']);

    let getBody = (await expectJson(
      await tripGet(buildEvent(s.pool, { method: 'GET', params: { id: String(tripId) } }))
    )) as { todos: { row_id: number; todo_id: string; is_checked: boolean }[] };
    expect(getBody.todos.map((t) => t.todo_id)).toEqual(['todo_fridge']);

    // Delete the item while todo is unchecked -> todo is auto-removed without dismissing.
    const delRes = (await expectJson(
      await tripItemDelete(
        buildEvent(s.pool, {
          method: 'DELETE',
          params: { id: String(tripId), key: 'item_when_env_a' }
        })
      )
    )) as { removed_todos: { todo_id: string }[] };
    expect(delRes.removed_todos.map((t) => t.todo_id)).toEqual(['todo_fridge']);

    getBody = (await expectJson(
      await tripGet(buildEvent(s.pool, { method: 'GET', params: { id: String(tripId) } }))
    )) as { todos: { row_id: number; todo_id: string; is_checked: boolean }[] };
    expect(getBody.todos).toHaveLength(0);

    // Re-adding the item brings the todo right back.
    const reAddRes = (await expectJson(
      await tripItemAdd(
        buildEvent(s.pool, {
          method: 'POST',
          params: { id: String(tripId) },
          body: { item_id: 'item_when_env_a' }
        })
      )
    )) as { added_todos: { todo_id: string }[] };
    expect(reAddRes.added_todos.map((t) => t.todo_id)).toEqual(['todo_fridge']);

    // Check the todo -> deleting the item MUST NOT silently delete a checked todo.
    await tripTodoPatch(
      buildEvent(s.pool, {
        method: 'PATCH',
        params: { id: String(tripId), key: 'todo_fridge' },
        body: { is_checked: true }
      })
    );
    const delCheckedRes = (await expectJson(
      await tripItemDelete(
        buildEvent(s.pool, {
          method: 'DELETE',
          params: { id: String(tripId), key: 'item_when_env_a' }
        })
      )
    )) as { removed_todos: { todo_id: string }[] };
    expect(delCheckedRes.removed_todos).toHaveLength(0);

    getBody = (await expectJson(
      await tripGet(buildEvent(s.pool, { method: 'GET', params: { id: String(tripId) } }))
    )) as { todos: { row_id: number; todo_id: string; is_checked: boolean }[] };
    expect(getBody.todos).toHaveLength(1);
    expect(getBody.todos[0]!.is_checked).toBe(true);
  });

  it('respects dismissed_todos, manual todos, bulk check, and settings regenerate', async () => {
    await createTodo({
      id: 'todo_fridge',
      display_name: 'Take from fridge',
      include_when: { item: 'item_when_env_a' }
    });

    const trip = await createTrip(['accom_a', 'env_a']);
    const tripId = trip.trip.id;

    // Add manual free-text todo and bulk check both.
    const manual = (await expectJson(
      await tripTodoAdd(
        buildEvent(s.pool, {
          method: 'POST',
          params: { id: String(tripId) },
          body: { display_name: 'Turn off AC' }
        })
      )
    )) as { todo: { id: number } };

    const allRows = (await expectJson(
      await tripGet(buildEvent(s.pool, { method: 'GET', params: { id: String(tripId) } }))
    )) as { todos: { row_id: number }[] };
    const checkRes = (await expectJson(
      await tripTodosCheck(
        buildEvent(s.pool, {
          method: 'POST',
          params: { id: String(tripId) },
          body: { row_ids: allRows.todos.map((t) => t.row_id), is_checked: true }
        })
      )
    )) as { updated: number };
    expect(checkRes.updated).toBe(2);

    // Turning off env_a flags item_when_env_a and todo_fridge as to_be_removed.
    const patchRes = (await expectJson(
      await tripPatch(
        buildEvent(s.pool, {
          method: 'PATCH',
          params: { id: String(tripId) },
          body: { parameters: ['accom_a'] }
        })
      )
    )) as {
      diff: { to_be_removed: { row_id: number; item_id: string }[] };
      todos_diff: { to_be_removed: { row_id: number; todo_id: string }[] };
    };
    expect(patchRes.todos_diff.to_be_removed.map((t) => t.todo_id)).toEqual(['todo_fridge']);

    // Confirm removal of todo_fridge via regenerate.
    const orphanTodo = patchRes.todos_diff.to_be_removed[0]!;
    const regen = (await expectJson(
      await tripRegenerate(
        buildEvent(s.pool, {
          method: 'POST',
          params: { id: String(tripId) },
          body: {
            remove_item_keys: patchRes.diff.to_be_removed.map((i) => ({ row_id: i.row_id })),
            remove_todo_keys: [{ row_id: orphanTodo.row_id }]
          }
        })
      )
    )) as { todos_deleted: number };
    expect(regen.todos_deleted).toBe(1);

    // Re-enabling env_a brings todo_fridge back (orphan removal did not dismiss it).
    await tripPatch(
      buildEvent(s.pool, {
        method: 'PATCH',
        params: { id: String(tripId) },
        body: { parameters: ['accom_a', 'env_a'] }
      })
    );

    // Explicitly deleting todo_fridge records it in dismissed_todos so reapply skips it.
    await tripTodoDelete(
      buildEvent(s.pool, {
        method: 'DELETE',
        params: { id: String(tripId), key: 'todo_fridge' }
      })
    );
    await tripReapply(
      buildEvent(s.pool, { method: 'POST', params: { id: String(tripId) } })
    );
    const afterReapply = (await expectJson(
      await tripGet(buildEvent(s.pool, { method: 'GET', params: { id: String(tripId) } }))
    )) as { todos: { row_id: number; todo_id: string | null }[]; dismissed_todos: { todo_id: string }[] };
    expect(afterReapply.todos.map((t) => t.row_id)).toEqual([manual.todo.id]);
    expect(afterReapply.dismissed_todos.map((d) => d.todo_id)).toEqual(['todo_fridge']);
  });

  it('round-trips todos tables in backup snapshot and restores pre-0006 snapshots cleanly', async () => {
    await createTodo({
      id: 'todo_backup',
      display_name: 'Unplug kettle',
      include_when: true
    });
    const trip = await createTrip(['accom_a']);

    const snap = await exportSnapshot(s.pool);
    expect(snap.tables.todos).toHaveLength(1);
    expect(snap.tables.trip_todos).toHaveLength(1);

    // Wipe and restore full snapshot.
    await resetTripData(s.pool);
    await restoreSnapshot(s.pool, snap);
    const restored = (await expectJson(
      await tripGet(buildEvent(s.pool, { method: 'GET', params: { id: String(trip.trip.id) } }))
    )) as { todos: { todo_id: string }[] };
    expect(restored.todos.map((t) => t.todo_id)).toEqual(['todo_backup']);

    // Simulate a pre-0006 backup (tables missing) — must restore cleanly with empty todo tables.
    const oldTables: Record<string, unknown> = { ...snap.tables };
    delete oldTables.todos;
    delete oldTables.trip_todos;
    delete oldTables.trip_dismissed_todos;
    const oldSnap = Snapshot.parse({ ...snap, tables: oldTables });
    await restoreSnapshot(s.pool, oldSnap);
    const afterOld = (await expectJson(
      await todosList(buildEvent(s.pool, { method: 'GET' }))
    )) as { todos: unknown[] };
    expect(afterOld.todos).toEqual([]);
  });
});
