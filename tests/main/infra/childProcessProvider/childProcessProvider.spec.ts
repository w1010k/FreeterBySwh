/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { spawn } from 'node:child_process';
import { createChildProcessProvider } from '@/infra/childProcessProvider/childProcessProvider';

jest.mock('node:child_process', () => ({ spawn: jest.fn() }));

describe('createChildProcessProvider().spawnDetached', () => {
  afterEach(() => jest.restoreAllMocks());

  it('logs instead of throwing when spawn throws synchronously (e.g. EINVAL for a .cmd file on Windows)', () => {
    const error = new Error('spawn EINVAL');
    jest.mocked(spawn).mockImplementation(() => {
      throw error;
    });
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => createChildProcessProvider().spawnDetached('C:\\tools\\code.cmd', [])).not.toThrow();
    expect(consoleError).toHaveBeenCalledWith('Failed to start \'C:\\tools\\code.cmd\':', error);
  });

  it('starts the process detached and unreferenced', () => {
    const proc = { on: jest.fn(), unref: jest.fn() };
    jest.mocked(spawn).mockReturnValue(proc as unknown as ReturnType<typeof spawn>);

    createChildProcessProvider().spawnDetached('app.exe', ['a'], { shell: false });

    expect(spawn).toHaveBeenCalledWith('app.exe', ['a'], { shell: false, detached: true, stdio: 'ignore', windowsHide: true });
    expect(proc.unref).toHaveBeenCalled();
  });
});
