/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AiAgent, AiAgentProvider, AiTool, AiToolResult } from '@/application/interfaces/aiAgent';
import { AiPage } from '@/infra/webpageAi/aiPage';
import { createEgoBridge, EgoBridge } from '@/infra/webpageAi/egoBridge';
import { createFocusKeeper, FocusKeeper } from '@/infra/webpageAi/focusKeeper';
import { createGate, Gate } from '@/infra/webpageAi/gate';
import { createRequestHolder } from '@/infra/webpageAi/requestHolder';
import { createScriptRunner, EgoFiles, ScriptRunner } from '@/infra/webpageAi/scriptRunner';
import { within } from '@/infra/webpageAi/within';
import { AiEvent, aiMaxPromptLength } from '@common/base/webpageAi';
import { BrowserWindow, WebContents, webContents } from 'electron';

const tabTimeoutMs = 15_000;
const interruptTimeoutMs = 5000;
const idleTimeoutMs = 10 * 60_000;
const maxEarlierText = 20_000;
const maxTitle = 200;

/** What drives the tabs of a conversation. The gate and the bridge stay with a page a moment longer than the AI. */
interface Desk {
  gate: Gate;
  bridge: EgoBridge;
  focusKeeper: FocusKeeper;
  /** The work before is still being taken down. */
  leaving: Promise<void>;
}

interface Conversation {
  widgetId: string;
  /** What was said so far, for an AI program that has to start again. */
  said: { who: 'User' | 'You'; text: string }[];
  /** The tab the user was looking at when they sent the last message: the AI works there. */
  guest: WebContents | null;
  guestId: number | null;
  /** The tab of the message before. */
  lastGuestId: number | null;
  isWorking: boolean;
  isStopping: boolean;
  agent: AiAgent | null;
  desk: Desk | null;
  /** What runs the scripts of this message. */
  runner: Promise<ScriptRunner> | null;
  /** The gate goes on the user's tab while the AI thinks. */
  preparing: Promise<void> | null;
  forgetTab?: () => void;
  asks: Map<number, (isAllowed: boolean) => void>;
  tabRequests: Map<number, (guest: WebContents | null) => void>;
  popups: Set<BrowserWindow>;
  notes: Set<string>;
  idleTimer?: ReturnType<typeof setTimeout>;
  /** Ends the AI program when it does not stop by itself. */
  stopTimer?: ReturnType<typeof setTimeout>;
}

interface Deps {
  agents: AiAgentProvider;
  files: EgoFiles;
  /** What the AI is told about its work. */
  guide: string;
  appPage: () => WebContents | null;
  /** The user agent a site needs, when it is not the usual one. */
  userAgentFor: (url: string) => string | undefined;
  publish: (widgetId: string, event: AiEvent) => void;
}

const takeDownTimeoutMs = 2000;
const tabGone = 'The tab is gone: the user closed it. Stop here.';

/** Only a page in a `<webview>`: the id comes over IPC. */
const guestOf = (id: unknown): WebContents | null => {
  const guest = typeof id === 'number' ? webContents.fromId(id) : undefined;
  return guest?.getType() === 'webview' ? guest : null;
};

/** Reloads a page although it has something unsaved: the user said so. */
function reloadAnyway(guest: WebContents): void {
  const leave = (event: Electron.Event) => event.preventDefault();
  guest.on('will-prevent-unload', leave);
  guest.once('did-stop-loading', () => guest.off('will-prevent-unload', leave));
  guest.reload();
}

/**
 * The conversations of the Webpage widgets with the user's AI program. The AI works in the tab the user is looking at when they
 * send a message, on the page as it is there. A conversation costs nothing until the first message, the tab is the user's again
 * when the AI is done, and what was said is kept in memory only.
 */
