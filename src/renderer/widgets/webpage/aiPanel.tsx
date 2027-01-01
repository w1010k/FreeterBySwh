/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { KeyboardEvent, useEffect, useEffectEvent, useRef, useState } from 'react';
import { SvgIcon, close14Svg } from '@/widgets/appModules';
import { AiAsk, AiAskField, AiSetupProblem } from '@common/base/webpageAi';
import { AiChat, AiChatItem, openAsk } from './aiChat';
import { AiText } from './aiText';
import { useArmedNotice } from './armedNotice';
import styles from './aiPanel.module.scss';

const setupGuideUrl = 'https://code.claude.com/docs/en/setup';

const siteOf = (url: string) => (URL.canParse(url) ? new URL(url).host : url);

/** A checked box or button: its value says its name already. */
const isChoice = (kind: string) => kind === 'checkbox' || kind === 'radio';

function headingOf({ kind, how, target }: AiAsk): string {
  switch (kind) {
    case 'action':
      switch (how) {
        case 'enter':
          return target ? `Press Enter in “${target}”?` : 'Press Enter here?';
        case 'drop':
          return target ? `Drop “${target}”?` : 'Drop this?';
        default:
          return target ? `Press “${target}”?` : 'Press something that has no name?';
      }
    case 'outgoing':
      return target ? `Let “${target}” send this?` : 'Send this?';
    case 'visit':
      return 'Open this site?';
    default:
      return 'Say OK to the page?';
  }
}

interface AskCardProps {
  ask: AiAsk;
  answer: 'allowed' | 'refused' | null;
  onAnswer: (askId: number, isAllowed: boolean) => void;
}

function Values({ fields }: { fields: readonly AiAskField[] }) {
  return <dl className={styles['ask-values']}>
    {fields.map(({ label, value, kind }, i) => <div key={i} className={kind === 'long' ? styles['is-long'] : undefined}>
      <dt>{isChoice(kind) ? '' : label}</dt><dd>{value}</dd>
    </div>)}
  </dl>;
}

/**
 * What the AI is about to do, with the values that are really on the page or about to leave it. What was read around it
 * is set apart with a line, so nobody takes the words of the page for those of the app.
 */
function AskCard({ ask, answer, onAnswer }: AskCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const isArmed = useArmedNotice(cardRef, answer === null ? ask : null);
  const { reason, page, about, dialog, fields, sends, changed, kind } = ask;
  const filled = fields.filter(({ value }) => value !== '');
  return <div ref={cardRef} className={styles['ask']} role="group" aria-label="The AI asks for your permission">
    <div className={styles['ask-heading']}>{headingOf(ask)}</div>
    {changed && <div className={styles['ask-warning']}>The page changed after you allowed it. Please look again.</div>}
    <div className={styles['ask-reason']}>{reason} · {kind === 'visit' ? page : siteOf(page)}</div>
    {dialog && <blockquote className={styles['ask-dialog']}>{dialog}</blockquote>}
    {about.length > 0 && <div className={styles['ask-about']} role="group" aria-label="On the page"><Values fields={about}/></div>}
    {filled.length > 0 && <Values fields={filled}/>}
    {sends.map(({ method, to, data }, i) => <div key={i} className={styles['ask-send']}>
      <div className={styles['ask-send-to']}>{[method, to].filter(Boolean).join(' ')}</div>
      {data && <pre>{data}</pre>}
    </div>)}
    {answer === null
      ? <div className={styles['ask-buttons']}>
        <button type="button" className={styles['primary']} disabled={!isArmed} onClick={() => onAnswer(ask.id, true)}>Allow once</button>
        <button type="button" disabled={!isArmed} onClick={() => onAnswer(ask.id, false)}>Don’t allow</button>
      </div>
      : <div className={styles['ask-answer']}>{answer === 'allowed' ? 'You allowed it once' : 'Not allowed'}</div>}
  </div>;
}

interface ItemProps {
  item: AiChatItem;
  isCurrent: boolean;
  onAnswer: AskCardProps['onAnswer'];
  onReload: (guestId: number) => void;
}

function Item({ item, isCurrent, onAnswer, onReload }: ItemProps) {
  switch (item.type) {
    case 'notSent':
      return <div className={styles['warning']} role="alert">
        <p><strong>It was not sent.</strong> The page may still show it as if it was, and some apps send such a change later by themselves.</p>
        <p>Undo it on the page, or load the page again. Loading it again also loses what you typed there.</p>
        <button type="button" onClick={() => onReload(item.guestId)}>Load the page again</button>
      </div>;
    case 'unheld':
      return <div className={styles['warning']} role="alert">
        {item.what === 'stopped'
          ? <p><strong>It was stopped.</strong> This page sends in a way that cannot wait for your answer. If you want this, do it yourself in the tab.</p>
          : <p><strong>This left before you could be asked.</strong> The page sent it in a way that cannot be held.</p>}
        <pre>{item.content}</pre>
        {item.what === 'stopped' && <>
          <p>The connection of the page was cut for it. Most pages connect again by themselves. If this one does not, load it again.</p>
          <button type="button" onClick={() => onReload(item.guestId)}>Load the page again</button>
        </>}
      </div>;
    case 'steps':
      return <ul className={styles['steps']}>
        {item.steps.map((step, i) => <li key={i} className={isCurrent && i === item.steps.length - 1 ? styles['is-current'] : undefined}>{step}</li>)}
      </ul>;
    case 'ask':
      return <AskCard ask={item.ask} answer={item.answer} onAnswer={onAnswer}/>;
    case 'text':
      return <div className={styles['text']}><AiText text={item.text}/></div>;
    default:
      return <div className={styles[item.type]}>{item.text}</div>;
  }
}

