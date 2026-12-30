import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render, screen, cleanup, fireEvent } from '@testing-library/svelte';
import TodoSection from '../../src/lib/components/TodoSection.svelte';
import TodoRow from '../../src/lib/components/TodoRow.svelte';
import RegenDiffModal from '../../src/lib/components/RegenDiffModal.svelte';
import strings from '../../src/lib/strings.js';

afterEach(cleanup);

const children = createRawSnippet(() => ({ render: () => '<div>todo-child</div>' }));

describe('TodoSection', () => {
  it('toggles collapse/expand, shows done/total, and fires check-all and add', async () => {
    const onToggleExpand = vi.fn();
    const onCheckAll = vi.fn();
    const onAdd = vi.fn();

    render(TodoSection, {
      props: { count: 3, done: 1, expanded: true, onToggleExpand, onCheckAll, onAdd, children }
    });

    expect(screen.getByText(strings.todos.section_title)).toBeInTheDocument();
    expect(screen.getByText('1/3')).toBeInTheDocument();
    expect(screen.getByText('todo-child')).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: strings.todos.collapse }));
    expect(onToggleExpand).toHaveBeenCalledOnce();

    await fireEvent.click(
      screen.getByRole('button', {
        name: strings.packing_list.check_group.replace('{name}', strings.todos.section_title)
      })
    );
    expect(onCheckAll).toHaveBeenCalledOnce();

    await fireEvent.click(screen.getByRole('button', { name: strings.todos.add_button }));
    expect(onAdd).toHaveBeenCalledOnce();
  });

  it('hides body when collapsed', () => {
    render(TodoSection, {
      props: {
        count: 2,
        done: 0,
        expanded: false,
        onToggleExpand: vi.fn(),
        onAdd: vi.fn(),
        children
      }
    });
    expect(screen.queryByText('todo-child')).not.toBeInTheDocument();
  });
});

describe('TodoRow', () => {
  it('renders todo without stepper and fires toggleCheck and openMenu', async () => {
    const onToggleCheck = vi.fn();
    const onOpenMenu = vi.fn();

    render(TodoRow, {
      props: {
        todo: {
          row_id: 1,
          todo_id: 'take_milk',
          person_id: null,
          person_name: null,
          display_name: 'Take milk from fridge',
          category: 'last_minute',
          is_optional: false,
          is_checked: false,
          is_manual: false,
          notes: 'bottom shelf',
          sort_order: 0
        },
        onToggleCheck,
        onOpenMenu
      }
    });

    const cb = screen.getByRole('checkbox');
    expect(cb).toHaveAttribute('aria-checked', 'false');
    await fireEvent.click(cb);
    expect(onToggleCheck).toHaveBeenCalledOnce();

    await fireEvent.click(screen.getByRole('button', { name: strings.a11y_row.row_menu }));
    expect(onOpenMenu).toHaveBeenCalledOnce();
  });
});

describe('RegenDiffModal — todos support', () => {
  it('displays orphaned todos and returns todo decisions on confirm', async () => {
    const onConfirm = vi.fn();
    render(RegenDiffModal, {
      props: {
        open: true,
        added: [],
        updated: [],
        toBeRemoved: [],
        addedTodos: [{ todo_id: 't_new', display_name: 'New task' }],
        toBeRemovedTodos: [
          { row_id: 7, todo_id: 't_old', display_name: 'Old task', is_checked: false }
        ],
        onConfirm,
        onCancel: vi.fn()
      }
    });

    expect(screen.getByText('New task')).toBeInTheDocument();
    expect(screen.getByText('Old task')).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: strings.regen.confirm }));
    expect(onConfirm).toHaveBeenCalledWith({
      remove: [],
      keep: [],
      pack: [],
      todos: {
        remove: [{ row_id: 7, todo_id: 't_old', display_name: 'Old task', is_checked: false }],
        keep: [],
        done: []
      }
    });
  });
});
