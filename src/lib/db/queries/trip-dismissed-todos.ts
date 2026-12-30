import type { Pool, RowDataPacket } from 'mysql2/promise';

/** To-dos the user removed from a trip; rule runs skip them (DESIGN.md 17.2). */
export interface DismissedTodo {
  todo_id: string;
  /** '' for a shared row. */
  person_id: string;
}

export async function listByTrip(pool: Pool, tripId: number): Promise<DismissedTodo[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT todo_id, person_id FROM trip_dismissed_todos WHERE trip_id = ? ORDER BY created_at, todo_id',
    [tripId]
  );
  return rows.map((r) => ({ todo_id: String(r.todo_id), person_id: String(r.person_id ?? '') }));
}

export async function add(pool: Pool, tripId: number, todoId: string, personId: string): Promise<void> {
  await pool.execute(
    'INSERT IGNORE INTO trip_dismissed_todos (trip_id, todo_id, person_id) VALUES (?, ?, ?)',
    [tripId, todoId, personId]
  );
}

export async function clear(pool: Pool, tripId: number, todoId: string, personId: string): Promise<void> {
  await pool.execute(
    'DELETE FROM trip_dismissed_todos WHERE trip_id = ? AND todo_id = ? AND person_id = ?',
    [tripId, todoId, personId]
  );
}
