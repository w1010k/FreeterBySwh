/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** The old name is kept on purpose: D86. */
export const channelPrefix = 'freeter:';

export const makeIpcChannelName = (name: string) => channelPrefix + name;
