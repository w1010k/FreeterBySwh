/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AiPanel, AiPanelProps } from '@/widgets/webpage/aiPanel';
import { AiChat } from '@/widgets/webpage/aiChat';
import { AiAsk } from '@common/base/webpageAi';

const fixtureAsk = (more: Partial<AiAsk> = {}): AiAsk => ({
  id: 3, kind: 'action', reason: 'Sends a message', how: 'press', target: 'Send', about: [], page: 'https://chat.test/room', dialog: '', fields: [], sends: [], changed: false, ...more
});

function setup(more: Partial<AiChat> = {}, takesFocus = false) {
  const chat: AiChat = {
    isOpen: true, isWorking: false, isStopping: false, items: [], workingGuests: [], setup: null, tabRequests: [], tabsToClose: [], ...more
  };
  const props: AiPanelProps = {
    chat, takeFocus: () => takesFocus, onSend: jest.fn(),
    onStop: jest.fn(), onAnswer: jest.fn(), onNewChat: jest.fn(), onClose: jest.fn(), onOpenGuide: jest.fn(), onRetry: jest.fn(), onReload: jest.fn()
  };
  render(<AiPanel {...props}/>);
  const input = screen.getByRole('textbox');
  const type = (value: string) => fireEvent.change(input, { target: { value } });
  return { props, input, type };
}

const button = (name: string) => screen.getByRole('button', { name });

describe('<AiPanel />', () => {
  beforeAll(() => { HTMLElement.prototype.checkVisibility = () => true; });

  it('sends with Enter, but not with Shift, while Hangul is composed, or while the AI works', () => {
    const { props, input, type } = setup();
    type('  hello ');
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(props.onSend).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onSend).toHaveBeenCalledWith('hello');
    expect(input).toHaveValue('');
  });

  it('shows what was cut off or left without a question, and loads the page again on request', () => {
    const { props } = setup({ items: [
      { id: 1, type: 'unheld', what: 'left', guestId: 5, content: 'pay Bob' }, { id: 2, type: 'unheld', what: 'stopped', guestId: 6, content: 'pay Ann' }
    ] });
    const [left, stopped] = screen.getAllByRole('alert');
    expect(left).toHaveTextContent('This left before you could be asked.');
    expect(left).toHaveTextContent('pay Bob');
    expect(stopped).toHaveTextContent('pay Ann');
    fireEvent.click(button('Load the page again'));
    expect(props.onReload).toHaveBeenCalledWith(6);
  });

  it('takes the focus only when the user opened it', () => {
    expect(setup({}, true).input).toHaveFocus();
    cleanup();
    expect(setup().input).not.toHaveFocus();
  });

  it('keeps what is typed while the AI works, and can stop it', () => {
    const { props, input, type } = setup({ isWorking: true });
    type('next');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(props.onSend).not.toHaveBeenCalled();
    expect(input).toHaveValue('next');
    fireEvent.click(button('Stop'));
    expect(props.onStop).toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Working…');
  });

  it('shows what leaves, and takes an answer only after the card was there for a moment', () => {
    jest.useFakeTimers();
    try {
      const { props } = setup({
        isWorking: true,
        items: [{
          id: 1, type: 'ask', answer: null, ask: fixtureAsk({
            changed: true, fields: [{ label: 'Message', value: 'See you at 3', kind: 'text' }, { label: 'Empty', value: '', kind: 'text' }],
            sends: [{ method: 'POST', to: 'https://chat.test/api', data: '{"text":"See you at 3"}' }]
          })
        }]
      });
      const card = screen.getByRole('group');
      expect(card).toHaveTextContent('Press “Send”?');
      expect(card).toHaveTextContent('Sends a message · chat.test');
      expect(card).toHaveTextContent('MessageSee you at 3');
      expect(card).toHaveTextContent('POST https://chat.test/api{"text":"See you at 3"}');
      expect(card).toHaveTextContent('The page changed after you allowed it');
      expect(card).not.toHaveTextContent('Empty');
      expect(screen.getByRole('status')).toHaveTextContent('Waiting for your answer');
      fireEvent.click(button('Allow once'));
      expect(props.onAnswer).not.toHaveBeenCalled();
      act(() => { jest.advanceTimersByTime(2000); });
      fireEvent.click(button('Allow once'));
      expect(props.onAnswer).toHaveBeenCalledWith(3, true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('keeps an answered card without its buttons', () => {
    setup({ items: [{ id: 1, type: 'ask', ask: fixtureAsk(), answer: 'refused' }] });
    expect(screen.getByRole('group')).toHaveTextContent('Not allowed');
    expect(screen.queryByRole('button', { name: 'Allow once' })).not.toBeInTheDocument();
  });

  it('tells how to install Claude Code, and how to sign in', () => {
    const { props } = setup({ setup: 'notInstalled' });
    fireEvent.click(button('How to install it'));
    expect(props.onOpenGuide).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/code\.claude\.com\//));
    fireEvent.click(button('Try again'));
    expect(props.onRetry).toHaveBeenCalled();
  });

  it('shows the sign-in command', () => {
    setup({ setup: 'notLoggedIn' });
    expect(screen.getByRole('alert')).toHaveTextContent('claude auth login');
  });

  it('shows what is around the target on the page apart from the words of the app', () => {
    setup({ items: [{ id: 1, type: 'ask', answer: null, ask: fixtureAsk({ target: '', about: [{ label: 'Text around it', value: 'Kim 18,000', kind: 'long' }] }) }] });
    expect(screen.getByRole('group', { name: 'On the page' })).toHaveTextContent('Text around itKim 18,000');
    expect(screen.getByText('Press something that has no name?')).toBeInTheDocument();
  });

  it.each([
    [{ how: 'enter' }, 'Press Enter in “Send”?'], [{ how: 'enter', target: '' }, 'Press Enter here?'], [{ how: 'drop' }, 'Drop “Send”?'], [{ kind: 'outgoing', target: '' }, 'Send this?']
  ] as [Partial<AiAsk>, string][])('says what the AI wants to do: %j', (more, heading) => {
    setup({ items: [{ id: 1, type: 'ask', answer: null, ask: fixtureAsk(more) }] });
    expect(screen.getByText(heading)).toBeInTheDocument();
  });
});
