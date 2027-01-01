/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { UnreadBadge } from '@/base/unread';

const size = 32;
const fontSizes = [0, 0.8, 0.68, 0.5];

/**
 * The badge as a PNG data URL for the Windows taskbar, or an empty string when the canvas cannot be used. 32 px:
 * Windows scales it down (two digits and `99+` were readable on a real taskbar at 125%). The colors do not follow the
 * theme, as the taskbar does not.
 */
export function drawUnreadIcon({ text, urgent }: UnreadBadge): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return '';
  }
  ctx.fillStyle = urgent ? '#D13438' : '#0067C0';
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, text === '' ? size * 0.3 : size / 2, 0, 2 * Math.PI);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(size * (fontSizes[text.length] ?? 0.5))}px "Segoe UI", sans-serif`;
  const { actualBoundingBoxAscent, actualBoundingBoxDescent } = ctx.measureText(text);
  ctx.fillText(text, size / 2, (size + actualBoundingBoxAscent - actualBoundingBoxDescent) / 2);
  return canvas.toDataURL();
}
