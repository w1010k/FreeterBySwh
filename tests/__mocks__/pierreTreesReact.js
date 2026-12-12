/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const React = require('react');

function createModel() {
  const m = {
    resetPaths: jest.fn(),
    add: jest.fn(),
    batch: jest.fn(ops => ops.forEach(op => op.type === 'add' && m.add(op.path))),
    getItem: jest.fn(() => null),
    getFocusedPath: jest.fn(() => null),
    subscribe: jest.fn(() => () => undefined),
    getFileTreeContainer: jest.fn(() => undefined),
  };
  return m;
}

let model = createModel();

const useFileTree = jest.fn(() => ({ model }));
const FileTree = jest.fn(() => React.createElement('div', { 'data-testid': 'file-tree' }));

module.exports = {
  useFileTree,
  FileTree,
  __getModel: () => model,
  __resetModel: () => { model = createModel(); },
};
