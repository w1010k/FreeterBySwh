/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** Blue, green, red: the byte order of a Windows bitmap. */
type Bgr = readonly [number, number, number];

const newMessage: Bgr = [0xE6, 0x8A, 0x1E];
const forYou: Bgr = [0x38, 0x34, 0xE8];

/**
 * Draws the unread dot over the bottom right corner of a square bitmap (4 bytes a pixel, colors multiplied by the alpha),
 * with a see-through gap that keeps it apart from the icon. Pixels, because main has no canvas. No number: D98.
 */
export function drawUnreadDot(bitmap: Buffer, size: number, urgent: boolean): Buffer {
  const color = [...(urgent ? forYou : newMessage), 255];
  const radius = size * 0.28;
  const gap = Math.max(1, size / 16);
  const center = size - radius;
  const drawn = Buffer.from(bitmap);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot(x + 0.5 - center, y + 0.5 - center);
      const covers = (r: number) => Math.min(1, Math.max(0, r - distance + 0.5));
      const [dot, cut] = [covers(radius), covers(radius + gap)];
      for (let i = 0; i < 4; i++) {
        const at = (y * size + x) * 4 + i;
        drawn[at] = Math.round(bitmap[at] * (1 - cut) + color[i] * dot);
      }
    }
  }
  return drawn;
}
