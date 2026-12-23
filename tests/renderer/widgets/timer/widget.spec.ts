/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Settings } from '@/widgets/timer/settings';
import widgetType from '@/widgets/timer'
import { act, screen } from '@testing-library/react';
import { SetupWidgetSutOptional, setupWidgetSut } from '@tests/widgets/setupSut'
import { fixtureSettings } from './fixtures';

function setupTimerWidgetSut(settings: Settings, optional?: SetupWidgetSutOptional) {
  const { comp, ...rest } = setupWidgetSut(widgetType, settings, optional);
  return {
    comp,
    ...rest
  }
}

jest.useFakeTimers()

describe('Timer Widget', () => {
  it('stops a timer started before a failed restore hides its controls', async () => {
    let rejectRead!: (error: Error) => void;
    const getJson = jest.fn(() => new Promise((_resolve, reject) => { rejectRead = reject; }));
    const setDynamicTitle = jest.fn();
    const setIntervalSpy = jest.spyOn(global, 'setInterval');
    const clearIntervalSpy = jest.spyOn(global, 'clearInterval');
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({ mins: 1 }), {
      mockWidgetApi: { setDynamicTitle, dataStorage: { getJson, setJson: jest.fn() } }
    });
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: /start/i }));
    expect(setDynamicTitle).toHaveBeenLastCalledWith('01:00');
    await act(async () => { rejectRead(new Error('EACCES')); });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(setDynamicTitle).toHaveBeenLastCalledWith(null);
    expect(clearIntervalSpy).toHaveBeenCalledWith(setIntervalSpy.mock.results[0].value);
    setIntervalSpy.mockRestore();
    clearIntervalSpy.mockRestore();
  });
  it('does not overwrite unread timer state after a storage read failure', async () => {
    const setJson = jest.fn();
    setupTimerWidgetSut(fixtureSettings({}), { mockWidgetApi: { dataStorage: {
      getJson: jest.fn().mockRejectedValue(new Error('EACCES')), setJson
    } } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load timer');
    expect(screen.queryByRole('button', { name: /start/i })).not.toBeInTheDocument();
    expect(setJson).not.toHaveBeenCalled();
  });

  it('should render "05:00", if mins=5', () => {
    setupTimerWidgetSut(fixtureSettings({ mins: 5 }));

    expect(screen.getByText('05:00')).toBeInTheDocument();
  })

  it('should render "90:00", if mins=90', () => {
    setupTimerWidgetSut(fixtureSettings({ mins: 90 }));

    expect(screen.getByText('90:00')).toBeInTheDocument();
  })

  it('should render Start button, if not started', () => {
    setupTimerWidgetSut(fixtureSettings({}));

    expect(screen.getByRole('button', { name: /start/i })).toBeInTheDocument();
  })

  it('should not render Start button, after start', async () => {
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({}));
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('button', { name: /start/i }));

    expect(screen.queryByRole('button', { name: /start/i })).not.toBeInTheDocument();
  })

  it('should not render Reset button, if not started', async () => {
    setupTimerWidgetSut(fixtureSettings({}));

    expect(screen.queryByRole('button', { name: /reset/i })).not.toBeInTheDocument();
  })

  it('should render Reset button after start', async () => {
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({}));
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('button', { name: /start/i }));

    expect(screen.getByRole('button', { name: /reset/i })).toBeInTheDocument();
  })

  it('should not render Reset button after reset', async () => {
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({}));
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('button', { name: /start/i }));
    await user.click(screen.getByRole('button', { name: /reset/i }));

    expect(screen.queryByRole('button', { name: /reset/i })).not.toBeInTheDocument();
  })

  it('should not update MM:SS, if not started', () => {
    setupTimerWidgetSut(fixtureSettings({ mins: 90 }));

    act(() => jest.advanceTimersByTime(5000));

    expect(screen.getByText('90:00')).toBeInTheDocument();

    act(() => jest.advanceTimersByTime(5000));

    expect(screen.getByText('90:00')).toBeInTheDocument();
  })

  it('should update MM:SS, after start', async () => {
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({ mins: 90 }));
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: /start/i }));

    act(() => jest.advanceTimersByTime(5000));

    expect(screen.queryByText('90:00')).not.toBeInTheDocument();
    expect(screen.getByText('89:55')).toBeInTheDocument();

    act(() => jest.advanceTimersByTime(5000));

    expect(screen.getByText('89:50')).toBeInTheDocument();
  })

  it('should reset MM:SS, after reset', async () => {
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({ mins: 90 }));
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: /start/i }));

    act(() => jest.advanceTimersByTime(5000));

    expect(screen.getByText('89:55')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /reset/i }));

    expect(screen.queryByText('89:55')).not.toBeInTheDocument();
    expect(screen.getByText('90:00')).toBeInTheDocument();
  })

  it('should not update MM:SS after reset', async () => {
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({ mins: 90 }));
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: /start/i }));

    act(() => jest.advanceTimersByTime(5000));

    expect(screen.getByText('89:55')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /reset/i }));

    expect(screen.getByText('90:00')).toBeInTheDocument();

    act(() => jest.advanceTimersByTime(5000));

    expect(screen.getByText('90:00')).toBeInTheDocument();
  })

  it('should correctly stop when timer ends', async () => {
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({ mins: 5 }));
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: /start/i }));

    act(() => jest.advanceTimersByTime(295000));

    expect(screen.getByText('00:05')).toBeInTheDocument();

    act(() => jest.advanceTimersByTime(5000));

    expect(screen.getByText('00:00')).toBeInTheDocument();

    act(() => jest.advanceTimersByTime(1000));

    expect(screen.getByText('05:00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /start/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /reset/i })).not.toBeInTheDocument();

    act(() => jest.advanceTimersByTime(5000));

    expect(screen.getByText('05:00')).toBeInTheDocument();
  })

  it('should show a desktop notification when the timer ends and endDesktop is on', async () => {
    const notification = jest.fn();
    (window as unknown as { Notification: jest.Mock }).Notification = notification;
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({ mins: 5, endDesktop: true }));
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: /start/i }));

    act(() => jest.advanceTimersByTime(301000));

    expect(notification).toHaveBeenCalledTimes(1);
    delete (window as unknown as { Notification?: jest.Mock }).Notification;
  })

  it('ends at the end time itself, not at the next one-second tick, and only once', async () => {
    const notification = jest.fn();
    (window as unknown as { Notification: jest.Mock }).Notification = notification;
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({ mins: 1, endDesktop: true }));
    await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: /start/i }));

    act(() => jest.advanceTimersByTime(60600));
    expect(notification).toHaveBeenCalledTimes(1);

    act(() => jest.advanceTimersByTime(3000));
    expect(notification).toHaveBeenCalledTimes(1);
    delete (window as unknown as { Notification?: jest.Mock }).Notification;
  })

  it('should not show a desktop notification when endDesktop is off', async () => {
    const notification = jest.fn();
    (window as unknown as { Notification: jest.Mock }).Notification = notification;
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({ mins: 5, endDesktop: false }));
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: /start/i }));

    act(() => jest.advanceTimersByTime(301000));

    expect(notification).not.toHaveBeenCalled();
    delete (window as unknown as { Notification?: jest.Mock }).Notification;
  })

  describe('when the widget unmounts while running (Memory Saver)', () => {
    const startAndUnmount = async (widgetId: string, endDesktop = true) => {
      const notification = jest.fn();
      (window as unknown as { Notification: jest.Mock }).Notification = notification;
      const setJson = jest.fn();
      const { comp, userEvent } = setupTimerWidgetSut(fixtureSettings({ mins: 1, endDesktop }), {
        widgetId,
        mockWidgetApi: { dataStorage: { getJson: jest.fn().mockResolvedValue(undefined), setJson } }
      });
      await act(async () => undefined);
      await userEvent.setup({ delay: null }).click(screen.getByRole('button', { name: /start/i }));
      comp.unmount();
      setJson.mockClear();
      return { notification, setJson };
    };
    afterEach(() => {
      delete (window as unknown as { Notification?: jest.Mock }).Notification;
    });

    it('notifies at the end time and saves the idle state', async () => {
      const { notification, setJson } = await startAndUnmount('T-BG-1');

      act(() => jest.advanceTimersByTime(59000));
      expect(notification).not.toHaveBeenCalled();

      act(() => jest.advanceTimersByTime(2000));
      expect(notification).toHaveBeenCalledTimes(1);
      expect(setJson).toHaveBeenCalledWith('state', { endMsecs: 0, pausedLeft: null });
    });

    it('leaves the end to the widget again when it mounts before the end time', async () => {
      const { notification } = await startAndUnmount('T-BG-2');
      setupTimerWidgetSut(fixtureSettings({ mins: 1, endDesktop: true }), {
        widgetId: 'T-BG-2',
        mockWidgetApi: { dataStorage: { getJson: jest.fn().mockResolvedValue({ endMsecs: Date.now() + 60500, pausedLeft: null }), setJson: jest.fn() } }
      });
      await act(async () => undefined);

      act(() => jest.advanceTimersByTime(59000));
      expect(notification).not.toHaveBeenCalled();
      act(() => jest.advanceTimersByTime(2000));
      act(() => jest.advanceTimersByTime(2000));

      expect(notification).toHaveBeenCalledTimes(1);
    });

    it('still ends on time when the widget mounts and unmounts again before its stored state is read', async () => {
      const { notification } = await startAndUnmount('T-BG-4');
      const { comp } = setupTimerWidgetSut(fixtureSettings({ mins: 1, endDesktop: true }), {
        widgetId: 'T-BG-4',
        mockWidgetApi: { dataStorage: { getJson: jest.fn(() => new Promise(() => undefined)), setJson: jest.fn() } }
      });
      comp.unmount();

      act(() => jest.advanceTimersByTime(61000));

      expect(notification).toHaveBeenCalledTimes(1);
    });

    it('does nothing for a deleted widget', async () => {
      const { notification, setJson } = await startAndUnmount('T-BG-3');

      widgetType.onDeleted?.('T-BG-3');
      act(() => jest.advanceTimersByTime(61000));

      expect(notification).not.toHaveBeenCalled();
      expect(setJson).not.toHaveBeenCalled();
    });
  });

  describe('in the Widget Settings preview', () => {
    const setupPreview = async (widgetId: string) => {
      const notification = jest.fn();
      (window as unknown as { Notification: jest.Mock }).Notification = notification;
      const setJson = jest.fn();
      const sut = setupTimerWidgetSut(fixtureSettings({ mins: 1, endDesktop: true }), {
        widgetId,
        env: { area: 'shelf', isPreview: true },
        mockWidgetApi: { dataStorage: { getJson: jest.fn(async () => ({ endMsecs: Date.now() + 30000, pausedLeft: null })), setJson } }
      });
      await act(async () => undefined);
      return { ...sut, notification, setJson };
    };
    afterEach(() => {
      delete (window as unknown as { Notification?: jest.Mock }).Notification;
    });

    it('does not ring at the end, since the widget itself rings', async () => {
      const { notification, setJson } = await setupPreview('T-PRE-1');
      expect(screen.getByText('00:30')).toBeInTheDocument();

      act(() => jest.advanceTimersByTime(31000));

      expect(screen.getByRole('button', { name: /start/i })).toBeInTheDocument();
      expect(notification).not.toHaveBeenCalled();
      expect(setJson).not.toHaveBeenCalled();
    });

    it('leaves no background end and no stored state behind when the dialog closes', async () => {
      const { comp, notification, setJson } = await setupPreview('T-PRE-2');

      comp.unmount();
      act(() => jest.advanceTimersByTime(31000));

      expect(notification).not.toHaveBeenCalled();
      expect(setJson).not.toHaveBeenCalled();
    });
  });

  it('should restore a running timer from dataStorage on mount', async () => {
    const getJson = jest.fn(async () => ({ endMsecs: Date.now() + 60500, pausedLeft: null }));
    setupTimerWidgetSut(fixtureSettings({}), { mockWidgetApi: { dataStorage: { getJson, setJson: jest.fn() } } });

    await act(async () => undefined);

    expect(screen.getByText('01:00')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /pause/i })).toBeInTheDocument();
  })

  it('should restore a paused timer, and idle when the saved timer already expired', async () => {
    const getJson = jest.fn(async () => ({ endMsecs: 0, pausedLeft: 30000 }));
    setupTimerWidgetSut(fixtureSettings({}), { mockWidgetApi: { dataStorage: { getJson, setJson: jest.fn() } } });
    await act(async () => undefined);
    expect(screen.getByText('00:30')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resume/i })).toBeInTheDocument();
  })

  it('should idle when the saved timer expired while the app was closed', async () => {
    const getJson = jest.fn(async () => ({ endMsecs: Date.now() - 1000, pausedLeft: null }));
    setupTimerWidgetSut(fixtureSettings({ mins: 25 }), { mockWidgetApi: { dataStorage: { getJson, setJson: jest.fn() } } });
    await act(async () => undefined);
    expect(screen.getByRole('button', { name: /start/i })).toBeInTheDocument();
  })

  it('should persist the timer state when it changes', async () => {
    const setJson = jest.fn();
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({ mins: 5 }), {
      mockWidgetApi: { dataStorage: { getJson: jest.fn(async () => undefined), setJson } }
    });
    await act(async () => undefined);
    const user = userEvent.setup({ delay: null });

    await user.click(screen.getByRole('button', { name: /start/i }));

    const lastState = setJson.mock.calls[setJson.mock.calls.length - 1];
    expect(lastState[0]).toBe('state');
    expect(lastState[1].endMsecs).toBeGreaterThan(Date.now());
  })

  it('should pause (freezing the remaining time) and resume from where it left off', async () => {
    const { userEvent } = setupTimerWidgetSut(fixtureSettings({ mins: 90 }));
    const user = userEvent.setup({ delay: null });
    await user.click(screen.getByRole('button', { name: /start/i }));

    act(() => jest.advanceTimersByTime(5000));
    expect(screen.getByText('89:55')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /pause/i }));
    act(() => jest.advanceTimersByTime(10000));
    expect(screen.getByText('89:55')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /resume/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /resume/i }));
    act(() => jest.advanceTimersByTime(5000));
    expect(screen.getByText('89:50')).toBeInTheDocument();
  })
})
