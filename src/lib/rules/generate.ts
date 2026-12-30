import type { Item } from '../schemas/item.js';
import type { Todo } from '../schemas/todo.js';
import type { Parameter } from '../schemas/parameter.js';
import type { Condition } from '../schemas/condition.js';
import type { QuantityFormula } from '../schemas/quantity.js';
import { conditionItemIds } from '../util/condition-params.js';
import { evaluate, type EvalContext, type Traveler } from './evaluator.js';
import { computeQuantity } from './quantity.js';
import { derive, type DerivedTrip } from './derived.js';

export interface GenerateInput {
  items: Item[];
  parameters: Parameter[];
  userParams: readonly string[];
  startISO: string;
  endISO: string;
  extraContext?: Record<string, unknown>;
  /**
   * Who is coming (DESIGN.md 13). Undefined = a trip without people: every item gets one
   * shared row, as before people existed.
   */
  travelers?: readonly Traveler[];
  /** Catalog item ids already on the trip manually (DESIGN.md 17.1). */
  extraPresentItems?: ReadonlySet<string>;
  /** `${itemId}|${personId}` keys dismissed on this trip (excluded from presentItems). */
  dismissedKeys?: ReadonlySet<string>;
}

export interface GeneratedItem {
  itemId: string;
  /** '' for a shared row, else the person the row is for. */
  personId: string;
  count: number;
  ruleSnapshot: {
    include_when: Condition;
    quantity: QuantityFormula;
  };
}

export interface GenerateResult {
  items: GeneratedItem[];
  derived: DerivedTrip;
  activeParams: string[];
  presentItems: Set<string>;
}

export interface GenerateTodosInput {
  todos: Todo[];
  parameters: Parameter[];
  userParams: readonly string[];
  startISO: string;
  endISO: string;
  extraContext?: Record<string, unknown>;
  travelers?: readonly Traveler[];
  presentItems: ReadonlySet<string>;
}

export interface GeneratedTodo {
  todoId: string;
  /** '' for a shared row, else the person the row is for. */
  personId: string;
  ruleSnapshot: {
    include_when: Condition;
  };
}

export interface GenerateTodosResult {
  todos: GeneratedTodo[];
  derived: DerivedTrip;
  activeParams: string[];
}

function validateSingletons(parameters: Parameter[], active: ReadonlySet<string>): void {
  // A singleton category is one whose members are all marked is_singleton.
  const byCategory = new Map<string, Parameter[]>();
  for (const p of parameters) {
    const list = byCategory.get(p.category) ?? [];
    list.push(p);
    byCategory.set(p.category, list);
  }
  for (const [category, members] of byCategory) {
    if (members.length === 0) continue;
    const allSingleton = members.every((m) => m.is_singleton);
    if (!allSingleton) continue;
    const activeInCat = members.filter((m) => active.has(m.id)).map((m) => m.id);
    if (activeInCat.length !== 1) {
      throw new Error(
        `singleton category "${category}" requires exactly one active parameter, got ${activeInCat.length}: ${activeInCat.join(', ')}`
      );
    }
  }
}

/** The rows an included item or to-do produces, and how many times its count each one carries. */
export function rowsFor(
  item: Pick<Item, 'per' | 'split' | 'person_id'>,
  travelers: readonly Traveler[] | undefined
): { personId: string; times: number }[] {
  if (!travelers) return [{ personId: '', times: 1 }];
  if (item.person_id) {
    return travelers.some((t) => t.id === item.person_id) ? [{ personId: item.person_id, times: 1 }] : [];
  }
  if (item.per === 'family') return [{ personId: '', times: 1 }];
  const matching = item.per === 'person' ? travelers : travelers.filter((t) => t.kind === item.per);
  if (matching.length === 0) return [];
  if (!item.split) return [{ personId: '', times: matching.length }];
  return matching.map((t) => ({ personId: t.id, times: 1 }));
}

