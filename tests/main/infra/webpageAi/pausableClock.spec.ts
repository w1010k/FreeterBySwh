/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { installPausableClock } from '@/infra/webpageAi/pausableClock';

describe('installPausableClock()', () => {
  const { setTimeout: realSetTimeout, clearTimeout: realClearTimeout } = globalThis;
  const realNow = Date.now;
  const realPerformanceNow = performance.now;
  const wait = (ms: number) => new Promise(resolve => realSetTimeout(resolve, ms));
  afterEach(() => {
    Object.assign(globalThis, { setTimeout: realSetTimeout, clearTimeout: realClearTimeout });
    Date.now = realNow;
    performance.now = realPerformanceNow;
  });

  it('holds the clock and the timers while it is stopped', async () => {
    const clock = installPausableClock();
    const ring = jest.fn();
    const start = Date.now();
    setTimeout(ring, 60, 'a');
    clock.stop();
    await wait(150);
    expect(ring).not.toHaveBeenCalled();
    expect(Date.now() - start).toBeLessThan(40);
    clock.go();
    await wait(200);
    expect(ring.mock.calls).toEqual([['a']]);
    expect(Date.now() - start).toBeLessThan(300);
  });

  it('ends a timer, also one that waited meanwhile', async () => {
    const clock = installPausableClock();
    const ring = jest.fn();
    const timer = setTimeout(ring, 10);
    clock.stop();
    await wait(80);
    clearTimeout(timer);
    clock.go();
    await wait(80);
    expect(ring).not.toHaveBeenCalled();
  });
});
