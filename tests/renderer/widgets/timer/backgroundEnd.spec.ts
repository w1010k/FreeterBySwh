/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { forgetBackgroundEnd, scheduleBackgroundEnd, takeOverBackgroundEnd } from '@/widgets/timer/backgroundEnd';

jest.useFakeTimers();

describe('backgroundEnd', () => {
  it('does not fire early when the end is further away than the longest timeout', () => {
    const fire = jest.fn();
    const maxTimeout = 2 ** 31 - 1;
    scheduleBackgroundEnd('BE-1', Date.now() + maxTimeout + 60000, fire);

    jest.advanceTimersByTime(maxTimeout);
    expect(fire).not.toHaveBeenCalled();

    jest.advanceTimersByTime(60000);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it('runs a due end at once when the widget mounts again, and cancels one that is not due', () => {
    const due = jest.fn();
    const notDue = jest.fn();
    scheduleBackgroundEnd('BE-2', Date.now() - 1, due);
    scheduleBackgroundEnd('BE-3', Date.now() + 1000, notDue);

    takeOverBackgroundEnd('BE-2');
    takeOverBackgroundEnd('BE-3');
    jest.advanceTimersByTime(2000);

    expect(due).toHaveBeenCalledTimes(1);
    expect(notDue).not.toHaveBeenCalled();
  });

  it('refuses to schedule for a deleted widget', () => {
    const fire = jest.fn();
    forgetBackgroundEnd('BE-4');
    scheduleBackgroundEnd('BE-4', Date.now() + 10, fire);

    jest.advanceTimersByTime(100);

    expect(fire).not.toHaveBeenCalled();
  });
});
