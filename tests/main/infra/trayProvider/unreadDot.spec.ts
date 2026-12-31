/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { drawUnreadDot } from '@/infra/trayProvider/unreadDot';

const pixel = (bitmap: Buffer, size: number, x: number, y: number) => [...bitmap.subarray((y * size + x) * 4, (y * size + x) * 4 + 4)];

describe('drawUnreadDot()', () => {
  it.each([16, 20, 24, 32])('draws a colored dot in the corner of a %i px icon and leaves the rest as it was', size => {
    const icon = Buffer.alloc(size * size * 4, 200);
    const [blue, red] = [drawUnreadDot(icon, size, false), drawUnreadDot(icon, size, true)];
    const inDot = Math.floor(size * 0.72);

    expect(pixel(blue, size, inDot, inDot)).toEqual([0xE6, 0x8A, 0x1E, 255]);
    expect(pixel(red, size, inDot, inDot)).toEqual([0x38, 0x34, 0xE8, 255]);
    expect(pixel(blue, size, 0, 0)).toEqual([200, 200, 200, 200]);
    expect(pixel(blue, size, size - 1, 0)).toEqual([200, 200, 200, 200]);
    expect(icon.every(byte => byte === 200)).toBe(true);
    for (let i = 0; i < blue.length; i += 4) {
      expect(Math.max(blue[i], blue[i + 1], blue[i + 2])).toBeLessThanOrEqual(blue[i + 3]);
    }
  })
})
