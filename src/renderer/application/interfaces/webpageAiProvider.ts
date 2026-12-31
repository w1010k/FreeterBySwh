/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/** Talks to the AI that works in a Webpage widget. What it says and asks comes back as `AiEvent`s. */
export interface WebpageAiProvider {
  /** `guestId`: the webContents id of the tab the user looks at. The AI works there. Null: its page is not there yet. */
  send(widgetId: string, text: string, guestId: number | null): Promise<void>;
  stop(widgetId: string): Promise<void>;
  /** Answers a question of the gate. */
  answer(widgetId: string, askId: number, isAllowed: boolean): Promise<void>;
  /** Answers an `openTab` event with the webContents id of the tab. Null: no tab could be opened. */
  tabOpened(widgetId: string, requestId: number, guestId: number | null): Promise<void>;
  /** Loads a page of the widget again, although something on it is not saved. */
  reload(widgetId: string, guestId: number): Promise<void>;
  /** Forgets the conversation and ends what runs for it. */
  close(widgetId: string): Promise<void>;
}
