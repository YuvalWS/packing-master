import { describe, expect, it } from 'vitest';
import { evaluate, type EvalContext } from '../../src/lib/rules/evaluator.js';
import {
  findItemConditionCycle,
  generate,
  generateTodos
} from '../../src/lib/rules/generate.js';
import { mergeTodosIntoTrip } from '../../src/lib/rules/merge-todos.js';
import { conditionItemIds } from '../../src/lib/util/condition-params.js';
import { formatCondition } from '../../src/lib/util/format-condition.js';
import { ConditionSchema } from '../../src/lib/schemas/condition.js';
import { TodoSchema, type Todo } from '../../src/lib/schemas/todo.js';
import type { Item } from '../../src/lib/schemas/item.js';
import type { Parameter } from '../../src/lib/schemas/parameter.js';
import strings from '../../src/lib/strings.js';

const params: Parameter[] = [
  { id: 'accom_a', display_name: 'Accom A', category: 'accommodation', is_singleton: true, is_derived: false, sort_order: 1 },
  { id: 'env_a', display_name: 'Env A', category: 'environment', is_singleton: false, is_derived: false, sort_order: 2 }
];

const mkItem = (id: string, include_when: Item['include_when']): Item => ({
  id,
  display_name: id,
  per: 'family',
  split: true,
  is_optional: false,
  is_kit: false,
  include_when,
  quantity: { fixed: 1 }
});

const mkTodo = (id: string, include_when: Todo['include_when'], extra: Partial<Todo> = {}): Todo => ({
  id,
  display_name: id,
  per: 'family',
  split: true,
  is_optional: false,
  include_when,
  sort_order: 0,
  ...extra
});

describe('evaluate — item existence operators', () => {
  const ctx = (present: string[] = [], active: string[] = []): EvalContext => ({
    activeParams: new Set(active),
    params: {},
    presentItems: new Set(present)
  });

  it('evaluates { item }', () => {
    expect(evaluate({ item: 'milk' }, ctx(['milk']))).toBe(true);
    expect(evaluate({ item: 'milk' }, ctx(['bread']))).toBe(false);
    expect(evaluate({ item: 'milk' }, { activeParams: new Set(), params: {} })).toBe(false);
  });

  it('evaluates { any_item }', () => {
    expect(evaluate({ any_item: ['milk', 'cheese'] }, ctx(['cheese']))).toBe(true);
    expect(evaluate({ any_item: ['milk', 'cheese'] }, ctx(['bread']))).toBe(false);
    expect(evaluate({ any_item: [] }, ctx(['milk']))).toBe(false);
  });

  it('evaluates { all_items }', () => {
    expect(evaluate({ all_items: ['milk', 'cereal'] }, ctx(['milk', 'cereal']))).toBe(true);
    expect(evaluate({ all_items: ['milk', 'cereal'] }, ctx(['milk']))).toBe(false);
    expect(evaluate({ all_items: [] }, ctx([]))).toBe(true);
  });

  it('composes with and / or / not and parameters', () => {
    expect(
      evaluate({ and: [{ item: 'milk' }, { not: { item: 'cooler' } }, 'env_a'] }, ctx(['milk'], ['env_a']))
    ).toBe(true);
    expect(
      evaluate({ and: [{ item: 'milk' }, { not: { item: 'cooler' } }, 'env_a'] }, ctx(['milk', 'cooler'], ['env_a']))
    ).toBe(false);
  });
});

describe('ConditionSchema & TodoSchema', () => {
  it('validates item condition forms', () => {
    expect(ConditionSchema.parse({ item: 'milk' })).toEqual({ item: 'milk' });
    expect(ConditionSchema.parse({ any_item: ['milk', 'cheese'] })).toEqual({ any_item: ['milk', 'cheese'] });
    expect(ConditionSchema.parse({ all_items: ['milk', 'cereal'] })).toEqual({ all_items: ['milk', 'cereal'] });
    expect(() => ConditionSchema.parse({ item: '' })).toThrow();
  });

  it('applies defaults on TodoSchema', () => {
    const parsed = TodoSchema.parse({
      id: 'take_milk',
      display_name: 'Take milk from fridge',
      include_when: { item: 'milk' }
    });
    expect(parsed.per).toBe('family');
    expect(parsed.split).toBe(true);
    expect(parsed.is_optional).toBe(false);
    expect(parsed.sort_order).toBe(0);
  });
});

describe('conditionItemIds & formatCondition', () => {
  it('extracts unique item ids across nested expressions', () => {
    const ids = conditionItemIds({
      and: [
        { item: 'milk' },
        { or: [{ any_item: ['milk', 'cheese'] }, { not: { all_items: ['bread', 'butter'] } }] }
      ]
    });
    expect(ids.sort()).toEqual(['bread', 'butter', 'cheese', 'milk']);
  });

  it('formats item conditions with display names and id fallback', () => {
    const itemNames = new Map([['milk', 'Milk']]);
    expect(formatCondition({ item: 'milk' }, undefined, itemNames)).toBe(
      strings.condition.item.replace('{name}', 'Milk')
    );
    expect(formatCondition({ any_item: ['milk', 'cheese'] }, undefined, itemNames)).toBe(
      strings.condition.any_item.replace('{names}', 'Milk, cheese')
    );
    expect(formatCondition({ all_items: ['milk', 'cheese'] }, undefined, itemNames)).toBe(
      strings.condition.all_items.replace('{names}', 'Milk, cheese')
    );
  });
});

