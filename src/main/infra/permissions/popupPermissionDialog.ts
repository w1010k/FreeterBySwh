/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { describeSitePermissionQuestion, SitePermissionAnswer, SitePermissionQuestion } from '@common/base/sitePermission';
import { BrowserWindow, dialog, webContents } from 'electron';

const answers: readonly SitePermissionAnswer[] = ['allow', 'block', 'dismiss'];
const armMs = 500;

/**
 * Asks over an in-app popup: its window covers the widget, so a notice there would not be seen. Enter, Esc and closing
 * mean "Not now", and so does any answer in the first half second, so typing or a double-click in the page cannot answer.
 */
export async function askInPopupWindow(pageId: number, question: SitePermissionQuestion, signal: AbortSignal): Promise<SitePermissionAnswer> {
  const page = webContents.fromId(pageId);
  const popup = page && BrowserWindow.fromWebContents(page);
  if (!popup) {
    return 'dismiss';
  }
  const openedAt = Date.now();
  const { response } = await dialog.showMessageBox(popup, {
    type: 'question',
    title: 'AceDeck',
    message: describeSitePermissionQuestion(question),
    detail: 'Your choice is remembered for this site. To change it later, right-click the page in the Webpage widget.',
    buttons: ['Allow', 'Block', 'Not now'],
    defaultId: 2,
    cancelId: 2,
    noLink: true,
    signal
  });
  return Date.now() - openedAt < armMs ? 'dismiss' : answers[response] ?? 'dismiss';
}
