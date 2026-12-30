<script lang="ts">
  import type { Snippet } from 'svelte';
  import { CheckCheck, ChevronDown, ListChecks, Plus } from '@lucide/svelte';
  import strings from '$lib/strings.js';

  interface Props {
    count: number;
    done: number;
    expanded: boolean;
    onToggleExpand: () => void;
    onCheckAll?: () => void;
    onAdd: () => void;
    children?: Snippet;
  }

  let { count, done, expanded, onToggleExpand, onCheckAll, onAdd, children }: Props = $props();

  const allDone = $derived(count > 0 && done >= count);
</script>

<section class="todo-section" class:complete={allDone} aria-label={strings.todos.section_title}>
  <header class="head">
    <button
      type="button"
      class="toggle"
      aria-expanded={expanded}
      aria-label={expanded ? strings.todos.collapse : strings.todos.expand}
      onclick={onToggleExpand}
    >
      <span class="icon" aria-hidden="true"><ListChecks size={18} /></span>
      <h3>{strings.todos.section_title}</h3>
      {#if count > 0}
        <span
          class="count ltr-number"
          class:complete={allDone}
          aria-label={strings.packing_list.group_progress
            .replace('{done}', String(done))
            .replace('{total}', String(count))}
        >
          {done}/{count}
        </span>
      {/if}
      <span class="chevron" class:expanded aria-hidden="true">
        <ChevronDown size={18} />
      </span>
    </button>
    <div class="meta">
      {#if onCheckAll && count > 0}
        <button
          type="button"
          class="icon-btn"
          class:complete={allDone}
          aria-pressed={allDone}
          aria-label={(allDone ? strings.packing_list.uncheck_group : strings.packing_list.check_group).replace(
            '{name}',
            strings.todos.section_title
          )}
          onclick={onCheckAll}
        >
          <CheckCheck size={18} />
        </button>
      {/if}
      <button
        type="button"
        class="icon-btn add-btn"
        aria-label={strings.todos.add_button}
        onclick={onAdd}
      >
        <Plus size={18} />
      </button>
    </div>
  </header>

  {#if expanded}
    <div class="body">
      {#if count === 0}
        <p class="empty">{strings.todos.empty}</p>
      {:else if children}
        <div class="rows">
          {@render children()}
        </div>
      {/if}
    </div>
  {/if}
</section>

<style>
  .todo-section {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-3);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-inline-start: 4px solid var(--color-warning);
    border-radius: var(--radius-md);
    margin-block-end: var(--space-5);
  }

  .todo-section.complete {
    border-inline-start-color: var(--color-success);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .toggle {
    flex: 1;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    text-align: start;
    cursor: pointer;
    padding: var(--space-1);
    border-radius: var(--radius-sm);
    color: var(--color-text);
  }

  .toggle:hover {
    background: var(--color-bg);
  }

  .icon {
    display: inline-flex;
    color: var(--color-warning);
  }

  .todo-section.complete .icon {
    color: var(--color-success);
  }

  h3 {
    font-size: var(--fs-body);
    font-weight: 700;
  }

  .count {
    font-size: var(--fs-meta);
    color: var(--color-text-muted);
    font-variant-numeric: tabular-nums;
  }

  .count.complete {
    color: var(--color-success);
    font-weight: 700;
  }

  .chevron {
    display: inline-flex;
    color: var(--color-text-muted);
    margin-inline-start: auto;
    transition: transform 0.15s ease;
  }

  .chevron.expanded {
    transform: rotate(180deg);
  }

  .meta {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    flex-shrink: 0;
  }

  .icon-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: var(--radius-md);
    color: var(--color-text-muted);
    cursor: pointer;
  }

  .icon-btn:hover {
    background: var(--color-primary-soft);
    color: var(--color-primary);
  }

  .icon-btn.complete {
    color: var(--color-primary);
  }

  .body {
    padding-block-start: var(--space-1);
  }

  .rows {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .empty {
    font-size: var(--fs-meta);
    color: var(--color-text-muted);
    padding: var(--space-2);
  }
</style>
