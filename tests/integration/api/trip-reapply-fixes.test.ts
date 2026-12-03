import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  setupSeededPool,
  teardownSeededPool,
  resetTripData,
  type SeededPool
} from '../../helpers/seeded-pool.js';
import { buildEvent, expectJson } from '../../helpers/request-event.js';
import { POST as tripsCreate } from '../../../src/routes/api/trips/+server.js';
import { GET as tripGet, PATCH as tripPatch } from '../../../src/routes/api/trips/[id]/+server.js';
import { POST as tripReapply } from '../../../src/routes/api/trips/[id]/reapply/+server.js';
import { POST as tripRegenerate } from '../../../src/routes/api/trips/[id]/regenerate/+server.js';
import { POST as tripItemAdd } from '../../../src/routes/api/trips/[id]/items/+server.js';
import {
  PATCH as tripItemPatch,
  DELETE as tripItemDelete
} from '../../../src/routes/api/trips/[id]/items/[key]/+server.js';
import * as tripItemsQ from '../../../src/lib/db/queries/trip-items.js';

// DESIGN.md 16: removed items stay removed, hand-added items are not duplicated,
// a raised count unchecks a packed row.

let s: SeededPool;

beforeAll(async () => {
  s = await setupSeededPool();
});
afterAll(async () => {
  await teardownSeededPool(s);
});
beforeEach(async () => {
  await resetTripData(s.pool);
});

async function createTrip(parameters: string[], end = '2025-01-12'): Promise<number> {
  const res = await tripsCreate(
    buildEvent(s.pool, {
      method: 'POST',
      body: { start_date: '2025-01-06', end_date: end, parameters }
    })
  );
  return ((await expectJson(res)) as { trip: { id: number } }).trip.id;
}

const ev = (tripId: number, init: { method: string; body?: unknown; key?: string }) =>
  buildEvent(s.pool, {
    method: init.method,
    params: init.key ? { id: String(tripId), key: init.key } : { id: String(tripId) },
    body: init.body
  });

const patch = async (tripId: number, body: unknown) =>
  (await expectJson(await tripPatch(ev(tripId, { method: 'PATCH', body })))) as {
    diff: {
      added: { item_id: string }[];
      updated: { item_id: string; unchecked: boolean }[];
      to_be_removed: { row_id: number; item_id: string }[];
      linked: { row_id: number; item_id: string }[];
    };
  };

const reapply = (tripId: number) => tripReapply(ev(tripId, { method: 'POST' }));
const rows = (tripId: number) => tripItemsQ.listByTrip(s.pool, tripId);
const rowsOf = async (tripId: number, itemId: string) =>
  (await rows(tripId)).filter((r) => r.item_id === itemId);

describe('removed items stay removed (16.1)', () => {
  it('a deleted item is not added back by a reapply or a settings change, and is listed', async () => {
    const id = await createTrip(['accom_a']);
    await tripItemDelete(ev(id, { method: 'DELETE', key: 'item_per_day' }));

    await reapply(id);
    await patch(id, { end_date: '2025-01-14' });
    expect(await rowsOf(id, 'item_per_day')).toHaveLength(0);

    const body = (await expectJson(await tripGet(ev(id, { method: 'GET' })))) as {
      dismissed: { item_id: string; person_id: string | null }[];
    };
    expect(body.dismissed).toEqual([
      expect.objectContaining({ item_id: 'item_per_day', person_id: null })
    ]);
  });

  it('adding it back by hand clears the mark and keeps one row', async () => {
    const id = await createTrip(['accom_a']);
    await tripItemDelete(ev(id, { method: 'DELETE', key: 'item_per_day' }));
    await tripItemAdd(ev(id, { method: 'POST', body: { item_id: 'item_per_day' } }));
    await reapply(id);

    const back = await rowsOf(id, 'item_per_day');
    expect(back).toHaveLength(1);
    expect(back[0]!.is_manual).toBe(true);
    const body = (await expectJson(await tripGet(ev(id, { method: 'GET' })))) as {
      dismissed: unknown[];
    };
    expect(body.dismissed).toEqual([]);
  });

  it('an orphan removed through regenerate comes back when the rules want it again', async () => {
    const id = await createTrip(['accom_a', 'env_a']);
    const narrowed = await patch(id, { parameters: ['accom_a'] });
    const orphan = narrowed.diff.to_be_removed.find((r) => r.item_id === 'item_when_env_a')!;
    await tripRegenerate(
      ev(id, { method: 'POST', body: { remove_item_keys: [{ row_id: orphan.row_id }] } })
    );
    expect(await rowsOf(id, 'item_when_env_a')).toHaveLength(0);

    const widened = await patch(id, { parameters: ['accom_a', 'env_a'] });
    expect(widened.diff.added.map((a) => a.item_id)).toContain('item_when_env_a');
    expect(await rowsOf(id, 'item_when_env_a')).toHaveLength(1);
  });
});

describe('hand-added items are not duplicated (16.2)', () => {
  it('a manual row of the item covers the rule', async () => {
    const id = await createTrip(['accom_a']);
    await tripItemAdd(ev(id, { method: 'POST', body: { item_id: 'item_when_env_a' } }));
    const res = await patch(id, { parameters: ['accom_a', 'env_a'] });
    expect(res.diff.added.map((a) => a.item_id)).not.toContain('item_when_env_a');
    expect(await rowsOf(id, 'item_when_env_a')).toHaveLength(1);
  });

  it('a free-text row with the catalog name is linked instead of duplicated', async () => {
    const id = await createTrip(['accom_a']);
    const added = (await expectJson(
      await tripItemAdd(ev(id, { method: 'POST', body: { display_name: '  when ENV_A ' } }))
    )) as { item: { id: number } };

    const res = await patch(id, { parameters: ['accom_a', 'env_a'] });
    expect(res.diff.added.map((a) => a.item_id)).not.toContain('item_when_env_a');
    expect(res.diff.linked).toEqual([
      expect.objectContaining({ row_id: added.item.id, item_id: 'item_when_env_a' })
    ]);
    const linked = await rowsOf(id, 'item_when_env_a');
    expect(linked).toHaveLength(1);
    expect(linked[0]!.id).toBe(added.item.id);
    expect(linked[0]!.is_manual).toBe(true);
  });
});

describe('a raised count unchecks a packed row (16.3)', () => {
  it('unchecks on a raise and keeps the check on a cut', async () => {
    const id = await createTrip(['accom_a']);
    const [perDay] = await rowsOf(id, 'item_per_day');
    await tripItemPatch(ev(id, { method: 'PATCH', key: String(perDay!.id), body: { is_checked: true } }));

    const longer = await patch(id, { end_date: '2025-01-14' });
    expect(longer.diff.updated.find((u) => u.item_id === 'item_per_day')!.unchecked).toBe(true);
    const [raised] = await rowsOf(id, 'item_per_day');
    expect(raised!.count).toBeGreaterThan(perDay!.count);
    expect(raised!.is_checked).toBe(false);

    await tripItemPatch(ev(id, { method: 'PATCH', key: String(perDay!.id), body: { is_checked: true } }));
    const shorter = await patch(id, { end_date: '2025-01-08' });
    expect(shorter.diff.updated.find((u) => u.item_id === 'item_per_day')!.unchecked).toBe(false);
    expect((await rowsOf(id, 'item_per_day'))[0]!.is_checked).toBe(true);
  });
});
