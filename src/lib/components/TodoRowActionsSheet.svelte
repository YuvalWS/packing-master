<script lang="ts">
  import { StickyNote, Trash2 } from '@lucide/svelte';
  import BottomSheet from './BottomSheet.svelte';
  import type { EnrichedTodo } from '$lib/client/api.js';
  import strings from '$lib/strings.js';

  interface Props {
    todo: EnrichedTodo | null;
    onSaveNote: (todo: EnrichedTodo, notes: string | null) => Promise<void>;
    onDelete: (todo: EnrichedTodo) => Promise<void>;
    onClose: () => void;
  }

  let { todo, onSaveNote, onDelete, onClose }: Props = $props();

  type View = 'menu' | 'note';
  let view = $state<View>('menu');
  let noteDraft = $state('');
  let busy = $state(false);

  $effect(() => {
    if (todo) {
      view = 'menu';
      noteDraft = todo.notes ?? '';
    }
  });

  async function run(action: () => Promise<void>) {
    busy = true;
    try {
      await action();
    } finally {
      busy = false;
    }
  }

  function saveNote() {
    if (!todo) return;
    const t = todo;
    const trimmed = noteDraft.trim();
    run(() => onSaveNote(t, trimmed === '' ? null : trimmed));
  }

  function confirmDelete() {
    if (!todo) return;
    const t = todo;
    run(() => onDelete(t));
  }
</script>

<BottomSheet
  open={todo !== null}
  title={view === 'note' ? strings.row_menu.note : todo?.display_name ?? strings.row_menu.title}
  {onClose}
>
  {#if todo}
    {#if view === 'menu'}
      <ul class="menu">
        <li>
          <button type="button" class="menu-item" onclick={() => (view = 'note')}>
            <StickyNote size={20} />
            <span>{strings.row_menu.note}</span>
          </button>
        </li>
        <li>
          <button type="button" class="menu-item danger" disabled={busy} onclick={confirmDelete}>
            <Trash2 size={20} />
            <span>{strings.row_menu.delete}</span>
          </button>
        </li>
      </ul>
    {:else}
      <form
        class="note-form"
        onsubmit={(e) => {
          e.preventDefault();
          saveNote();
        }}
      >
        <textarea
          rows="4"
          class="note-input"
          placeholder={strings.todos.note_placeholder}
          bind:value={noteDraft}
        ></textarea>
        <div class="sheet-actions">
          <button type="button" class="ghost" onclick={() => (view = 'menu')}>
            {strings.common.back}
          </button>
          <button type="submit" class="primary" disabled={busy}>
            {strings.common.save}
          </button>
        </div>
      </form>
    {/if}
  {/if}
</BottomSheet>

<style>
  .menu {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .menu-item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    font-size: var(--fs-row);
    color: var(--color-text);
    cursor: pointer;
    text-align: start;
  }

  .menu-item:hover {
    background: var(--color-bg);
  }

  .menu-item.danger {
    color: var(--color-danger);
  }

  .menu-item.danger:hover {
    background: var(--color-danger-soft);
  }

  .note-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .note-input {
    width: 100%;
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font-size: var(--fs-body);
    font-family: inherit;
    resize: vertical;
  }

  .note-input:focus {
    outline: none;
    border-color: var(--color-primary);
  }

  .sheet-actions {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-2);
  }

  .ghost {
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-pill);
    color: var(--color-text-muted);
    cursor: pointer;
  }

  .ghost:hover {
    background: var(--color-bg);
  }

  .primary {
    padding: var(--space-2) var(--space-5);
    border-radius: var(--radius-pill);
    background: var(--color-primary);
    color: white;
    font-weight: 700;
    cursor: pointer;
  }

  .primary:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
