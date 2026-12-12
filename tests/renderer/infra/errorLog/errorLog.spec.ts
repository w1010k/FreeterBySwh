/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ipcLogErrorChannel } from '@common/ipc/channels';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';
import { logError, logGlobalErrors } from '@/infra/errorLog/errorLog';

jest.mock('@/infra/mainApi/mainApi');

beforeEach(() => {
  jest.mocked(electronIpcRenderer.invoke).mockReset().mockResolvedValue(undefined);
});

describe('logError()', () => {
  it('should send the error as a report on the log-error channel', () => {
    const error = new Error('boom');

    logError('startup', error);

    expect(electronIpcRenderer.invoke).toHaveBeenCalledWith(ipcLogErrorChannel, { context: 'startup', message: 'boom', stack: error.stack });
  });

  it('should send a non-Error value as its string', () => {
    logError('startup', 42);

    expect(electronIpcRenderer.invoke).toHaveBeenCalledWith(ipcLogErrorChannel, { context: 'startup', message: '42' });
  });

  it('should swallow a failed send', async () => {
    jest.mocked(electronIpcRenderer.invoke).mockRejectedValue(new Error('no main'));

    expect(() => logError('startup', 'x')).not.toThrow();
    // Lets the rejected promise settle: an unhandled rejection would fail the test run.
    await Promise.resolve();
  });
});

describe('logGlobalErrors()', () => {
  it('should send uncaught errors and unhandled rejections', () => {
    const target = new EventTarget() as Window;
    logGlobalErrors(target);
    const error = new Error('uncaught');

    target.dispatchEvent(Object.assign(new Event('error'), { error, message: 'uncaught' }));
    target.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: 'rejected' }));

    expect(electronIpcRenderer.invoke).toHaveBeenNthCalledWith(1, ipcLogErrorChannel, { context: 'uncaught error', message: 'uncaught', stack: error.stack });
    expect(electronIpcRenderer.invoke).toHaveBeenNthCalledWith(2, ipcLogErrorChannel, { context: 'unhandled rejection', message: 'rejected' });
  });

  it('should skip the ResizeObserver notice that comes without an Error', () => {
    const target = new EventTarget() as Window;
    logGlobalErrors(target);

    target.dispatchEvent(Object.assign(new Event('error'), { error: null, message: 'ResizeObserver loop completed with undelivered notifications.' }));

    expect(electronIpcRenderer.invoke).not.toHaveBeenCalled();
  });

  it('should skip rejected invokes, which main already logs', () => {
    const target = new EventTarget() as Window;
    logGlobalErrors(target);

    target.dispatchEvent(Object.assign(new Event('unhandledrejection'), {
      reason: new Error('Error invoking remote method \'freeter:x\': Error: boom')
    }));

    expect(electronIpcRenderer.invoke).not.toHaveBeenCalled();
  });
});
