/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const checkMs = 50;
/** Node.js takes a longer delay, and one that is not a number, for 1 ms. */
const maxDelay = 2 ** 31 - 1;

interface Timer {
  real: ReturnType<typeof setTimeout>;
  ref: () => Timer;
  unref: () => Timer;
}

/**
 * Replaces the clock and the timers of this thread with ones that can be stopped. The SDK gives every step a few seconds, and the
 * user may need minutes to answer a question about it. Call it before the SDK is loaded.
 */
export function installPausableClock() {
  const realSetTimeout = globalThis.setTimeout;
  const realClearTimeout = globalThis.clearTimeout;
  const realNow = Date.now.bind(Date);
  const realPerformanceNow = performance.now.bind(performance);
  let stoppedMs = 0;
  let stoppedAt: number | null = null;
  const lost = () => stoppedMs + (stoppedAt === null ? 0 : realPerformanceNow() - stoppedAt);
  const now = () => realPerformanceNow() - lost();

  const startTimer = (run: (...args: unknown[]) => void, delay?: unknown, ...args: unknown[]): Timer => {
    const ms = Number(delay) > 0 && Number(delay) <= maxDelay ? Number(delay) : 1;
    const end = now() + ms;
    const timer = {} as Timer;
    const wait = () => {
      const left = end - now();
      if (stoppedAt === null && left <= 0) {
        run(...args);
      } else {
        timer.real = realSetTimeout(wait, stoppedAt === null ? Math.max(1, Math.ceil(left)) : checkMs);
      }
    };
    return Object.assign(timer, {
      real: realSetTimeout(wait, ms),
      ref: () => {
        timer.real.ref();
        return timer;
      },
      unref: () => {
        timer.real.unref();
        return timer;
      }
    });
  };
  const endTimer = (timer?: Timer | ReturnType<typeof setTimeout>) => {
    realClearTimeout(timer && 'real' in timer ? timer.real : timer);
  };
  Object.assign(globalThis, { setTimeout: startTimer, clearTimeout: endTimer });
  Date.now = () => Math.round(realNow() - lost());
  performance.now = now;

  return {
    stop: (): void => { stoppedAt ??= realPerformanceNow(); },
    go: (): void => {
      stoppedMs = lost();
      stoppedAt = null;
    }
  };
}
