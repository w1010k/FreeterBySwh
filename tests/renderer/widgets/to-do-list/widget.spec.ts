/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings } from '@/widgets/to-do-list/settings';
import widgetType from '@/widgets/to-do-list'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { fixtureSettings } from '@tests/widgets/to-do-list/fixtures';
import { SetupWidgetSutOptional, setupWidgetSut } from '@tests/widgets/setupSut'
import { ToDoListState } from '@/widgets/to-do-list/state';
import { resetTodoListStore } from '@/widgets/to-do-list/todoStore';
import { WidgetEnv } from '@/widgets/appModules';

jest.useFakeTimers();

beforeEach(() => {
  resetTodoListStore();
});

function setupToDoListWidgetSut(settings: Settings, optional?: SetupWidgetSutOptional) {
  return setupWidgetSut(widgetType, settings, optional);
}


describe('To-Do List Widget', () => {
  it('exposes an AI api that edits through the widget\'s own save path, and clears it on unmount', async () => {
    const exposeApi = jest.fn();
    const setJson = jest.fn();
    const testState: ToDoListState = { items: [{ id: 1, isDone: false, text: 'Task 1' }], nextItemId: 2 };
    const { comp } = setupToDoListWidgetSut(fixtureSettings({}), {
      mockWidgetApi: { exposeApi, dataStorage: { getJson: jest.fn().mockResolvedValue(testState), setJson } }
    });
    await screen.findByText('Task 1');
    const api = exposeApi.mock.calls.at(-1)?.[0] as { todo: { get(): ToDoListState; set(s: ToDoListState): void } };
    expect(api.todo.get()).toEqual(testState);
    act(() => api.todo.set({ items: [...testState.items, { id: 2, isDone: false, text: 'From AI' }], nextItemId: 3 }));
    expect(await screen.findByText('From AI')).toBeInTheDocument();
    act(() => jest.advanceTimersByTime(1000));
    expect(setJson).toHaveBeenLastCalledWith('todo', expect.objectContaining({ nextItemId: 3 }));
    comp.unmount();
    expect(exposeApi).toHaveBeenLastCalledWith({});
  });

  it('Delete Completed Items keeps an item added while the confirm dialog was open', async () => {
    const exposeApi = jest.fn();
    const setContextMenuFactory = jest.fn();
    const api: { current?: { todo: { set(s: ToDoListState): void } } } = {};
    const confirm = jest.fn(async () => {
      act(() => api.current!.todo.set({ items: [{ id: 1, isDone: true, text: 'Done' }, { id: 2, isDone: false, text: 'Added' }], nextItemId: 3 }));
      return true;
    });
    const testState: ToDoListState = { items: [{ id: 1, isDone: true, text: 'Done' }], nextItemId: 2 };
    setupToDoListWidgetSut(fixtureSettings({}), {
      mockWidgetApi: { exposeApi, setContextMenuFactory, confirm, dataStorage: { getJson: jest.fn().mockResolvedValue(testState), setJson: jest.fn() } }
    });
    await screen.findByText('Done');
    api.current = exposeApi.mock.calls.at(-1)?.[0];
    const items = setContextMenuFactory.mock.calls.at(-1)?.[0]('', {}) as { label?: string; doAction?: () => Promise<void> }[];

    await act(async () => { await items.find(item => item.label === 'Delete Completed Items')!.doAction!(); });

    expect(screen.queryByText('Done')).not.toBeInTheDocument();
    expect(screen.getByText('Added')).toBeInTheDocument();
  });

  it('AI setDone does what the checkbox does, usage log included', async () => {
    const exposeApi = jest.fn();
    const logActivity = jest.fn();
    const testState: ToDoListState = { items: [{ id: 1, isDone: false, text: 'Task 1' }], nextItemId: 2 };
    setupToDoListWidgetSut(fixtureSettings({}), {
      mockWidgetApi: { exposeApi, logActivity, dataStorage: { getJson: jest.fn().mockResolvedValue(testState), setJson: jest.fn() } }
    });
    await screen.findByText('Task 1');
    const api = exposeApi.mock.calls.at(-1)?.[0] as { todo: { setDone(id: number, done: boolean): void } };
    act(() => api.todo.setDone(1, true));
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(logActivity).toHaveBeenCalledWith('todo_done', { text: 'Task 1' });
  });

  it('AI setDone moves the item to the bottom when doneToBottom is on', async () => {
    const exposeApi = jest.fn();
    const testState: ToDoListState = { items: [{ id: 1, isDone: false, text: 'Task 1' }, { id: 2, isDone: false, text: 'Task 2' }], nextItemId: 3 };
    setupToDoListWidgetSut(fixtureSettings({ doneToBottom: true }), {
      mockWidgetApi: { exposeApi, dataStorage: { getJson: jest.fn().mockResolvedValue(testState), setJson: jest.fn() } }
    });
    await screen.findByText('Task 1');
    const api = exposeApi.mock.calls.at(-1)?.[0] as { todo: { setDone(id: number, done: boolean): void } };
    act(() => api.todo.setDone(1, true));
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual([expect.stringContaining('Task 2'), expect.stringContaining('Task 1')]);
  });

  it('AI setDone on an item already in that state changes nothing and logs nothing', async () => {
    const exposeApi = jest.fn();
    const logActivity = jest.fn();
    const setJson = jest.fn();
    const testState: ToDoListState = { items: [{ id: 1, isDone: true, text: 'Task 1' }], nextItemId: 2 };
    setupToDoListWidgetSut(fixtureSettings({}), {
      mockWidgetApi: { exposeApi, logActivity, dataStorage: { getJson: jest.fn().mockResolvedValue(testState), setJson } }
    });
    await screen.findByText('Task 1');
    const api = exposeApi.mock.calls.at(-1)?.[0] as { todo: { setDone(id: number, done: boolean): void } };
    act(() => api.todo.setDone(1, true));
    expect(logActivity).not.toHaveBeenCalled();
    expect(setJson).not.toHaveBeenCalled();
  });

  it('keeps unread data protected after a storage read failure', async () => {
    const setJson = jest.fn();
    setupToDoListWidgetSut(fixtureSettings({}), { mockWidgetApi: { dataStorage: {
      getJson: jest.fn().mockRejectedValue(new Error('EACCES')), setJson
    } } });
    expect(await screen.findByText(/Unable to load to-do list/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(setJson).not.toHaveBeenCalled();
  });

  it('should show the loading status and hide the list on start', async () => {
    setupToDoListWidgetSut(fixtureSettings({}));

    await waitFor(() => {
      expect(screen.getByText('Loading To-Do List...')).toBeInTheDocument();
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
    })
  })

  it('should hide the loading status and show the list after loading data', async () => {
    setupToDoListWidgetSut(fixtureSettings({}));

    await waitFor(() => {
      expect(screen.getByText('Loading To-Do List...')).toBeInTheDocument();
      expect(screen.queryByRole('list')).not.toBeInTheDocument();
    })

    await waitFor(() => {
      expect(screen.queryByText('Loading To-Do List...')).not.toBeInTheDocument();
      expect(screen.getByRole('list')).toBeInTheDocument();
    })
  })

  it('should get the state stored in DataStorage on start', async () => {
    const testState: ToDoListState = {
      items: [
        { id: 1, isDone: false, text: 'Task 1' },
        { id: 2, isDone: true, text: 'Task 2' },
        { id: 3, isDone: false, text: 'Task 3' },
      ],
      nextItemId: 99
    };
    const getJson = jest.fn().mockResolvedValue(testState);
    setupToDoListWidgetSut(fixtureSettings({}), {
      mockWidgetApi: {
        dataStorage: {
          getJson
        }
      }
    });

    await waitFor(() => {
      expect(screen.getByRole('list')).toBeInTheDocument();
    })

    expect(getJson).toHaveBeenCalledWith('todo');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  })

  it('should have an empty list when DataStorage does not have the state data', async () => {
    const getJson = jest.fn().mockResolvedValue(undefined);
    setupToDoListWidgetSut(fixtureSettings({}), {
      mockWidgetApi: {
        dataStorage: {
          getJson
        }
      }
    });

    await waitFor(() => {
      expect(screen.getByRole('list')).toBeInTheDocument();
    })

    expect(getJson).toHaveBeenCalledWith('todo');
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  })

  it('ignores the Enter that ends an IME composition and adds on the next Enter', async () => {
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
    setupToDoListWidgetSut(fixtureSettings({}), {
      mockWidgetApi: { dataStorage: { getJson: jest.fn().mockResolvedValue(undefined) } }
    });
    await waitFor(() => {
      expect(screen.getByRole('list')).toBeInTheDocument();
    })
    const input = screen.getByRole('textbox', { name: 'Add an item' }) as HTMLInputElement;

    fireEvent.change(input, { target: { value: '장보기' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });

    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(input).toHaveValue('장보기');

    fireEvent.keyDown(input, { key: 'Enter' });

    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByText('장보기')).toBeInTheDocument();
  })

  it('moves an item by dragging it onto another one, and marks only the hovered row as the drop area', async () => {
    const setJson = jest.fn();
    setupToDoListWidgetSut(fixtureSettings({ doneToBottom: false }), {
      mockWidgetApi: { dataStorage: { setJson, getJson: jest.fn().mockResolvedValue({
        items: [{ id: 1, isDone: false, text: 'A' }, { id: 2, isDone: false, text: 'B' }, { id: 3, isDone: false, text: 'C' }],
        nextItemId: 4
      }) } }
    });
    await waitFor(() => {
      expect(screen.getAllByRole('listitem')).toHaveLength(3);
    })
    const [rowA, rowB, rowC] = screen.getAllByRole('listitem');

    fireEvent.dragStart(rowA);
    fireEvent.dragEnter(rowC);
    fireEvent.dragOver(rowC, { dataTransfer: { dropEffect: 'none' } });
    expect(rowC.className).toMatch(/is-drop-area/);
    expect(rowB.className).not.toMatch(/is-drop-area/);
    fireEvent.drop(rowC);
    fireEvent.dragEnd(rowA);

    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual(['B', 'C', 'A']);
    act(() => jest.advanceTimersByTime(500));
    expect(setJson).toHaveBeenLastCalledWith('todo', expect.objectContaining({ items: [
      { id: 2, isDone: false, text: 'B' }, { id: 3, isDone: false, text: 'C' }, { id: 1, isDone: false, text: 'A' }
    ] }));
  })

  it('should correctly render list items', async () => {
    const testState: ToDoListState = {
      items: [
        { id: 1, isDone: false, text: 'Task 1' },
        { id: 2, isDone: true, text: 'Task 2' },
        { id: 3, isDone: false, text: 'Task 3' },
      ],
      nextItemId: 99
    };
    const getJson = jest.fn().mockResolvedValue(testState);
    setupToDoListWidgetSut(fixtureSettings({}), {
      mockWidgetApi: {
        dataStorage: {
          getJson
        }
      }
    });

    await waitFor(() => {
      expect(screen.getByRole('list')).toBeInTheDocument();
    })

    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByRole('checkbox', { name: 'Task 1' })).not.toBeChecked();
    expect(within(items[1]).getByRole('checkbox', { name: 'Task 2' })).toBeChecked();
    expect(within(items[2]).getByRole('checkbox', { name: 'Task 3' })).not.toBeChecked();
  })

  it('should move completed tasks to bottom, when doneToBottom=true', async () => {
    const testState: ToDoListState = {
      items: [
        { id: 1, isDone: false, text: 'Task 1' },
        { id: 2, isDone: true, text: 'Task 2' },
        { id: 3, isDone: false, text: 'Task 3' },
      ],
      nextItemId: 99
    };
    const getJson = jest.fn().mockResolvedValue(testState);
    const { userEvent } = setupToDoListWidgetSut(fixtureSettings({}), {
      mockWidgetApi: {
        dataStorage: {
          getJson
        }
      }
    });
    const user = userEvent.setup({ delay: null });

    await waitFor(() => {
      expect(screen.getByRole('list')).toBeInTheDocument();
    })

    const checkBox1 = screen.getByRole('checkbox', { name: 'Task 1' });
    await user.click(checkBox1);

    const checkBox3 = screen.getByRole('checkbox', { name: 'Task 3' });
    await user.click(checkBox3);

    const itemsAfterUpd = screen.getAllByRole('listitem');
    expect(within(itemsAfterUpd[0]).getByRole('checkbox', { name: 'Task 2' })).toBeChecked();
    expect(within(itemsAfterUpd[1]).getByRole('checkbox', { name: 'Task 1' })).toBeChecked();
    expect(within(itemsAfterUpd[2]).getByRole('checkbox', { name: 'Task 3' })).toBeChecked();
  })

  it('should update the state in DataStorage when there are changes, after the save debounce', async () => {
    const testState: ToDoListState = {
      items: [
        { id: 1, isDone: false, text: 'Task 1' },
        { id: 2, isDone: true, text: 'Task 2' },
        { id: 3, isDone: false, text: 'Task 3' },
      ],
      nextItemId: 99
    };
    const getJson = jest.fn().mockResolvedValue(testState);
    const setJson = jest.fn();
    const { userEvent } = setupToDoListWidgetSut(fixtureSettings({ doneToBottom: false }), {
      mockWidgetApi: {
        dataStorage: {
          getJson,
          setJson
        }
      }
    });
    const user = userEvent.setup({ delay: null });

    await waitFor(() => {
      expect(screen.getByRole('list')).toBeInTheDocument();
    })

    const checkboxes = screen.getAllByRole('checkbox');

    await user.click(checkboxes[0]);

    act(() => jest.advanceTimersByTime(200));
    expect(setJson).toHaveBeenCalledTimes(0);

    await user.click(checkboxes[1]);

    act(() => jest.advanceTimersByTime(300));
    expect(setJson).toHaveBeenCalledTimes(0);

    await user.click(checkboxes[2]);

    act(() => jest.advanceTimersByTime(500));
    expect(setJson).toHaveBeenCalledTimes(1);
    expect(setJson).toHaveBeenCalledWith('todo', {
      ...testState,
      items: [
        { ...testState.items[0], isDone: true },
        { ...testState.items[1], isDone: false },
        { ...testState.items[2], isDone: true },
      ]
    });
  })

  it('should flush the pending save on app quit (beforeunload), without waiting out the debounce', async () => {
    const testState: ToDoListState = {
      items: [
        { id: 1, isDone: false, text: 'Task 1' },
      ],
      nextItemId: 99
    };
    const getJson = jest.fn().mockResolvedValue(testState);
    const setJson = jest.fn();
    const { userEvent } = setupToDoListWidgetSut(fixtureSettings({ doneToBottom: false }), {
      mockWidgetApi: {
        dataStorage: {
          getJson,
          setJson
        }
      }
    });
    const user = userEvent.setup({ delay: null });

    await waitFor(() => {
      expect(screen.getByRole('list')).toBeInTheDocument();
    })

    await user.click(screen.getAllByRole('checkbox')[0]);
    expect(setJson).toHaveBeenCalledTimes(0);

    act(() => { window.dispatchEvent(new Event('beforeunload')); });
    expect(setJson).toHaveBeenCalledTimes(1);
    expect(setJson).toHaveBeenCalledWith('todo', {
      ...testState,
      items: [{ ...testState.items[0], isDone: true }]
    });
  })

  it('should log a todo_done activity when an item is checked complete', async () => {
    const testState: ToDoListState = {
      items: [
        { id: 1, isDone: false, text: 'Ship the release' },
        { id: 2, isDone: true, text: 'Already done' },
      ],
      nextItemId: 99
    };
    const logActivity = jest.fn();
    const { userEvent } = setupToDoListWidgetSut(fixtureSettings({}), {
      mockWidgetApi: { dataStorage: { getJson: jest.fn().mockResolvedValue(testState) }, logActivity }
    });
    const user = userEvent.setup({ delay: null });

    await waitFor(() => expect(screen.getByRole('list')).toBeInTheDocument());

    await user.click(screen.getByRole('checkbox', { name: 'Ship the release' }));
    expect(logActivity).toHaveBeenCalledWith('todo_done', { text: 'Ship the release' });

    logActivity.mockClear();
    await user.click(screen.getByRole('checkbox', { name: 'Already done' }));
    expect(logActivity).not.toHaveBeenCalled();
  })

})

describe('To-Do List Widget — cross-widget sync within a scope', () => {
  function setupTwoWidgets(opts: {
    widgetA: { widgetId: string; env: WidgetEnv; getJson: jest.Mock; setJson?: jest.Mock };
    widgetB: { widgetId: string; env: WidgetEnv; getJson: jest.Mock; setJson?: jest.Mock };
    settings?: Settings;
  }) {
    const settings = opts.settings ?? fixtureSettings({ doneToBottom: false });
    const a = setupToDoListWidgetSut(settings, {
      widgetId: opts.widgetA.widgetId,
      env: opts.widgetA.env,
      mockWidgetApi: { dataStorage: { getJson: opts.widgetA.getJson, setJson: opts.widgetA.setJson ?? jest.fn() } },
    });
    setupToDoListWidgetSut(settings, {
      widgetId: opts.widgetB.widgetId,
      env: opts.widgetB.env,
      mockWidgetApi: { dataStorage: { getJson: opts.widgetB.getJson, setJson: opts.widgetB.setJson ?? jest.fn() } },
    });
    return a.userEvent.setup({ delay: null });
  }

  it('propagates a checkbox toggle to a sibling widget in the same scope', async () => {
    const testState: ToDoListState = {
      items: [{ id: 1, isDone: false, text: 'Task 1' }],
      nextItemId: 99,
    };
    const user = setupTwoWidgets({
      widgetA: {
        widgetId: 'WIDGET-A',
        env: { area: 'workflow', projectId: 'P1', workflowId: 'W1' },
        getJson: jest.fn().mockResolvedValue(testState),
      },
      widgetB: {
        widgetId: 'WIDGET-B',
        env: { area: 'workflow', projectId: 'P1', workflowId: 'W2' },
        getJson: jest.fn().mockResolvedValue(testState),
      },
    });

    await waitFor(() => {
      expect(screen.getAllByRole('list')).toHaveLength(2);
    });

    const before = screen.getAllByRole('checkbox', { name: 'Task 1' });
    expect(before).toHaveLength(2);
    expect(before[0]).not.toBeChecked();
    expect(before[1]).not.toBeChecked();

    await user.click(before[0]);

    const after = screen.getAllByRole('checkbox', { name: 'Task 1' });
    expect(after[0]).toBeChecked();
    expect(after[1]).toBeChecked();
  });

  it('does not propagate to a widget in a different scope', async () => {
    const testState: ToDoListState = {
      items: [{ id: 1, isDone: false, text: 'Task 1' }],
      nextItemId: 99,
    };
    const user = setupTwoWidgets({
      widgetA: {
        widgetId: 'WIDGET-A',
        env: { area: 'workflow', projectId: 'P1', workflowId: 'W1' },
        getJson: jest.fn().mockResolvedValue(testState),
      },
      widgetB: {
        widgetId: 'WIDGET-B',
        env: { area: 'workflow', projectId: 'P2', workflowId: 'W2' },
        getJson: jest.fn().mockResolvedValue(testState),
      },
    });

    await waitFor(() => {
      expect(screen.getAllByRole('list')).toHaveLength(2);
    });

    const before = screen.getAllByRole('checkbox', { name: 'Task 1' });
    expect(before).toHaveLength(2);

    await user.click(before[0]);

    const after = screen.getAllByRole('checkbox', { name: 'Task 1' });
    expect(after[0]).toBeChecked();
    expect(after[1]).not.toBeChecked();
  });

  it('skips redundant disk reads when a sibling has already hydrated the store', async () => {
    const testState: ToDoListState = {
      items: [{ id: 1, isDone: false, text: 'Task 1' }],
      nextItemId: 99,
    };
    const getJsonA = jest.fn().mockResolvedValue(testState);
    setupToDoListWidgetSut(fixtureSettings({}), {
      widgetId: 'WIDGET-A',
      env: { area: 'workflow', projectId: 'P1', workflowId: 'W1' },
      mockWidgetApi: { dataStorage: { getJson: getJsonA } },
    });

    await waitFor(() => {
      expect(screen.getByRole('list')).toBeInTheDocument();
    });

    const getJsonB = jest.fn().mockResolvedValue(testState);
    setupToDoListWidgetSut(fixtureSettings({}), {
      widgetId: 'WIDGET-B',
      env: { area: 'workflow', projectId: 'P1', workflowId: 'W2' },
      mockWidgetApi: { dataStorage: { getJson: getJsonB } },
    });

    await waitFor(() => {
      expect(screen.getAllByRole('list')).toHaveLength(2);
    });
    expect(getJsonB).not.toHaveBeenCalled();
  });

  it('should show the done/total item count', async () => {
    const testState: ToDoListState = {
      items: [
        { id: 1, isDone: false, text: 'Task 1' },
        { id: 2, isDone: true, text: 'Task 2' },
        { id: 3, isDone: false, text: 'Task 3' },
      ],
      nextItemId: 99
    };
    setupToDoListWidgetSut(fixtureSettings({}), {
      mockWidgetApi: { dataStorage: { getJson: jest.fn().mockResolvedValue(testState) } }
    });

    await waitFor(() => {
      expect(screen.getByText('1 / 3 done')).toBeInTheDocument();
    });
  })

  it('should show "No items" when the list is empty', async () => {
    setupToDoListWidgetSut(fixtureSettings({}), {
      mockWidgetApi: { dataStorage: { getJson: jest.fn().mockResolvedValue(undefined) } }
    });

    await waitFor(() => {
      expect(screen.getByText('No items')).toBeInTheDocument();
    });
  })
})

