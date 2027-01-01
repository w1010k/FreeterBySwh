/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * The names `sendInputEvent` knows the keys of the page by. `ArrowLeft` sent as it is moves nothing. For the keys of
 * the AI, and for keys of the user that are passed on.
 */
export const keyNames: Record<string, string> = {
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Enter: 'Return', ' ': 'Space', '+': 'Plus', Unidentified: ''
};
