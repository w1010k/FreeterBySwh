/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

declare module '*.css' {
  const classes: { [key: string]: string };
  export default classes;
}


/** A package subpath, which the '*.css' declaration does not cover. */
declare module '@xterm/xterm/css/xterm.css';

declare module '*.scss' {
  const classes: { [key: string]: string };
  export default classes;
}