export function createWebpageAi({ agents, files, guide, appPage, userAgentFor, publish }: Deps) {
  const conversations = new Map<string, Conversation>();
  /** One for each widget: the gate may still be on a page when the next conversation starts there. */
  const desks = new Map<string, Desk>();
  const requests = createRequestHolder();
  let lastId = 0;

  const startConversation = (widgetId: string): Conversation => {
    const made: Conversation = {
      widgetId, said: [], guest: null, guestId: null, lastGuestId: null, isWorking: false, isStopping: false, agent: null, desk: null, runner: null,
      preparing: null, asks: new Map(), tabRequests: new Map(), popups: new Set(), notes: new Set()
    };
    conversations.set(widgetId, made);
    return made;
  };
  const isCurrent = (conversation: Conversation) => conversations.get(conversation.widgetId) === conversation;
  const isEnding = (conversation: Conversation) => conversation.isStopping || !isCurrent(conversation);

  const openTab = async (conversation: Conversation): Promise<WebContents> => {
    const { widgetId, tabRequests, guestId: openerId } = conversation;
    if (isEnding(conversation) || openerId === null) {
      throw new Error('Stopped by the user.');
    }
    const requestId = ++lastId;
    const guest = await new Promise<WebContents | null>(resolve => {
      const timer = setTimeout(() => resolve(null), tabTimeoutMs);
      tabRequests.set(requestId, found => {
        clearTimeout(timer);
        resolve(found);
      });
      publish(widgetId, { type: 'openTab', requestId, openerId });
    });
    tabRequests.delete(requestId);
    if (!guest || guest.isDestroyed()) {
      throw new Error('The app could not open another tab. The user may have to close a temporary tab first.');
    }
    return guest;
  };
  const closeTab = async (widgetId: string, guest: WebContents): Promise<void> => {
    if (guest.isDestroyed()) {
      return;
    }
    const popup = guest.getType() === 'webview' ? null : BrowserWindow.fromWebContents(guest);
    if (popup) {
      popup.destroy();
      return;
    }
    const closed = new Promise<void>(resolve => { guest.once('destroyed', () => resolve()); });
    publish(widgetId, { type: 'closeTab', guestId: guest.id });
    await within(closed, tabTimeoutMs);
  };

  const createDesk = (widgetId: string, page: WebContents): Desk => {
    const gate = createGate({
      requests,
      confirm: question => new Promise<boolean>(resolve => {
        const conversation = conversations.get(widgetId);
        if (!conversation || isEnding(conversation)) {
          resolve(false);
          return;
        }
        const id = ++lastId;
        conversation.asks.set(id, isAllowed => {
          conversation.asks.delete(id);
          publish(widgetId, { type: 'askClosed', askId: id, allowed: isAllowed });
          resolve(isAllowed);
        });
        publish(widgetId, { type: 'ask', ask: { id, ...question } });
      }),
      note: text => {
        const notes = conversations.get(widgetId)?.notes;
        if (notes && !notes.has(text)) {
          notes.add(text);
          publish(widgetId, { type: 'note', text });
        }
      },
      onRefusedAfterwards: ({ guest, opener }, isUnopened) => {
        publish(widgetId, { type: 'notSent', guestId: (isUnopened && opener ? opener.guest : guest).id });
        if (isUnopened) {
          closeTab(widgetId, guest).catch(() => undefined);
        }
      },
      onUnheld: (what, { guest }, content) => publish(widgetId, { type: 'unheld', what, guestId: guest.id, content })
    });
    const focusKeeper = createFocusKeeper(page);
    const bridge = createEgoBridge({
      gate, focusKeeper, userAgentFor,
      host: {
        openTab: async () => {
          const conversation = conversations.get(widgetId);
          if (!conversation) {
            throw new Error('Stopped by the user.');
          }
          return openTab(conversation);
        },
        closeTab: guest => closeTab(widgetId, guest)
      },
      onPagesChanged: () => publish(widgetId, { type: 'works', guestIds: bridge.pages().map(({ guest }) => guest.id) })
    });
    return { gate, bridge, focusKeeper, leaving: Promise.resolve() };
  };
  /** The desk of a conversation, once the work before is taken down. Null: the app window is gone. */
  const readyDesk = async (conversation: Conversation): Promise<Desk | null> => {
    const { widgetId } = conversation;
    const page = appPage();
    const desk = desks.get(widgetId) ?? (page && createDesk(widgetId, page));
    if (desk) {
      desks.set(widgetId, desk);
      await desk.leaving;
      if (conversation.desk !== desk && isCurrent(conversation)) {
        conversation.desk = desk;
        desk.gate.startConversation();
      }
    }
    return desk;
  };

  /** What runs the scripts. It takes the user's tab with the first one, so a talk about nothing on the page leaves it alone. */
  const runnerOf = async (conversation: Conversation): Promise<ScriptRunner> => {
    const running = await conversation.runner?.catch(() => null);
    if (running?.isUsable()) {
      return running;
    }
    await running?.close();
    const { guest, desk } = conversation;
    if (!guest || guest.isDestroyed() || !desk) {
      throw new Error(tabGone);
    }
    conversation.runner = createScriptRunner({ files, ...desk }).then(async runner => {
      try {
        await desk.focusKeeper.start();
        desk.gate.allowOrigin(guest.getURL());
        await runner.openSpace(guest);
        const onClosed = () => runner.stop(tabGone);
        guest.once('destroyed', onClosed);
        conversation.forgetTab = () => guest.off('destroyed', onClosed);
        return runner;
      } catch (error) {
        await runner.close();
        throw error;
      }
    });
    return conversation.runner;
  };

  const showPopups = ({ popups }: Conversation) => {
    popups.forEach(popup => popup.showInactive());
    popups.clear();
  };
  const takeDown = async (conversation: Conversation, desk: Desk, runner: Promise<ScriptRunner> | null, preparing: Promise<void> | null) => {
    const { bridge, focusKeeper } = desk;
    await within(Promise.allSettled([runner, preparing]), takeDownTimeoutMs);
    conversation.forgetTab?.();
    focusKeeper.stop();
    bridge.endWork();
    bridge.leavePages().then(() => {
      if (!conversations.has(conversation.widgetId) && desks.get(conversation.widgetId) === desk && bridge.isIdle()) {
        desks.delete(conversation.widgetId);
      }
    });
    const closed = runner?.then(running => running.close(), () => undefined);
    await within(Promise.resolve(closed), takeDownTimeoutMs);
  };
  /** Ends the work in the tabs. The user has them back at once, though the gate may stay on them a moment longer. */
  const leaveTabs = async (conversation: Conversation): Promise<void> => {
    const { desk, runner, preparing } = conversation;
    conversation.runner = null;
    conversation.preparing = null;
    conversation.tabRequests.forEach(answer => answer(null));
    showPopups(conversation);
    if (desk) {
      desk.leaving = desk.leaving.then(() => takeDown(conversation, desk, runner, preparing));
      await desk.leaving;
    }
  };

  const runTool = (conversation: Conversation): AiTool => ({
    name: 'run',
    description: 'Run a JavaScript script with the TaskSpace and Page APIs in the browser tab. Everything passed to console.log comes back.',
    inputSchema: {
      type: 'object',
      properties: {
        intent: { type: 'string', description: 'What this script does, for the user, in their language, in a few words' },
        code: { type: 'string', description: 'JavaScript. Top-level await works.' }
      },
      required: ['intent', 'code']
    },
    run: async ({ intent, code }): Promise<AiToolResult> => {
      const refuse = (text: string): AiToolResult => ({ text, isError: true, images: [] });
      if (typeof code !== 'string') {
        return refuse('The code is missing');
      }
      if (typeof intent === 'string' && intent.trim()) {
        publish(conversation.widgetId, { type: 'step', text: intent.trim() });
      }
      try {
        const runner = isEnding(conversation) ? null : await runnerOf(conversation);
        return !runner || isEnding(conversation) ? refuse('Stopped by the user.') : await runner.run(code);
      } catch (error) {
        return refuse(error instanceof Error ? error.message : String(error));
      }
    }
  });

  const earlierText = ({ said }: Conversation): string => {
    const text = said.slice(0, -1).map(({ who, text: line }) => `${who}: ${line}`).join('\n\n').slice(-maxEarlierText);
    return text && `The conversation so far:\n\n${text}\n\n---\n\n`;
  };
  /** Which tab `p1` is this time. */
  const placeText = ({ guest, guestId, lastGuestId }: Conversation): string => {
    const shown = guest?.isDestroyed() ? null : guest;
    const url = shown?.getURL() ?? '';
    const place = /^https?:/.test(url) ? `on ${url} ("${shown?.getTitle().slice(0, maxTitle)}")` : 'on an empty tab';
    const isOther = lastGuestId !== null && guestId !== lastGuestId;
    return `(The user is ${place}. That tab is p1.${isOther ? ' It is another tab than before.' : ''})`;
  };

  const endAgent = (conversation: Conversation) => {
    conversation.agent?.close();
    conversation.agent = null;
  };

  const prompt = async (conversation: Conversation, text: string): Promise<{ error?: string; stopped?: boolean } | null> => {
    const { widgetId, said } = conversation;
    let earlier = '';
    if (!conversation.agent?.isRunning()) {
      const problem = await agents.check();
      if (!isCurrent(conversation)) {
        return null;
      }
      if (problem) {
        said.pop();
        publish(widgetId, { type: 'setup', problem });
        return null;
      }
      earlier = earlierText(conversation);
      const agent = await agents.start({
        system: guide,
        tools: [runTool(conversation)],
        onText: line => {
          if (!isCurrent(conversation)) {
            return;
          }
          said.push({ who: 'You', text: line });
          publish(widgetId, { type: 'text', text: line });
        }
      });
      if (!isCurrent(conversation)) {
        agent.close();
        return null;
      }
      conversation.agent = agent;
    }
    const desk = await readyDesk(conversation);
    if (isEnding(conversation) || !conversation.agent) {
      return { stopped: true };
    }
    desk?.gate.startTurn();
    const { guest } = conversation;
    if (desk && guest && !guest.isDestroyed()) {
      desk.gate.allowOrigin(guest.getURL());
      conversation.preparing = desk.bridge.prepare(guest).catch(() => undefined);
    }
    return conversation.agent.prompt(`${earlier}${placeText(conversation)}\n\n${text}`);
  };

  const endTurn = async (conversation: Conversation): Promise<void> => {
    clearTimeout(conversation.stopTimer);
    await leaveTabs(conversation);
    conversation.notes.clear();
    conversation.lastGuestId = conversation.guestId;
    conversation.isWorking = false;
    conversation.isStopping = false;
    conversation.idleTimer = setTimeout(() => endAgent(conversation), idleTimeoutMs);
  };

  const deskOf = (guest: WebContents): { conversation: Conversation; bridge: EgoBridge; page: AiPage } | null => {
    for (const conversation of conversations.values()) {
      const page = conversation.desk?.bridge.pageOfGuest(guest);
      if (conversation.desk && page) {
        return { conversation, bridge: conversation.desk.bridge, page };
      }
    }
    return null;
  };

  return {
    /** Tells the AI of a widget something. News about it comes with `publish`. */
    send: async (widgetId: string, text: string, guestId: number | null): Promise<void> => {
      const conversation = conversations.get(widgetId) ?? startConversation(widgetId);
      const message = text.trim().slice(0, aiMaxPromptLength);
      if (conversation.isWorking || !message) {
        return;
      }
      clearTimeout(conversation.idleTimer);
      conversation.isWorking = true;
      conversation.guest = guestOf(guestId);
      conversation.guestId = conversation.guest?.id ?? null;
      conversation.said.push({ who: 'User', text: message });
      let result: { error?: string; stopped?: boolean } | null;
      try {
        result = await prompt(conversation, message);
      } catch (error) {
        result = { error: error instanceof Error ? error.message : String(error) };
      }
      if (isCurrent(conversation)) {
        await endTurn(conversation);
        if (isCurrent(conversation)) {
          publish(widgetId, { type: 'done', ...result });
        }
      }
    },
    stop: (widgetId: string): void => {
      const conversation = conversations.get(widgetId);
      if (!conversation?.isWorking || conversation.isStopping) {
        return;
      }
      conversation.isStopping = true;
      conversation.agent?.interrupt();
      conversation.desk?.gate.stop();
      conversation.asks.forEach(answer => answer(false));
      conversation.runner?.then(runner => runner.stop('Stopped by the user.'), () => undefined);
      conversation.stopTimer = setTimeout(() => endAgent(conversation), interruptTimeoutMs);
    },
    answer: (widgetId: string, askId: number, isAllowed: boolean): void => {
      conversations.get(widgetId)?.asks.get(askId)?.(isAllowed);
    },
    /** Answers `openTab`. Null: the widget has no room for another tab. */
    tabOpened: (widgetId: string, requestId: number, guestId: number | null): void => {
      conversations.get(widgetId)?.tabRequests.get(requestId)?.(guestOf(guestId));
    },
    /** The user wants the page again as the site has it, after something on it was refused. */
    reload: (_widgetId: string, guestId: number): void => {
      const guest = guestOf(guestId);
      if (guest) {
        reloadAnyway(guest);
      }
    },
    /** Ends the conversation of a widget. The next message starts a new one. */
    close: async (widgetId: string): Promise<void> => {
      const conversation = conversations.get(widgetId);
      if (!conversation) {
        return;
      }
      conversation.isStopping = true;
      conversations.delete(widgetId);
      clearTimeout(conversation.idleTimer);
      clearTimeout(conversation.stopTimer);
      conversation.desk?.gate.stop();
      conversation.asks.forEach(answer => answer(false));
      conversation.tabRequests.forEach(answer => answer(null));
      endAgent(conversation);
      await leaveTabs(conversation);
    },
    /** A page the AI works in now. */
    isAiPage: (guest: WebContents): boolean => !!deskOf(guest),
    /** A page of the AI opens a link in a new tab: the tab is the AI's too. */
    openTabFrom: (opener: WebContents, url: string): void => {
      const found = deskOf(opener);
      if (!found) {
        return;
      }
      const { conversation, bridge, page } = found;
      const opening = openTab(conversation).then(guest => bridge.addPage(guest, page));
      bridge.expectPage(page, opening);
      opening.then(({ guest }) => guest.loadURL(url)).catch(() => undefined);
    },
    /** A page of the AI opened a popup, which stays hidden until the AI is done. */
    popupOpened: (opener: WebContents, popup: BrowserWindow): void => {
      const found = deskOf(opener);
      if (found) {
        const { conversation, bridge, page } = found;
        conversation.popups.add(popup);
        popup.once('closed', () => conversation.popups.delete(popup));
        bridge.expectPage(page, bridge.addPage(popup.webContents, page));
      }
    },
    closeAll: (): void => {
      conversations.forEach(conversation => {
        clearTimeout(conversation.idleTimer);
        clearTimeout(conversation.stopTimer);
        conversation.agent?.close();
        conversation.desk?.focusKeeper.stop();
        conversation.runner?.then(runner => runner.close(), () => undefined);
      });
      conversations.clear();
      desks.clear();
    }
  };
}
export type WebpageAi = ReturnType<typeof createWebpageAi>;
