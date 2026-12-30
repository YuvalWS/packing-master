<script lang="ts">
  import type { PageData } from './$types.js';
  import type { Todo } from '$lib/client/api.js';
  import EmptyState from '$lib/components/EmptyState.svelte';
  import { formatScope } from '$lib/util/format-scope.js';
  import { formatCondition } from '$lib/util/format-condition.js';
  import { conditionParamIds } from '$lib/util/condition-params.js';
  import strings from '$lib/strings.js';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();

  let search = $state('');
  let categoryFilter = $state('');
  let parameterFilter = $state('');

  const categories = $derived(
    [...new Set(data.todos.map((t) => t.category).filter((c): c is string => !!c))].sort()
  );

  const filtered = $derived.by(() => {
    const q = search.trim().toLowerCase();
    return data.todos.filter((t) => {
      if (q && !t.display_name.toLowerCase().includes(q) && !t.id.toLowerCase().includes(q)) {
        return false;
      }
      if (categoryFilter && t.category !== categoryFilter) return false;
      if (parameterFilter && !conditionParamIds(t.include_when).includes(parameterFilter)) {
        return false;
      }
      return true;
    });
  });

  const grouped = $derived.by(() => {
    const map = new Map<string, Todo[]>();
    for (const td of filtered) {
      const key = td.category ?? '__';
      const list = map.get(key) ?? [];
      list.push(td);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.sort_order - b.sort_order || a.display_name.localeCompare(b.display_name));
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  });
</script>

<section class="screen">
  <h2 class="title">
    {strings.todos.section_title}
    <span class="count ltr-number">({filtered.length})</span>
  </h2>

  <input
    type="search"
    class="search"
    placeholder={strings.todos_catalog.search_placeholder}
    bind:value={search}
    aria-label={strings.todos_catalog.search_placeholder}
  />

  <div class="filters">
    <label class="filter">
      <span>{strings.items_catalog.filter_category}</span>
      <select bind:value={categoryFilter}>
        <option value="">{strings.items_catalog.filter_all}</option>
        {#each categories as c (c)}
          <option value={c}>{c}</option>
        {/each}
      </select>
    </label>
    <label class="filter">
      <span>{strings.items_catalog.filter_parameter}</span>
      <select bind:value={parameterFilter}>
        <option value="">{strings.items_catalog.filter_all}</option>
        {#each data.parameters.filter((p) => !p.is_derived) as p (p.id)}
          <option value={p.id}>{p.display_name}</option>
        {/each}
      </select>
    </label>
  </div>

  {#if filtered.length === 0}
    <EmptyState title={strings.todos_catalog.no_results} />
  {:else}
    <div class="groups">
      {#each grouped as [category, todos] (category)}
        <section class="group">
          <h3>{category === '__' ? strings.packing_list.category_uncategorized : category}</h3>
          <ul>
            {#each todos as todo (todo.id)}
              <li>
                <a class="item" href="/todos/{todo.id}">
                  <span class="row-head">
                    <span class="name">{todo.display_name}</span>
                    <span class="id ltr-number">{todo.id}</span>
                  </span>
                  <span class="meta">{formatScope(todo, data.names)}</span>
                  <span class="meta">{formatCondition(todo.include_when, data.names, data.itemNames)}</span>
                </a>
              </li>
            {/each}
          </ul>
        </section>
      {/each}
    </div>
  {/if}
</section>

<style>
  .screen {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding-block-start: var(--space-3);
  }

  .title {
    font-size: var(--fs-title);
    font-weight: 700;
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
  }

  .count {
    font-size: var(--fs-body);
    font-weight: 400;
    color: var(--color-text-muted);
  }

  .search {
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    font-size: var(--fs-body);
  }

  .search:focus {
    outline: none;
    border-color: var(--color-primary);
  }

  .filters {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }

  .filter {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    font-size: var(--fs-meta);
    color: var(--color-text-muted);
  }

  .filter select {
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    background: var(--color-surface);
    color: var(--color-text);
    font-size: var(--fs-body);
  }

  .groups {
    display: flex;
    flex-direction: column;
    gap: var(--space-5);
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  h3 {
    font-size: var(--fs-meta);
    font-weight: 700;
    text-transform: uppercase;
    color: var(--color-text-muted);
    padding-inline: var(--space-2);
  }

  ul {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .item {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-3) var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    color: var(--color-text);
  }

  .item:hover {
    border-color: var(--color-primary);
    text-decoration: none;
  }

  .row-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--space-2);
  }

  .name {
    font-size: var(--fs-row);
    font-weight: 500;
  }

  .id {
    font-size: var(--fs-meta);
    color: var(--color-text-muted);
  }

  .meta {
    font-size: var(--fs-meta);
    color: var(--color-text-muted);
  }
</style>
