import type { Condition } from '$lib/schemas/condition.js';

/* Collects every parameter id a condition references, for catalog
   filtering. eq/gte address context paths and includes_shabbat is
   date-derived, so none of those contribute ids. */
export function conditionParamIds(cond: Condition): string[] {
  const out = new Set<string>();
  collect(cond, out);
  return [...out];
}

function collect(cond: Condition, out: Set<string>): void {
  if (cond === true) return;
  if (typeof cond === 'string') {
    out.add(cond);
    return;
  }
  if ('and' in cond) {
    for (const c of cond.and) collect(c, out);
    return;
  }
  if ('or' in cond) {
    for (const c of cond.or) collect(c, out);
    return;
  }
  if ('not' in cond) {
    collect(cond.not, out);
    return;
  }
  if ('any_param' in cond) {
    for (const id of cond.any_param) out.add(id);
    return;
  }
  if ('all_params' in cond) {
    for (const id of cond.all_params) out.add(id);
    return;
  }
}

/** Every person id a condition references through {person: id}. */
export function conditionPersonIds(cond: Condition): string[] {
  const out = new Set<string>();
  const walk = (c: Condition): void => {
    if (c === true || typeof c === 'string') return;
    if ('and' in c) c.and.forEach(walk);
    else if ('or' in c) c.or.forEach(walk);
    else if ('not' in c) walk(c.not);
    else if ('person' in c) out.add(c.person);
  };
  walk(cond);
  return [...out];
}

/** Every catalog item id a condition references through item / any_item / all_items (DESIGN.md 17.1). */
export function conditionItemIds(cond: Condition): string[] {
  const out = new Set<string>();
  const walk = (c: Condition): void => {
    if (c === true || typeof c === 'string') return;
    if ('and' in c) c.and.forEach(walk);
    else if ('or' in c) c.or.forEach(walk);
    else if ('not' in c) walk(c.not);
    else if ('item' in c) out.add(c.item);
    else if ('any_item' in c) c.any_item.forEach((id) => out.add(id));
    else if ('all_items' in c) c.all_items.forEach((id) => out.add(id));
  };
  walk(cond);
  return [...out];
}
