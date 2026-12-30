import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import type { Condition } from '../../schemas/condition.js';
import type { GeneratedTodo } from '../../rules/generate.js';
import type { TodoMergeDiff } from '../../rules/merge-todos.js';
import { AmbiguousItemKey } from './trip-items.js';

export interface DbTripTodoRow {
  id: number;
  trip_id: number;
  todo_id: string | null;
  /** '' for a shared row; else the person the row is for. */
  person_id: string;
  display_name_override: string | null;
  is_checked: boolean;
  is_manual: boolean;
  notes: string | null;
  rule_snapshot: { include_when: Condition } | null;
  created_at: Date;
}

export type TripTodoKey = { todoId: string; personId?: string } | { rowId: number };

export interface TripTodoPatch {
  is_checked?: boolean;
  notes?: string | null;
}

export interface ManualCatalogTodoInput {
  todo_id: string;
  person_id?: string;
  notes?: string | null;
}

export interface ManualFreeTextTodoInput {
  display_name: string;
  notes?: string | null;
}

function mapRow(r: RowDataPacket): DbTripTodoRow {
  return {
    id: Number(r.id),
    trip_id: Number(r.trip_id),
    todo_id: (r.todo_id as string | null) ?? null,
    person_id: (r.person_id as string | null) ?? '',
    display_name_override: (r.display_name_override as string | null) ?? null,
    is_checked: Boolean(r.is_checked),
    is_manual: Boolean(r.is_manual),
    notes: (r.notes as string | null) ?? null,
    rule_snapshot: (r.rule_snapshot as DbTripTodoRow['rule_snapshot']) ?? null,
    created_at: r.created_at as Date
  };
}

const SELECT_COLS = `id, trip_id, todo_id, person_id, display_name_override, is_checked, is_manual,
                     notes, rule_snapshot, created_at`;