/** The app does not install Claude Code or sign in for the user. */
function SetupCard({ problem, onOpenGuide, onRetry }: { problem: AiSetupProblem; onOpenGuide: (url: string) => void; onRetry: () => void }) {
  return <div className={styles['setup']} role="alert">
    {problem === 'notInstalled'
      ? <>
        <p><strong>Claude Code is not installed.</strong></p>
        <p>The AI in this panel is the Claude Code on this computer. Install it, sign in, and try again.</p>
        <button type="button" onClick={() => onOpenGuide(setupGuideUrl)}>How to install it</button>
      </>
      : <>
        <p><strong>Claude Code is not signed in.</strong></p>
        <p>Run this in a terminal, then try again. AceDeck never sees your password.</p>
        <pre>claude auth login</pre>
      </>}
    <button type="button" className={styles['primary']} onClick={onRetry}>Try again</button>
  </div>;
}

export interface AiPanelProps {
  chat: AiChat;
  /** True once after the user opened the panel. It also opens for a question, while the user may be typing somewhere else. */
  takeFocus: () => boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  onAnswer: (askId: number, isAllowed: boolean) => void;
  onNewChat: () => void;
  onClose: () => void;
  onOpenGuide: (url: string) => void;
  onRetry: () => void;
  /** Loads a page again although something on it is not saved. */
  onReload: (guestId: number) => void;
}

/** The conversation with the AI, next to the page. */
export function AiPanel({ chat, takeFocus, onSend, onStop, onAnswer, onNewChat, onClose, onOpenGuide, onRetry, onReload }: AiPanelProps) {
  const { items, isWorking, isStopping, setup } = chat;
  const [text, setText] = useState('');
  const logRef = useRef<HTMLDivElement>(null);
  /** New text does not move the list while the user reads further up. */
  const isAtEndRef = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const focusAtStart = useEffectEvent(() => {
    if (takeFocus()) {
      inputRef.current?.focus();
    }
  });
  useEffect(() => focusAtStart(), []);
  useEffect(() => {
    const log = logRef.current;
    if (log && isAtEndRef.current) {
      log.scrollTop = log.scrollHeight;
    }
  }, [items, setup]);

  const send = () => {
    if (!isWorking && text.trim()) {
      isAtEndRef.current = true;
      onSend(text.trim());
      setText('');
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  return <section className={styles['ai-panel']} aria-label="AI">
    <header className={styles['header']}>
      <span className={styles['title']}>AI</span>
      <button type="button" disabled={items.length === 0 && !setup} onClick={onNewChat}>New chat</button>
      <button type="button" className={styles['icon-button']} title="Close the AI panel" aria-label="Close the AI panel" onClick={onClose}>
        <SvgIcon svg={close14Svg} className={styles['icon']}/>
      </button>
    </header>
    <div
      ref={logRef}
      className={styles['log']}
      role="log"
      onScroll={e => {
        const { scrollTop, clientHeight, scrollHeight } = e.currentTarget;
        isAtEndRef.current = scrollTop + clientHeight > scrollHeight - 40;
      }}
    >
      {items.length === 0 && !setup && <div className={styles['empty']}>
        <p>Say what to do on this page. The AI works in the tab you are looking at. For something separate, open an empty tab with + first.</p>
        <p>It asks you before it sends, deletes, pays or posts anything.</p>
      </div>}
      {items.map((item, i) => <Item key={item.id} item={item} isCurrent={isWorking && i === items.length - 1} onAnswer={onAnswer} onReload={onReload}/>)}
      {setup && <SetupCard problem={setup} onOpenGuide={onOpenGuide} onRetry={onRetry}/>}
    </div>
    <div className={styles['status']} role="status">{isStopping ? 'Stopping…' : openAsk(chat) ? 'Waiting for your answer' : isWorking ? 'Working…' : ''}</div>
    <footer className={styles['footer']}>
      <textarea
        ref={inputRef}
        value={text}
        rows={2}
        placeholder="Ask Claude to do something here"
        aria-label="Message to the AI"
        onChange={e => setText(e.target.value)}
        onKeyDown={onKeyDown}
      />
      {isWorking
        ? <button type="button" disabled={isStopping} onClick={onStop}>Stop</button>
        : <button type="button" className={styles['primary']} disabled={!text.trim()} onClick={send}>Send</button>}
    </footer>
  </section>;
}
