/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { Button, ReactComponent, WidgetReactComponentProps } from '@/widgets/appModules';
import { Settings } from './settings';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import styles from './widget.module.scss';
import { useAudioFile } from '@/widgets/timer/useAudioFile';
import { timerEndSoundFilesById } from '@/widgets/timer/audio/timer-end';
import { msecsToMMSS } from '@/widgets/timer/mmss';
import { useStoredValue } from '@/widgets/storedValue';
import { scheduleBackgroundEnd, takeOverBackgroundEnd } from '@/widgets/timer/backgroundEnd';

const stateKey = 'state';

interface TimerState {
  endMsecs: number;
  pausedLeft: number | null;
}
const idleState: TimerState = { endMsecs: 0, pausedLeft: null };

/** The stored timer. One that ended while the app was closed is idle: no late sound or notification. */
function parseTimerState(stored: unknown): TimerState {
  const { endMsecs, pausedLeft } = (stored && typeof stored === 'object' ? stored : {}) as { endMsecs?: unknown; pausedLeft?: unknown };
  if (typeof endMsecs === 'number' && endMsecs > Date.now()) {
    return { endMsecs, pausedLeft: null };
  }
  return typeof pausedLeft === 'number' && pausedLeft > 0 ? { endMsecs: 0, pausedLeft } : idleState;
}

/** A refused notification is ignored: the sound has already played. */
function showTimeUpNotification(mins: number) {
  if (typeof Notification !== 'undefined') {
    try {
      new Notification('Timer', { body: `Time is up! (${mins} min)` });
    // eslint-disable-next-line no-empty
    } catch {
    }
  }
}

function playSoundFile(file: string, volume: number) {
  if (!file) {
    return;
  }
  const audio = new Audio(file);
  audio.volume = volume / 100;
  Promise.resolve(audio.play()).catch(() => undefined);
}

function WidgetComp({id, env, settings, widgetApi}: WidgetReactComponentProps<Settings>) {
  const { setDynamicTitle, dataStorage } = widgetApi;
  const isPreview = !!env.isPreview;
  const [mmss, setMmss] = useState(msecsToMMSS(0));

  const msecs = settings.mins*60000

  const endSoundFile = timerEndSoundFilesById[settings.endSound]?.path || '';
  const endSound = useAudioFile(endSoundFile, settings.endSoundVol);

  const endDesktop = settings.endDesktop;

  const { value: { endMsecs, pausedLeft }, loadFailed, setValue: setTimer, getValue: getTimer } = useStoredValue<TimerState>({
    dataStorage,
    storageKey: stateKey,
    isPreview,
    initial: idleState,
    parse: parseTimerState,
    onLoad: loaded => {
      if (!isPreview) {
        takeOverBackgroundEnd(id);
      }
      if (loaded !== idleState) {
        setMmss(msecsToMMSS(loaded.pausedLeft ?? loaded.endMsecs - Date.now()));
      }
    },
  });

  const latestRef = useRef({ dataStorage, endSoundFile, endSoundVol: settings.endSoundVol, endDesktop, mins: settings.mins });
  useEffect(() => {
    latestRef.current = { dataStorage, endSoundFile, endSoundVol: settings.endSoundVol, endDesktop, mins: settings.mins };
  });

  /** The interval and the one-off timeout can both see the end: it counts once. */
  const endedRef = useRef(false);
  const tick = useCallback(() => {
    if (endedRef.current) {
      return;
    }
    const msecsLeft = endMsecs - Date.now();
    setMmss(msecsToMMSS(msecsLeft));
    if(msecsLeft<=0) {
      endedRef.current = true;
      setTimer(idleState);
      if (isPreview) {
        return;
      }
      endSound.play();
      if (endDesktop) {
        showTimeUpNotification(settings.mins);
      }
    }
  }, [endMsecs, endSound, endDesktop, settings.mins, isPreview, setTimer])

  useEffect(() => () => {
    const latest = latestRef.current;
    const { endMsecs } = getTimer();
    if (endMsecs > 0 && !isPreview) {
      scheduleBackgroundEnd(id, endMsecs, () => {
        playSoundFile(latest.endSoundFile, latest.endSoundVol);
        if (latest.endDesktop) {
          showTimeUpNotification(latest.mins);
        }
        latest.dataStorage.setJson(stateKey, idleState);
      });
    }
  }, [id, isPreview, getTimer]);

  useEffect(() => {
    if (endMsecs>0) {
      endedRef.current = false;
      const interval = setInterval(tick, 1000);
      const endTimer = setTimeout(tick, Math.min(2 ** 31 - 1, Math.max(0, endMsecs - Date.now())));
      return () => {
        clearInterval(interval);
        clearTimeout(endTimer);
      };
    }
    return undefined;
  }, [endMsecs, tick])

  const isRunning = endMsecs > 0;
  const isPaused = !isRunning && pausedLeft !== null;
  const isActive = isRunning || isPaused;

  useEffect(() => {
    setDynamicTitle(isActive ? mmss : null);
  }, [isActive, mmss, setDynamicTitle])
  useEffect(() => () => setDynamicTitle(null), [setDynamicTitle])

  const totalMmss = useMemo(()=>msecsToMMSS(msecs), [msecs])
  /** Half a second more, so that the first tick does not show two seconds less. */
  const start = useCallback(() => {
    setTimer({ endMsecs: Date.now() + msecs + 500, pausedLeft: null });
    setMmss(msecsToMMSS(msecs));
  }, [msecs, setTimer])

  const pause = useCallback(() => {
    const left = Math.max(0, endMsecs - Date.now());
    setTimer({ endMsecs: 0, pausedLeft: left });
    setMmss(msecsToMMSS(left));
  }, [endMsecs, setTimer])

  const resume = useCallback(() => {
    if (pausedLeft !== null) {
      setTimer({ endMsecs: Date.now() + pausedLeft, pausedLeft: null });
    }
  }, [pausedLeft, setTimer])

  const reset = useCallback(() => setTimer(idleState), [setTimer])

  if (loadFailed) {
    return <div role="alert">Unable to load timer. Restart the app to retry.</div>;
  }
  if (!isActive) {
    return <Button
      onClick={start}
      caption={totalMmss}
      title='Start'
      aria-label={`Start ${totalMmss}`}
      size='Fill'
      className={styles['timer-button']}
    />
  }
  return <div className={styles['timer-run-screen']}>
    <div className={styles['timer-run-screen-mmss']}>{mmss}</div>
    <div className={styles['timer-run-buttons']}>
      {isRunning
        ? <Button caption='Pause' onClick={pause} size='M'/>
        : <Button caption='Resume' onClick={resume} size='M'/>}
      <Button caption='Reset' onClick={reset} size='M'/>
    </div>
  </div>
}

export const widgetComp: ReactComponent<WidgetReactComponentProps<Settings>> = {
  type: 'react',
  Comp: WidgetComp
}