/** Returns a cycle path (e.g. ['a', 'b', 'a']) if item include_when references form a cycle, else null. */
export function findItemConditionCycle(
  items: readonly Pick<Item, 'id' | 'include_when'>[]
): string[] | null {
  const depsById = new Map<string, string[]>();
  for (const item of items) {
    depsById.set(item.id, conditionItemIds(item.include_when));
  }
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];

  function dfs(id: string): string[] | null {
    state.set(id, 'visiting');
    stack.push(id);
    for (const dep of depsById.get(id) ?? []) {
      if (!depsById.has(dep)) continue;
      const st = state.get(dep);
      if (st === 'visiting') {
        const idx = stack.indexOf(dep);
        return [...stack.slice(idx), dep];
      }
      if (!st) {
        const found = dfs(dep);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(id, 'done');
    return null;
  }

  for (const item of items) {
    if (!state.has(item.id)) {
      const cycle = dfs(item.id);
      if (cycle) return cycle;
    }
  }
  return null;
}

/** Topological order so any referenced item is evaluated before items depending on it. */
function topoOrderItems(items: readonly Item[]): Item[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const state = new Map<string, 'visiting' | 'done'>();
  const ordered: Item[] = [];

  function visit(item: Item) {
    const st = state.get(item.id);
    if (st === 'done' || st === 'visiting') return;
    state.set(item.id, 'visiting');
    for (const depId of conditionItemIds(item.include_when)) {
      const dep = byId.get(depId);
      if (dep) visit(dep);
    }
    state.set(item.id, 'done');
    ordered.push(item);
  }

  for (const item of items) visit(item);
  return ordered;
}

function buildContext(
  input: Pick<
    GenerateInput,
    'parameters' | 'userParams' | 'startISO' | 'endISO' | 'extraContext' | 'travelers'
  >,
  presentItems: ReadonlySet<string>
): { derived: DerivedTrip; active: Set<string>; evalCtx: EvalContext } {
  const derived = derive(input.startISO, input.endISO);
  const active = new Set<string>([...input.userParams, ...derived.derivedParamIds]);
  validateSingletons(input.parameters, active);

  const evalCtx: EvalContext = {
    travelers: input.travelers,
    holidays: new Set<string>(derived.holidays),
    activeParams: active,
    presentItems,
    params: {
      days: derived.days,
      weekdays: derived.weekdays,
      weekends: derived.weekends,
      shabbatCount: derived.shabbatCount,
      yomTovCount: derived.yomTovCount,
      ...(input.extraContext ?? {})
    }
  };
  return { derived, active, evalCtx };
}

export function generate(input: GenerateInput): GenerateResult {
  const presentItems = new Set<string>(input.extraPresentItems ?? []);
  const { derived, active, evalCtx } = buildContext(input, presentItems);

  const quantityCtx = {
    days: derived.days,
    weekdays: derived.weekdays,
    shabbatCount: derived.shabbatCount
  };
  const travelers = input.travelers;

  const out: GeneratedItem[] = [];
  for (const item of topoOrderItems(input.items)) {
    if (!evaluate(item.include_when, evalCtx)) continue;
    const count = computeQuantity(item.quantity, quantityCtx);
    if (count <= 0) continue;
    const ruleSnapshot = { include_when: item.include_when, quantity: item.quantity };
    const rows = rowsFor(item, travelers);
    let anyActive = false;
    for (const row of rows) {
      out.push({ itemId: item.id, personId: row.personId, count: count * row.times, ruleSnapshot });
      if (!input.dismissedKeys?.has(`${item.id}|${row.personId}`)) {
        anyActive = true;
      }
    }
    if (anyActive) presentItems.add(item.id);
  }

  return {
    items: out,
    derived,
    activeParams: [...active].sort(),
    presentItems
  };
}

export function generateTodos(input: GenerateTodosInput): GenerateTodosResult {
  const { derived, active, evalCtx } = buildContext(input, input.presentItems);
  const out: GeneratedTodo[] = [];
  for (const todo of input.todos) {
    if (!evaluate(todo.include_when, evalCtx)) continue;
    const ruleSnapshot = { include_when: todo.include_when };
    for (const row of rowsFor(todo, input.travelers)) {
      out.push({ todoId: todo.id, personId: row.personId, ruleSnapshot });
    }
  }
  return {
    todos: out,
    derived,
    activeParams: [...active].sort()
  };
}
