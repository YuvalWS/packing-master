<script lang="ts">
  import BottomSheet from './BottomSheet.svelte';
  import type { Todo } from '$lib/client/api.js';
  import { makeApi, ClientApiError } from '$lib/client/api.js';
  import strings from '$lib/strings.js';

  interface Props {
    open: boolean;
    tripId: number;
    existingTodoIds: Set<string>;
    onAdded: () => void;
    onClose: () => void;
    onError: (msg: string) => void;
  }

  let { open, tripId, existingTodoIds, onAdded, onClose, onError }: Props = $props();

  let tab = $state<'catalog' | 'free_text'>('catalog');
  let catalog = $state<Todo[]>([]);
  let catalogLoaded = $state(false);
  let search = $state('');
  let freeText = $state('');
  let submitting = $state(false);

  $effect(() => {
    if (open && !catalogLoaded) {
      void loadCatalog();
    }
    if (!open) {
      search = '';
      freeText = '';
      tab = 'catalog';
    }
  });

  async function loadCatalog() {
    const api = makeApi();
    const res = await api.listTodos();
    catalog = res.todos;
    catalogLoaded = true;
    if (res.todos.length === 0) tab = 'free_text';
  }

  const filtered = $derived.by(() => {
    const q = search.trim().toLowerCase();
    return catalog
      .filter((t) => !existingTodoIds.has(t.id))
      .filter((t) => !q || t.display_name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q))
      .slice(0, 40);
  });

  async function addCatalog(todo: Todo) {
    submitting = true;
    try {
      const api = makeApi();
      await api.addCatalogTodo(tripId, { todo_id: todo.id });
      onAdded();
    } catch (err) {
      if (err instanceof ClientApiError && err.status === 409) {
        onError(strings.todos.already_in_trip);
      } else {
        onError(strings.manual_add.add_failed);
      }
    } finally {
      submitting = false;
    }
  }

  async function addFreeText() {
    const name = freeText.trim();
    if (!name) {
      onError(strings.todos.free_text_empty);
      return;
    }
    submitting = true;
    try {
      const api = makeApi();
      await api.addFreeTextTodo(tripId, { display_name: name });
      onAdded();
    } catch {
      onError(strings.manual_add.add_failed);
    } finally {
      submitting = false;
    }
  }
</script>

<BottomSheet {open} title={strings.todos.add_title} {onClose}>
  <div class="tabs" role="tablist">
    <button
      type="button"
      role="tab"
      aria-selected={tab === 'catalog'}
      class:active={tab === 'catalog'}
      onclick={() => (tab = 'catalog')}
    >
      {strings.todos.tab_catalog}
    </button>
    <button
      type="button"
      role="tab"
      aria-selected={tab === 'free_text'}
      class:active={tab === 'free_text'}
      onclick={() => (tab = 'free_text')}
    >
      {strings.todos.tab_free_text}
    </button>
  </div>

  {#if tab === 'catalog'}
    <input
      type="search"
      class="input"
      placeholder={strings.todos.search_placeholder}
      bind:value={search}
      aria-label={strings.todos.search_placeholder}
    />
    {#if filtered.length === 0}
      <p class="empty">{strings.todos.no_results}</p>
    {:else}
      <ul class="results">
        {#each filtered as todo (todo.id)}
          <li>
            <button type="button" class="result" onclick={() => addCatalog(todo)} disabled={submitting}>
              <span class="result-name">{todo.display_name}</span>
              {#if todo.category}
                <span class="result-category">{todo.category}</span>
              {/if}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  {:else}
    <form
      class="free-form"
      onsubmit={(e) => {
        e.preventDefault();
        addFreeText();
      }}
    >
      <label class="field">
        <span>{strings.todos.free_text_placeholder}</span>
        <input type="text" class="input" bind:value={freeText} required />
      </label>
      <button type="submit" class="submit" disabled={submitting}>
        {submitting ? strings.common.loading : strings.manual_add.submit}
      </button>
    </form>
  {/if}
</BottomSheet>

<style>
  .tabs {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--space-1);
    padding: var(--space-1);
    background: var(--color-bg);
    border-radius: var(--radius-md);
    margin-block-end: var(--space-4);
  }

  .tabs button {
    padding: var(--space-2);
    border-radius: var(--radius-sm);
    color: var(--color-text-muted);
    font-weight: 500;
    cursor: pointer;
  }

  .tabs button.active {
    background: var(--color-surface);
    color: var(--color-primary);
    box-shadow: var(--shadow-sm);
  }

  .input {
    width: 100%;
    padding: var(--space-3);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    font-size: var(--fs-body);
    background: var(--color-surface);
  }

  .input:focus {
    outline: none;
    border-color: var(--color-primary);
  }

  .results {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin-block-start: var(--space-3);
    max-height: 45vh;
    overflow-y: auto;
  }

  .result {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: var(--space-3);
    border-radius: var(--radius-md);
    text-align: start;
    cursor: pointer;
  }

  .result:hover {
    background: var(--color-primary-soft);
  }

  .result-name {
    font-size: var(--fs-row);
  }

  .result-category {
    font-size: var(--fs-meta);
    color: var(--color-text-muted);
  }

  .empty {
    text-align: center;
    color: var(--color-text-muted);
    padding: var(--space-5);
  }

  .free-form {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .field span {
    font-size: var(--fs-meta);
    color: var(--color-text-muted);
  }

  .submit {
    padding: var(--space-3) var(--space-5);
    border-radius: var(--radius-pill);
    background: var(--color-primary);
    color: white;
    font-weight: 700;
    cursor: pointer;
  }

  .submit:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
