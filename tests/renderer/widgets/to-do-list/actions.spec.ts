/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { addItem, editItem } from '@/widgets/to-do-list/actions';
import { ToDoListState } from '@/widgets/to-do-list/state';

const list = (): ToDoListState => ({ items: [{ id: 1, text: 'Buy milk', isDone: false }], nextItemId: 2 });

describe('To-Do actions', () => {
  it.each(['', '   '])('editItem keeps the old text when the new text is blank (%p)', text => {
    const setState = jest.fn();
    editItem(1, text, list, setState);
    expect(setState).not.toHaveBeenCalled();
  });

  it('editItem saves a changed text and skips an unchanged one', () => {
    const setState = jest.fn();
    editItem(1, 'Buy milk', list, setState);
    expect(setState).not.toHaveBeenCalled();
    editItem(1, 'Buy bread', list, setState);
    expect(setState).toHaveBeenCalledWith({ items: [{ id: 1, text: 'Buy bread', isDone: false }], nextItemId: 2 });
  });

  it('addItem ignores a blank text', () => {
    const setState = jest.fn();
    addItem('   ', false, list, setState);
    expect(setState).not.toHaveBeenCalled();
  });
});
