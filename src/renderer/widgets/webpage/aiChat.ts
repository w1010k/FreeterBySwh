/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { useSyncExternalStore } from 'react';
import { AiAsk, AiEvent, AiSetupProblem } from '@common/base/webpageAi';

export type AiChatItem =
  | { id: number; type: 'user' | 'text' | 'note' | 'error'; text: string }
  /** What the AI does, one line for each script it runs. */
  | { id: number; type: 'steps'; steps: readonly string[] }
  | { id: number; type: 'ask'; ask: AiAsk; answer: 'allowed' | 'refused' | null }
  /** The user refused something that the page may show as sent. */
  | { id: number; type: 'notSent'; guestId: number }
  /** Something could not be held for a question. */
  | { id: number; type: 'unheld'; what: 'stopped' | 'left'; guestId: number; content: string };

type NewItem = AiChatItem extends infer Item ? Item extends AiChatItem ? Omit<Item, 'id'> : never : never;

export interface AiTabRequest {
  requestId: number;
  /** The tab whose login the new one gets. */
  openerId: number;
}

export interface AiChat {
  isOpen: boolean;
  isWorking: boolean;
  /** The user pressed Stop, and the AI has not ended yet. */
  isStopping: boolean;
  items: readonly AiChatItem[];
  /** The tabs the AI works in now, by their webContents id. */
  workingGuests: readonly number[];
  setup: AiSetupProblem | null;
  /** What the AI wants from the widget: it takes them off with `takeAiTabRequests`. */
  tabRequests: readonly AiTabRequest[];
  tabsToClose: readonly number[];
}

const maxItems = 500;

const noChat: AiChat = { isOpen: false, isWorking: false, isStopping: false, items: [], workingGuests: [], setup: null, tabRequests: [], tabsToClose: [] };

/** Kept outside the widget's view, in memory only: a widget that Memory Saver took down shows the same conversation again. */
const chats = new Map<string, AiChat>();
/** Ends the conversation in main, for a widget that is deleted. */
const enders = new Map<string, () => void>();
const listeners = new Set<() => void>();
let lastId = 0;

const chatOf = (widgetId: string): AiChat => chats.get(widgetId) ?? noChat;

function change(widgetId: string, changes: Partial<AiChat>): void {
  chats.set(widgetId, { ...chatOf(widgetId), ...changes });
  listeners.forEach(listener => listener());
}

function withItem(items: readonly AiChatItem[], item: NewItem): readonly AiChatItem[] {
  return [...items, { id: ++lastId, ...item }].slice(-maxItems);
}

function withStep(items: readonly AiChatItem[], step: string): readonly AiChatItem[] {
  const last = items.at(-1);
  return last?.type === 'steps' ? [...items.slice(0, -1), { ...last, steps: [...last.steps, step] }] : withItem(items, { type: 'steps', steps: [step] });
}

/**
 * Applies main's news about the conversation of a widget. A question opens the panel: the AI waits for the answer. News about a
 * deleted widget is dropped. A `notSent` that follows another one of the same tab is left out.
 */
export function applyAiEvent(widgetId: string, event: AiEvent): void {
  if (!chats.has(widgetId)) {
    return;
  }
  const { items, tabRequests, tabsToClose } = chatOf(widgetId);
  switch (event.type) {
    case 'text':
    case 'note':
      change(widgetId, { items: withItem(items, { type: event.type, text: event.text }) });
      break;
    case 'step':
      change(widgetId, { items: withStep(items, event.text) });
      break;
    case 'ask':
      change(widgetId, { items: withItem(items, { type: 'ask', ask: event.ask, answer: null }), isOpen: true });
      break;
    case 'askClosed':
      change(widgetId, {
        items: items.map(item => (item.type === 'ask' && item.ask.id === event.askId ? { ...item, answer: event.allowed ? 'allowed' : 'refused' } : item))
      });
      break;
    case 'works':
      change(widgetId, { workingGuests: event.guestIds });
      break;
    case 'notSent':
      if (!items.some((item, i) => item.type === 'notSent' && item.guestId === event.guestId && i > items.length - 4)) {
        change(widgetId, { items: withItem(items, { type: 'notSent', guestId: event.guestId }) });
      }
      break;
    case 'unheld':
      change(widgetId, { items: withItem(items, { type: 'unheld', what: event.what, guestId: event.guestId, content: event.content }), isOpen: true });
      break;
    case 'openTab':
      change(widgetId, { tabRequests: [...tabRequests, { requestId: event.requestId, openerId: event.openerId }] });
      break;
    case 'closeTab':
      change(widgetId, { tabsToClose: [...tabsToClose, event.guestId] });
      break;
    case 'setup':
      change(widgetId, { setup: event.problem });
      break;
    case 'done': {
      const end = event.stopped ? { type: 'note' as const, text: 'Stopped' } : event.error ? { type: 'error' as const, text: event.error } : null;
      change(widgetId, { isWorking: false, isStopping: false, items: end ? withItem(items, end) : items });
      break;
    }
  }
}

/** `end`: ends the conversation in main. */
export function sayToAi(widgetId: string, text: string, end: () => void): void {
  enders.set(widgetId, end);
  change(widgetId, { isWorking: true, setup: null, items: withItem(chatOf(widgetId).items, { type: 'user', text }) });
}

/** Sends the last message again, after Claude Code was installed or signed in. */
export function retryAi(widgetId: string): string | null {
  const last = chatOf(widgetId).items.at(-1);
  if (last?.type !== 'user') {
    return null;
  }
  change(widgetId, { isWorking: true, setup: null });
  return last.text;
}

export function markAiStopping(widgetId: string): void {
  change(widgetId, { isStopping: true });
}

export function openAiPanel(widgetId: string, isOpen: boolean): void {
  change(widgetId, { isOpen });
}

export function clearAiChat(widgetId: string): void {
  change(widgetId, { ...noChat, isOpen: chatOf(widgetId).isOpen });
}

export function takeAiTabRequests(widgetId: string): Pick<AiChat, 'tabRequests' | 'tabsToClose'> {
  const { tabRequests, tabsToClose } = chatOf(widgetId);
  if (tabRequests.length + tabsToClose.length > 0) {
    change(widgetId, { tabRequests: [], tabsToClose: [] });
  }
  return { tabRequests, tabsToClose };
}

export function forgetAiChat(widgetId: string): void {
  enders.get(widgetId)?.();
  enders.delete(widgetId);
  chats.delete(widgetId);
  listeners.forEach(listener => listener());
}

/** The question the AI waits for, if any. */
export function openAsk({ items }: AiChat): AiAsk | null {
  const item = items.find(entry => entry.type === 'ask' && entry.answer === null);
  return item?.type === 'ask' ? item.ask : null;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useAiChat(widgetId: string): AiChat {
  return useSyncExternalStore(subscribe, () => chatOf(widgetId));
}
