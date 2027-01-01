/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import type { IBuffer } from '@xterm/xterm';
import { BuiltinActionInfo } from '@/widgets/customActions';
import { isAllowedExternalUrl } from '@common/helpers/isAllowedExternalUrl';

export const labelRunStartCommand = 'Run Start Command';
export const labelCopyOutput = 'Copy Output';
export const labelReadOnly = 'Read-Only (block typing)';
export const labelOpenStartFolder = 'Open Start Folder';
export const labelRestartShell = 'Restart Shell';

export const builtinActionsBeforeCustom: readonly BuiltinActionInfo[] = [
  { id: 'RUN-START', label: labelRunStartCommand, note: 'shown when Start Command is set' },
];
export const builtinActionsAfterCustom: readonly BuiltinActionInfo[] = [
  { id: 'COPY-OUTPUT', label: labelCopyOutput },
  { id: 'READ-ONLY', label: labelReadOnly },
  { id: 'OPEN-FOLDER', label: labelOpenStartFolder },
  { id: 'RESTART', label: labelRestartShell },
];

/**
 * Picking one copies its name and input into a new row. The input goes to what runs in the shown tab, so the Claude
 * Code ones are for a Claude Code that is running.
 */
export const inputPresets: readonly { name: string; input: string }[] = [
  { name: 'Send Ctrl+C', input: '\\x03' },
  { name: 'Send Esc', input: '\\e' },
  { name: 'Claude Code: /clear', input: '/clear\\r' },
  { name: 'Claude Code: /compact', input: '/compact\\r' },
  { name: 'Continue Claude Code', input: 'claude --continue\\r' },
  { name: 'Git Status', input: 'git status\\r' },
];

/**
 * The escapes of Windows Terminal's sendInput. `\x80` and up stay as typed: the shell takes UTF-8, so such a code would
 * not arrive as one byte.
 */
export function decodeInput(text: string): string {
  return text.replace(/\\(x[0-7][0-9a-fA-F]|[rnte\\])/g, (_m, esc: string) => {
    switch (esc) {
      case 'r': return '\r';
      case 'n': return '\n';
      case 't': return '\t';
      case 'e': return '\x1b';
      case '\\': return '\\';
      default: return String.fromCharCode(parseInt(esc.slice(1), 16));
    }
  });
}

/** A line that goes on in the next row keeps its trailing spaces: at the wrap they are text. */
export function bufferText(buffer: IBuffer): string {
  const lines: string[] = [];
  for (let i = 0; i < buffer.length; i++) {
    const line = buffer.getLine(i);
    if (!line) {
      continue;
    }
    const text = line.translateToString(!buffer.getLine(i + 1)?.isWrapped);
    if (line.isWrapped && lines.length > 0) {
      lines[lines.length - 1] += text;
    } else {
      lines.push(text);
    }
  }
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines.join('\n');
}

/**
 * The link a program printed (OSC 8 hyperlink) as a URL to open, or null when it is not a valid http, https or mailto URL.
 * Terminal output is untrusted: a program may print any scheme.
 */
export function linkHrefFromOutput(uri: string): string | null {
  try {
    const href = new URL(uri).href;
    return isAllowedExternalUrl(href) ? href : null;
  } catch {
    return null;
  }
}
