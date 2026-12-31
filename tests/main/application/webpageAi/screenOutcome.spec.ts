/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { onlyMoved } from '@/application/webpageAi/screenOutcome';
import { ScreenOutcome } from '@/application/webpageAi/elementFacts';

const outcome = (more: Partial<ScreenOutcome> = {}): ScreenOutcome => (
  { moved: false, opened: false, popped: false, gone: false, cleared: false, echoed: false, said: false, ...more }
);

describe('onlyMoved()', () => {
  it('is true when the page moved and nothing went away', async () => {
    expect(await onlyMoved('move', async () => outcome({ moved: true }))).toBe(true);
    expect(await onlyMoved('move', async () => outcome({ moved: true, cleared: true }))).toBe(false);
    expect(await onlyMoved('unknown', async () => outcome({ popped: true }))).toBe(true);
    expect(await onlyMoved('unknown', async () => outcome())).toBe(false);
  });

  it('is false when the page cannot be read, or does not answer', async () => {
    expect(await onlyMoved('move', async () => null)).toBe(false);
    expect(await onlyMoved('move', () => Promise.reject(new Error('gone')))).toBe(false);
    expect(await onlyMoved('move', () => new Promise(() => undefined))).toBe(false);
  });
});
