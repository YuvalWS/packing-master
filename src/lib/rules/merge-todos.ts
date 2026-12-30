import type { GeneratedTodo } from './generate.js';
import type { Condition } from '../schemas/condition.js';
import { mergeKey, type FreeTextRow } from './merge.js';

export interface TripTodoRow {
  todoId: string;
  /** '' for a shared row. */
  personId: string;
  isManual: boolean;
  isChecked?: boolean;
  ruleSnapshot?: {
    include_when: Condition;
  };
}

export interface MergeTodosOptions {
  /** `${todoId}|${personId}` keys the user removed from this trip. */
  dismissed?: ReadonlySet<string>;
  freeText?: readonly FreeTextRow[];
  /** Catalog display names, to match free-text rows. */
  catalogNames?: ReadonlyMap<string, string>;
}

export interface TodoMergeDiff {
  added: GeneratedTodo[];
  updated: {
    todoId: string;
    personId: string;
    newRuleSnapshot: GeneratedTodo['ruleSnapshot'];
  }[];
  toBeRemoved: TripTodoRow[];
  linked: { rowId: number; todoId: string }[];
}

const normalizeName = (name: string) => name.trim().toLocaleLowerCase();

export function mergeTodosIntoTrip(
  existing: readonly TripTodoRow[],
  generated: readonly GeneratedTodo[],
  options: MergeTodosOptions = {}
): TodoMergeDiff {
  const key = mergeKey;
  const existingById = new Map(existing.map((row) => [key(row.todoId, row.personId), row]));
  const generatedById = new Map(generated.map((g) => [key(g.todoId, g.personId), g]));

  const manualPeople = new Map<string, Set<string>>();
  for (const r of existing) {
    if (!r.isManual) continue;
    const set = manualPeople.get(r.todoId) ?? new Set<string>();
    set.add(r.personId);
    manualPeople.set(r.todoId, set);
  }
  const coveredByManual = (g: GeneratedTodo) => {
    const people = manualPeople.get(g.todoId);
    return !!people && (people.has('') || g.personId === '' || people.has(g.personId));
  };

  const freeTextByName = new Map<string, FreeTextRow>();
  for (const f of options.freeText ?? []) {
    const n = normalizeName(f.name);
    if (n && !freeTextByName.has(n)) freeTextByName.set(n, f);
  }

  const added: GeneratedTodo[] = [];
  const updated: TodoMergeDiff['updated'] = [];
  const toBeRemoved: TripTodoRow[] = [];
  const linked: TodoMergeDiff['linked'] = [];
  const linkedTodoIds = new Set<string>();

  for (const g of generated) {
    const prev = existingById.get(key(g.todoId, g.personId));
    if (!prev) {
      if (options.dismissed?.has(key(g.todoId, g.personId))) continue;
      if (coveredByManual(g) || linkedTodoIds.has(g.todoId)) continue;
      const catalogName = options.catalogNames?.get(g.todoId);
      const match = catalogName ? freeTextByName.get(normalizeName(catalogName)) : undefined;
      if (match) {
        linked.push({ rowId: match.rowId, todoId: g.todoId });
        linkedTodoIds.add(g.todoId);
        freeTextByName.delete(normalizeName(catalogName!));
        continue;
      }
      added.push(g);
      continue;
    }
    if (prev.isManual) continue;
    updated.push({
      todoId: g.todoId,
      personId: g.personId,
      newRuleSnapshot: g.ruleSnapshot
    });
  }

  for (const row of existing) {
    if (row.isManual) continue;
    if (!generatedById.has(key(row.todoId, row.personId))) {
      toBeRemoved.push(row);
    }
  }

  return { added, updated, toBeRemoved, linked };
}