export async function listByTrip(pool: Pool, tripId: number): Promise<DbTripTodoRow[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SELECT_COLS} FROM trip_todos WHERE trip_id = ? ORDER BY id`,
    [tripId]
  );
  return rows.map(mapRow);
}

async function insertGenerated(
  conn: PoolConnection,
  tripId: number,
  g: GeneratedTodo
): Promise<void> {
  await conn.execute(
    `INSERT INTO trip_todos
       (trip_id, todo_id, person_id, is_manual, rule_snapshot)
     VALUES (?, ?, ?, FALSE, ?)`,
    [tripId, g.todoId, g.personId, JSON.stringify(g.ruleSnapshot)]
  );
}

export async function insertGeneratedAll(
  pool: Pool,
  tripId: number,
  todos: readonly GeneratedTodo[]
): Promise<void> {
  if (todos.length === 0) return;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const g of todos) await insertGenerated(conn, tripId, g);
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export async function applyDiff(
  pool: Pool,
  tripId: number,
  diff: TodoMergeDiff
): Promise<void> {
  if (diff.added.length === 0 && diff.updated.length === 0 && diff.linked.length === 0) return;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const g of diff.added) await insertGenerated(conn, tripId, g);
    for (const u of diff.updated) {
      await conn.execute(
        'UPDATE trip_todos SET rule_snapshot = ? WHERE trip_id = ? AND todo_id = ? AND person_id = ?',
        [JSON.stringify(u.newRuleSnapshot), tripId, u.todoId, u.personId]
      );
    }
    for (const l of diff.linked) {
      await conn.execute(
        'UPDATE trip_todos SET todo_id = ? WHERE trip_id = ? AND id = ? AND todo_id IS NULL',
        [l.todoId, tripId, l.rowId]
      );
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

export interface RemoveTodo {
  todoId?: string;
  personId?: string;
  rowId?: number;
}

export interface RemoveResult {
  deleted: number;
  blockedManual: number;
}

export async function removeAutoTodos(
  pool: Pool,
  tripId: number,
  keys: readonly RemoveTodo[]
): Promise<RemoveResult> {
  let deleted = 0;
  let blockedManual = 0;
  if (keys.length === 0) return { deleted, blockedManual };
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const key of keys) {
      let rows: RowDataPacket[] = [];
      if (key.rowId != null) {
        [rows] = await conn.query<RowDataPacket[]>(
          'SELECT id, is_manual FROM trip_todos WHERE trip_id = ? AND id = ?',
          [tripId, key.rowId]
        );
      } else if (key.todoId) {
        [rows] =
          key.personId !== undefined
            ? await conn.query<RowDataPacket[]>(
                'SELECT id, is_manual FROM trip_todos WHERE trip_id = ? AND todo_id = ? AND person_id = ?',
                [tripId, key.todoId, key.personId]
              )
            : await conn.query<RowDataPacket[]>(
                'SELECT id, is_manual FROM trip_todos WHERE trip_id = ? AND todo_id = ?',
                [tripId, key.todoId]
              );
      }
      for (const row of rows) {
        if (row.is_manual) {
          blockedManual++;
          continue;
        }
        const [res] = await conn.execute<ResultSetHeader>('DELETE FROM trip_todos WHERE id = ?', [row.id]);
        deleted += res.affectedRows;
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
  return { deleted, blockedManual };
}

export async function adoptAutoTodos(
  pool: Pool,
  tripId: number,
  keys: readonly RemoveTodo[],
  markChecked: boolean
): Promise<number> {
  let adopted = 0;
  for (const key of keys) {
    const where =
      key.rowId != null
        ? { sql: 'id = ?', args: [key.rowId] }
        : key.personId !== undefined
          ? { sql: 'todo_id = ? AND person_id = ?', args: [key.todoId!, key.personId] }
          : { sql: 'todo_id = ?', args: [key.todoId!] };
    const [res] = await pool.execute<ResultSetHeader>(
      `UPDATE trip_todos SET is_manual = TRUE${markChecked ? ', is_checked = TRUE' : ''}
        WHERE trip_id = ? AND is_manual = FALSE AND ${where.sql}`,
      [tripId, ...where.args]
    );
    adopted += res.affectedRows;
  }
  return adopted;
}

async function findByKey(
  conn: PoolConnection | Pool,
  tripId: number,
  key: TripTodoKey
): Promise<DbTripTodoRow | null> {
  let rows: RowDataPacket[];
  if ('rowId' in key) {
    [rows] = await conn.query<RowDataPacket[]>(
      `SELECT ${SELECT_COLS} FROM trip_todos WHERE trip_id = ? AND id = ?`,
      [tripId, key.rowId]
    );
  } else if (key.personId !== undefined) {
    [rows] = await conn.query<RowDataPacket[]>(
      `SELECT ${SELECT_COLS} FROM trip_todos WHERE trip_id = ? AND todo_id = ? AND person_id = ?`,
      [tripId, key.todoId, key.personId]
    );
  } else {
    [rows] = await conn.query<RowDataPacket[]>(
      `SELECT ${SELECT_COLS} FROM trip_todos WHERE trip_id = ? AND todo_id = ? ORDER BY id`,
      [tripId, key.todoId]
    );
    if (rows.length > 1) throw new AmbiguousItemKey(rows.map((r) => Number(r.id)));
  }
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function getByKey(
  pool: Pool,
  tripId: number,
  key: TripTodoKey
): Promise<DbTripTodoRow | null> {
  return findByKey(pool, tripId, key);
}

export async function updateOne(
  pool: Pool,
  tripId: number,
  key: TripTodoKey,
  patch: TripTodoPatch
): Promise<DbTripTodoRow | null> {
  const row = await findByKey(pool, tripId, key);
  if (!row) return null;
  const sets: string[] = [];
  const args: (string | number | boolean | null)[] = [];
  if (patch.is_checked !== undefined) {
    sets.push('is_checked = ?');
    args.push(patch.is_checked);
  }
  if (patch.notes !== undefined) {
    sets.push('notes = ?');
    args.push(patch.notes);
  }
  if (sets.length > 0) {
    await pool.execute<ResultSetHeader>(
      `UPDATE trip_todos SET ${sets.join(', ')} WHERE trip_id = ? AND id = ?`,
      [...args, tripId, row.id]
    );
  }
  return getByKey(pool, tripId, { rowId: row.id });
}

export async function insertManualCatalog(
  pool: Pool,
  tripId: number,
  input: ManualCatalogTodoInput
): Promise<DbTripTodoRow | null> {
  const [res] = await pool.execute<ResultSetHeader>(
    `INSERT INTO trip_todos
       (trip_id, todo_id, person_id, is_manual, notes)
     VALUES (?, ?, ?, TRUE, ?)`,
    [tripId, input.todo_id, input.person_id ?? '', input.notes ?? null]
  );
  return getByKey(pool, tripId, { rowId: res.insertId });
}

export async function insertManualFreeText(
  pool: Pool,
  tripId: number,
  input: ManualFreeTextTodoInput
): Promise<DbTripTodoRow | null> {
  const [res] = await pool.execute<ResultSetHeader>(
    `INSERT INTO trip_todos
       (trip_id, todo_id, display_name_override, is_manual, notes)
     VALUES (?, NULL, ?, TRUE, ?)`,
    [tripId, input.display_name, input.notes ?? null]
  );
  return getByKey(pool, tripId, { rowId: res.insertId });
}

export async function deleteRow(pool: Pool, tripId: number, key: TripTodoKey): Promise<boolean> {
  const row = await getByKey(pool, tripId, key);
  if (!row) return false;
  await pool.execute<ResultSetHeader>('DELETE FROM trip_todos WHERE id = ?', [row.id]);
  return true;
}

export async function setChecked(
  pool: Pool,
  tripId: number,
  rowIds: readonly number[],
  isChecked: boolean
): Promise<number> {
  if (rowIds.length === 0) return 0;
  const [res] = await pool.query<ResultSetHeader>(
    'UPDATE trip_todos SET is_checked = ? WHERE trip_id = ? AND id IN (?)',
    [isChecked, tripId, [...rowIds]]
  );
  return res.affectedRows;
}
