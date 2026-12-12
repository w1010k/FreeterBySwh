/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { createLogRendererErrorUseCase } from '@/application/useCases/errorLog/logRendererError';
import { ErrorLog } from '@/application/interfaces/errorLog';

function setup() {
  const errorLog: ErrorLog = { write: jest.fn(async () => undefined) };
  return { errorLog, logRendererErrorUseCase: createLogRendererErrorUseCase({ errorLog }) };
}

describe('logRendererErrorUseCase()', () => {
  it('should write a valid report as a renderer entry', async () => {
    const { errorLog, logRendererErrorUseCase } = setup();

    await logRendererErrorUseCase({ context: 'startup', message: 'boom', stack: 'Error: boom' });

    expect(errorLog.write).toHaveBeenCalledWith('renderer', { context: 'startup', message: 'boom', stack: 'Error: boom' });
  });

  it.each([
    ['null', null],
    ['a string', 'boom'],
    ['a missing message', { context: 'c' }],
    ['a non-string context', { context: 1, message: 'm' }],
    ['a non-string stack', { context: 'c', message: 'm', stack: {} }],
  ])('should ignore %s', async (_name, report) => {
    const { errorLog, logRendererErrorUseCase } = setup();

    await logRendererErrorUseCase(report);

    expect(errorLog.write).not.toHaveBeenCalled();
  });

  it('should cap the length of each field', async () => {
    const { errorLog, logRendererErrorUseCase } = setup();

    await logRendererErrorUseCase({ context: 'c'.repeat(500), message: 'm'.repeat(5000), stack: 's'.repeat(20000) });

    expect(errorLog.write).toHaveBeenCalledWith('renderer', {
      context: 'c'.repeat(200),
      message: 'm'.repeat(2000),
      stack: 's'.repeat(8000),
    });
  });
});
