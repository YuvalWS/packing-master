import type { Pool, RowDataPacket } from 'mysql2/promise';

/** Items the user removed from a trip; rule runs skip them (DESIGN.md 16.1). */
export interface DismissedItem {
  item_id: string;
  /** '' for a shared row. */
  person_id: string;
}

export async function listByTrip(pool: Pool, tripId: number): Promise<DismissedItem[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT item_id, person_id FROM trip_dismissed_items WHERE trip_id = ? ORDER BY created_at, item_id',
    [tripId]
  );
  return rows.map((r) => ({ item_id: String(r.item_id), person_id: String(r.person_id ?? '') }));
}

export async function add(pool: Pool, tripId: number, itemId: string, personId: string): Promise<void> {
  await pool.execute(
    'INSERT IGNORE INTO trip_dismissed_items (trip_id, item_id, person_id) VALUES (?, ?, ?)',
    [tripId, itemId, personId]
  );
}

export async function clear(pool: Pool, tripId: number, itemId: string, personId: string): Promise<void> {
  await pool.execute(
    'DELETE FROM trip_dismissed_items WHERE trip_id = ? AND item_id = ? AND person_id = ?',
    [tripId, itemId, personId]
  );
}
