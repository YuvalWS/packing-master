import type { Pool, RowDataPacket } from 'mysql2/promise';
import { TodoSchema, type Todo } from '../../schemas/todo.js';

function mapRow(r: RowDataPacket): Todo {
  const raw = {
    id: r.id,
    display_name: r.display_name,
    category: r.category ?? undefined,
    per: r.per,
    split: Boolean(r.split),
    person_id: r.person_id ?? undefined,
    is_optional: Boolean(r.is_optional),
    include_when: r.include_when,
    notes: r.notes ?? undefined,
    sort_order: Number(r.sort_order ?? 0)
  };
  return TodoSchema.parse(raw);
}

const SELECT_COLS = `id, display_name, category, per, split, person_id, is_optional,
                     include_when, notes, sort_order`;

/** Active (non-archived) to-dos: what trips are generated from. */
export async function listAll(pool: Pool): Promise<Todo[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SELECT_COLS} FROM todos WHERE archived_at IS NULL ORDER BY sort_order, category, id`
  );
  return rows.map(mapRow);
}

export type CatalogTodo = Todo & { archived: boolean };

export async function listCatalog(pool: Pool, includeArchived: boolean): Promise<CatalogTodo[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SELECT_COLS}, archived_at FROM todos
      ${includeArchived ? '' : 'WHERE archived_at IS NULL'} ORDER BY sort_order, category, id`
  );
  return rows.map((r) => ({ ...mapRow(r), archived: r.archived_at !== null }));
}

export async function getCatalogTodo(pool: Pool, id: string): Promise<CatalogTodo | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SELECT_COLS}, archived_at FROM todos WHERE id = ?`,
    [id]
  );
  const r = rows[0];
  return r ? { ...mapRow(r), archived: r.archived_at !== null } : null;
}

function columns(todo: Todo): (string | number | boolean | null)[] {
  return [
    todo.display_name,
    todo.category ?? null,
    todo.per,
    todo.split,
    todo.person_id ?? null,
    todo.is_optional,
    JSON.stringify(todo.include_when),
    todo.notes ?? null,
    todo.sort_order
  ];
}

export async function insert(pool: Pool, todo: Todo): Promise<void> {
  await pool.execute(
    `INSERT INTO todos
       (id, display_name, category, per, split, person_id, is_optional, include_when, notes, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [todo.id, ...columns(todo)]
  );
}

export async function replace(pool: Pool, todo: Todo, archived: boolean): Promise<void> {
  await pool.execute(
    `UPDATE todos SET display_name = ?, category = ?, per = ?, split = ?, person_id = ?,
       is_optional = ?, include_when = ?, notes = ?, sort_order = ?,
       archived_at = IF(?, COALESCE(archived_at, CURRENT_TIMESTAMP), NULL)
     WHERE id = ?`,
    [...columns(todo), archived, todo.id]
  );
}

/** Ids of trips that have a row for this catalog to-do. */
export async function tripsUsing(pool: Pool, id: string): Promise<number[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT DISTINCT trip_id FROM trip_todos WHERE todo_id = ? ORDER BY trip_id',
    [id]
  );
  return rows.map((r) => Number(r.trip_id));
}

export async function deleteById(pool: Pool, id: string): Promise<void> {
  await pool.execute('DELETE FROM todos WHERE id = ?', [id]);
}

export async function getById(pool: Pool, id: string): Promise<Todo | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ${SELECT_COLS} FROM todos WHERE id = ?`,
    [id]
  );
  return rows[0] ? mapRow(rows[0]) : null;
}

export async function existsById(pool: Pool, id: string): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>('SELECT 1 AS n FROM todos WHERE id = ?', [id]);
  return rows.length > 0;
}
