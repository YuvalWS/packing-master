<script lang="ts">
  import type { PageData } from './$types.js';
  import { ChevronLeft } from '@lucide/svelte';
  import { formatCondition } from '$lib/util/format-condition.js';
  import { formatScope } from '$lib/util/format-scope.js';
  import strings from '$lib/strings.js';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();

  const todo = $derived(data.todo);
</script>

<a class="back" href="/todos">
  <ChevronLeft size={18} />
  <span>{strings.todos_catalog.back_to_list}</span>
</a>

<header class="head">
  <h2>{todo.display_name}</h2>
  <span class="id ltr-number">{todo.id}</span>
</header>

<dl class="fields">
  <div class="field">
    <dt>{strings.items_catalog.field_category}</dt>
    <dd>{todo.category ?? '—'}</dd>
  </div>
  <div class="field">
    <dt>{strings.items_catalog.field_optional}</dt>
    <dd>{todo.is_optional ? strings.items_catalog.yes : strings.items_catalog.no}</dd>
  </div>
  <div class="field">
    <dt>{strings.items_catalog.field_scope}</dt>
    <dd>{formatScope(todo, data.names)}</dd>
  </div>
  <div class="field">
    <dt>{strings.todos_catalog.field_sort_order}</dt>
    <dd class="ltr-number">{todo.sort_order}</dd>
  </div>
  <div class="field wide">
    <dt>{strings.items_catalog.field_condition}</dt>
    <dd>{formatCondition(todo.include_when, data.names, data.itemNames)}</dd>
  </div>
  {#if todo.notes}
    <div class="field wide">
      <dt>{strings.items_catalog.field_notes}</dt>
      <dd>{todo.notes}</dd>
    </div>
  {/if}
</dl>

<style>
  .back {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    color: var(--color-text-muted);
    font-size: var(--fs-meta);
    padding-block-end: var(--space-3);
  }

  :global(html[dir='rtl']) .back :global(svg) {
    transform: scaleX(-1);
  }

  .head {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding-block: var(--space-2);
    border-block-end: 1px solid var(--color-border);
    margin-block-end: var(--space-4);
  }

  h2 {
    font-size: var(--fs-title);
    font-weight: 700;
  }

  .id {
    color: var(--color-text-muted);
    font-size: var(--fs-meta);
  }

  .fields {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-3);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    padding: var(--space-3);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
  }

  .field.wide {
    grid-column: 1 / -1;
  }

  dt {
    font-size: var(--fs-meta);
    color: var(--color-text-muted);
  }

  dd {
    font-size: var(--fs-body);
  }
</style>