describe('findItemConditionCycle & topological generation', () => {
  it('detects self-loops and multi-node cycles', () => {
    expect(findItemConditionCycle([mkItem('a', { item: 'a' })])).toEqual(['a', 'a']);
    expect(
      findItemConditionCycle([mkItem('a', { item: 'b' }), mkItem('b', { item: 'a' })])
    ).toEqual(['a', 'b', 'a']);
    expect(
      findItemConditionCycle([
        mkItem('a', { item: 'b' }),
        mkItem('b', { item: 'c' }),
        mkItem('c', true)
      ])
    ).toBeNull();
  });

  it('evaluates dependent items in topological order even when listed before their dependency', () => {
    const items = [
      mkItem('ice_pack', { item: 'cooler' }),
      mkItem('cooler', { item: 'milk' }),
      mkItem('milk', 'env_a'),
      mkItem('no_milk_alt', { not: { item: 'milk' } })
    ];

    const withEnv = generate({
      items,
      parameters: params,
      userParams: ['accom_a', 'env_a'],
      startISO: '2026-06-01',
      endISO: '2026-06-02'
    });
    expect(withEnv.items.map((i) => i.itemId).sort()).toEqual(['cooler', 'ice_pack', 'milk']);
    expect(withEnv.presentItems.has('milk')).toBe(true);
    expect(withEnv.presentItems.has('ice_pack')).toBe(true);

    const withoutEnv = generate({
      items,
      parameters: params,
      userParams: ['accom_a'],
      startISO: '2026-06-01',
      endISO: '2026-06-02'
    });
    expect(withoutEnv.items.map((i) => i.itemId)).toEqual(['no_milk_alt']);
  });

  it('respects extraPresentItems and dismissedKeys during generation', () => {
    const items = [mkItem('milk', true), mkItem('cooler', { item: 'milk' })];
    const dismissed = generate({
      items,
      parameters: params,
      userParams: ['accom_a'],
      startISO: '2026-06-01',
      endISO: '2026-06-02',
      dismissedKeys: new Set(['milk|'])
    });
    expect(dismissed.presentItems.has('milk')).toBe(false);
    expect(dismissed.items.map((i) => i.itemId)).toEqual(['milk']);

    const manual = generate({
      items: [mkItem('cooler', { item: 'milk' })],
      parameters: params,
      userParams: ['accom_a'],
      startISO: '2026-06-01',
      endISO: '2026-06-02',
      extraPresentItems: new Set(['milk'])
    });
    expect(manual.items.map((i) => i.itemId)).toEqual(['cooler']);
  });
});

describe('generateTodos', () => {
  it('evaluates parameter, traveler, and item-existence conditions', () => {
    const todos = [
      mkTodo('lock_house', true),
      mkTodo('take_milk', { item: 'milk' }),
      mkTodo('charge_watch', 'env_a', { per: 'adult', split: true })
    ];
    const res = generateTodos({
      todos,
      parameters: params,
      userParams: ['accom_a', 'env_a'],
      startISO: '2026-06-01',
      endISO: '2026-06-02',
      travelers: [
        { id: 'alice', kind: 'adult' },
        { id: 'bob', kind: 'adult' },
        { id: 'baby', kind: 'baby' }
      ],
      presentItems: new Set(['milk'])
    });
    expect(res.todos.map((t) => `${t.todoId}|${t.personId}`).sort()).toEqual([
      'charge_watch|alice',
      'charge_watch|bob',
      'lock_house|',
      'take_milk|'
    ]);
  });
});

describe('mergeTodosIntoTrip', () => {
  it('adds new, preserves manual, links free-text, skips dismissed, and marks removals', () => {
    const diff = mergeTodosIntoTrip(
      [
        { todoId: 'keep_auto', personId: '', isManual: false, isChecked: false },
        { todoId: 'drop_auto', personId: '', isManual: false, isChecked: true },
        { todoId: 'manual_one', personId: '', isManual: true, isChecked: false }
      ],
      [
        { todoId: 'keep_auto', personId: '', ruleSnapshot: { include_when: true } },
        { todoId: 'new_one', personId: '', ruleSnapshot: { include_when: true } },
        { todoId: 'dismissed_one', personId: '', ruleSnapshot: { include_when: true } },
        { todoId: 'manual_one', personId: '', ruleSnapshot: { include_when: true } },
        { todoId: 'linked_one', personId: '', ruleSnapshot: { include_when: true } }
      ],
      {
        dismissed: new Set(['dismissed_one|']),
        freeText: [{ rowId: 99, name: '  Take Milk  ' }],
        catalogNames: new Map([['linked_one', 'take milk']])
      }
    );

    expect(diff.added.map((a) => a.todoId)).toEqual(['new_one']);
    expect(diff.updated.map((u) => u.todoId)).toEqual(['keep_auto']);
    expect(diff.linked).toEqual([{ rowId: 99, todoId: 'linked_one' }]);
    expect(diff.toBeRemoved.map((r) => r.todoId)).toEqual(['drop_auto']);
  });
});
