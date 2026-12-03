import type { GeneratedItem } from './generate.js';
import type { Condition } from '../schemas/condition.js';
import type { QuantityFormula } from '../schemas/quantity.js';

export interface TripItemRow {
  itemId: string;
  /** '' for a shared row (DESIGN.md 13). Rows are matched on item + person. */
  personId: string;
  count: number;
  isManual: boolean;
  countWasEdited: boolean;
  isChecked?: boolean;
  ruleSnapshot?: {
    include_when: Condition;
    quantity: QuantityFormula;
  };
}

/** A hand-typed row with no catalog item; it can be linked to one by name (DESIGN.md 16.2). */
export interface FreeTextRow {
  rowId: number;
  name: string;
}

export interface MergeOptions {
  /** `${itemId}|${personId}` keys the user removed from this trip (DESIGN.md 16.1). */
  dismissed?: ReadonlySet<string>;
  freeText?: readonly FreeTextRow[];
  /** Catalog display names, to match free-text rows. */
  catalogNames?: ReadonlyMap<string, string>;
}

export interface MergeDiff {
  added: GeneratedItem[];
  updated: {
    itemId: string;
    personId: string;
    previousCount: number;
    newCount: number;
    countPreserved: boolean;
    /** The count went up on a checked row, so it is unchecked (DESIGN.md 16.3). */
    unchecked: boolean;
    newRuleSnapshot: GeneratedItem['ruleSnapshot'];
  }[];
  toBeRemoved: TripItemRow[];
  /** Free-text rows that get the catalog item they match (DESIGN.md 16.2). */
  linked: { rowId: number; itemId: string }[];
}

export const mergeKey = (itemId: string, personId: string) => `${itemId}|${personId}`;

const normalizeName = (name: string) => name.trim().toLocaleLowerCase();

export function mergeIntoTrip(
  existing: readonly TripItemRow[],
  generated: readonly GeneratedItem[],
  options: MergeOptions = {}
): MergeDiff {
  const key = mergeKey;
  const existingById = new Map(existing.map((row) => [key(row.itemId, row.personId), row]));
  const generatedById = new Map(generated.map((g) => [key(g.itemId, g.personId), g]));
  // A manual row covers the rule's row for its person; a shared row on either side covers all.
  const manualPeople = new Map<string, Set<string>>();
  for (const r of existing) {
    if (!r.isManual) continue;
    const set = manualPeople.get(r.itemId) ?? new Set<string>();
    set.add(r.personId);
    manualPeople.set(r.itemId, set);
  }
  const coveredByManual = (g: GeneratedItem) => {
    const people = manualPeople.get(g.itemId);
    return !!people && (people.has('') || g.personId === '' || people.has(g.personId));
  };
  const freeTextByName = new Map<string, FreeTextRow>();
  for (const f of options.freeText ?? []) {
    const n = normalizeName(f.name);
    if (n && !freeTextByName.has(n)) freeTextByName.set(n, f);
  }

  const added: GeneratedItem[] = [];
  const updated: MergeDiff['updated'] = [];
  const toBeRemoved: TripItemRow[] = [];
  const linked: MergeDiff['linked'] = [];
  const linkedItemIds = new Set<string>();

  for (const g of generated) {
    const prev = existingById.get(key(g.itemId, g.personId));
    if (!prev) {
      if (options.dismissed?.has(key(g.itemId, g.personId))) continue;
      if (coveredByManual(g) || linkedItemIds.has(g.itemId)) continue;
      const catalogName = options.catalogNames?.get(g.itemId);
      const match = catalogName ? freeTextByName.get(normalizeName(catalogName)) : undefined;
      if (match) {
        linked.push({ rowId: match.rowId, itemId: g.itemId });
        linkedItemIds.add(g.itemId);
        freeTextByName.delete(normalizeName(catalogName!));
        continue;
      }
      added.push(g);
      continue;
    }
    if (prev.isManual) continue;
    const countPreserved = prev.countWasEdited;
    const newCount = countPreserved ? prev.count : g.count;
    updated.push({
      itemId: g.itemId,
      personId: g.personId,
      previousCount: prev.count,
      newCount,
      countPreserved,
      unchecked: Boolean(prev.isChecked) && newCount > prev.count,
      newRuleSnapshot: g.ruleSnapshot
    });
  }

  for (const row of existing) {
    if (row.isManual) continue;
    if (!generatedById.has(key(row.itemId, row.personId))) {
      toBeRemoved.push(row);
    }
  }

  return { added, updated, toBeRemoved, linked };
}
