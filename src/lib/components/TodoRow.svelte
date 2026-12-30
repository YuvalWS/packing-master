<script lang="ts">
  import { Check, MoreHorizontal, StickyNote } from '@lucide/svelte';
  import type { EnrichedTodo } from '$lib/client/api.js';
  import strings from '$lib/strings.js';

  interface Props {
    todo: EnrichedTodo;
    personColor?: number;
    onToggleCheck: () => void;
    onOpenMenu?: () => void;
  }

  let { todo, personColor, onToggleCheck, onOpenMenu }: Props = $props();

  const checkLabel = $derived(
    strings.a11y_row.toggle_check.replace(
      '{name}',
      todo.person_name ? `${todo.display_name} (${todo.person_name})` : todo.display_name
    )
  );
</script>

<div class="row" class:checked={todo.is_checked} class:optional={todo.is_optional}>
  <button
    type="button"
    class="checkbox"
    class:dashed={todo.is_optional}
    role="checkbox"
    aria-checked={todo.is_checked}
    aria-label={checkLabel}
    onclick={onToggleCheck}
  >
    {#if todo.is_checked}
      <Check size={18} />
    {/if}
  </button>

  <div class="body">
    <div class="name-line">
      <span class="name">{todo.display_name}</span>
      {#if todo.person_name}
        <span class="tag tag-person" data-person-color={personColor}>{todo.person_name}</span>
      {/if}
      {#if todo.is_optional}
        <span class="tag tag-optional">{strings.packing_list.optional_tag}</span>
      {/if}
      {#if todo.is_manual}
        <span class="tag tag-manual">{strings.packing_list.manual_tag}</span>
      {/if}
      {#if todo.notes}
        <span class="note-dot" title={strings.a11y_row.has_note} aria-label={strings.a11y_row.has_note}>
          <StickyNote size={14} />
        </span>
      {/if}
    </div>
  </div>

  {#if onOpenMenu}
    <div class="actions">
      <button
        type="button"
        class="menu-btn"
        aria-label={strings.a11y_row.row_menu}
        onclick={onOpenMenu}
      >
        <MoreHorizontal size={18} />
      </button>
    </div>
  {/if}
</div>

<style>
  .row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    background: var(--color-surface);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
  }

  .row.checked {
    background: var(--color-success-soft);
    border-color: transparent;
  }

  .row.checked .name {
    text-decoration: line-through;
    color: var(--color-text-muted);
  }

  .checkbox {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: var(--radius-sm);
    border: 2px solid var(--color-border);
    background: var(--color-surface);
    color: var(--color-primary);
    cursor: pointer;
    flex-shrink: 0;
  }

  .checkbox.dashed {
    border-style: dashed;
  }

  .row.checked .checkbox {
    border-color: var(--color-success);
    background: var(--color-success);
    color: white;
  }

  .body {
    flex: 1;
    min-width: 0;
  }

  .name-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .name {
    font-size: var(--fs-row);
    word-break: break-word;
  }

  .tag {
    font-size: 12px;
    padding: 2px 8px;
    border-radius: var(--radius-pill);
    font-weight: 500;
  }

  .tag-optional {
    background: var(--color-bg);
    color: var(--color-text-muted);
    border: 1px dashed var(--color-border);
  }

  .tag-manual {
    background: var(--color-primary-soft);
    color: var(--color-primary);
  }

  .tag-person {
    background: var(--person-0-bg);
    color: var(--person-0-fg);
  }
  .tag-person[data-person-color='1'] { background: var(--person-1-bg); color: var(--person-1-fg); }
  .tag-person[data-person-color='2'] { background: var(--person-2-bg); color: var(--person-2-fg); }
  .tag-person[data-person-color='3'] { background: var(--person-3-bg); color: var(--person-3-fg); }
  .tag-person[data-person-color='4'] { background: var(--person-4-bg); color: var(--person-4-fg); }
  .tag-person[data-person-color='5'] { background: var(--person-5-bg); color: var(--person-5-fg); }
  .tag-person[data-person-color='6'] { background: var(--person-6-bg); color: var(--person-6-fg); }
  .tag-person[data-person-color='7'] { background: var(--person-7-bg); color: var(--person-7-fg); }

  .note-dot {
    color: var(--color-text-muted);
    display: inline-flex;
    align-items: center;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    flex-shrink: 0;
  }

  .menu-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: var(--radius-md);
    color: var(--color-text-muted);
    cursor: pointer;
  }

  .menu-btn:hover {
    background: var(--color-primary-soft);
    color: var(--color-primary);
  }
</style>
