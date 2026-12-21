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
import { useExposedAiFunction } from '@/widgets/aiTrigger';
import { TimerCommand } from '@/widgets/timer/aiActions';
import { scheduleBackgroundEnd, takeOverBackgroundEnd } from '@/widgets/timer/backgroundEnd';

const stateKey = 'state';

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

function WidgetComp({id, settings, widgetApi}: WidgetReactComponentProps<Settings>) {
  const { setDynamicTitle, dataStorage, exposeApi } = widgetApi;
  const [endMsecs, setEndMsecs] = useState(0);
  const [pausedLeft, setPausedLeft] = useState<number | null>(null);
  const [mmss, setMmss] = useState(msecsToMMSS(0));

  useEffect(() => {
    takeOverBackgroundEnd(id);
  }, [id]);

  const [restored, setRestored] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const userActedRef = useRef(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const v = await dataStorage.getJson(stateKey) as { endMsecs?: unknown; pausedLeft?: unknown } | undefined;
      if (!cancelled && !userActedRef.current && v && typeof v === 'object') {
        if (typeof v.endMsecs === 'number' && v.endMsecs > Date.now()) {
          setEndMsecs(v.endMsecs);
          setMmss(msecsToMMSS(v.endMsecs - Date.now()));
        } else if (typeof v.pausedLeft === 'number' && v.pausedLeft > 0) {
          setPausedLeft(v.pausedLeft);
          setMmss(msecsToMMSS(v.pausedLeft));
        }
      }
      if (!cancelled) {
        setRestored(true);
      }
    })().catch(() => {
      if (!cancelled) {
        setEndMsecs(0);
        setPausedLeft(null);
        setLoadFailed(true);
      }
    });
    return () => { cancelled = true; };
  }, [dataStorage]);
  useEffect(() => {
    if (restored) {
      dataStorage.setJson(stateKey, { endMsecs, pausedLeft });
    }
  }, [restored, endMsecs, pausedLeft, dataStorage]);

  const msecs = settings.mins*60000

  const endSoundFile = timerEndSoundFilesById[settings.endSound]?.path || '';
  const endSound = useAudioFile(endSoundFile, settings.endSoundVol);

  const endDesktop = settings.endDesktop;
  const endedRef = useRef(false);
  const tick = useCallback(() => {
    if (endedRef.current) {
      return;
    }
    const msecsLeft = endMsecs - Date.now();
    setMmss(msecsToMMSS(msecsLeft));
    if(msecsLeft<=0) {
      endedRef.current = true;
      setEndMsecs(0);
      setPausedLeft(null);
      endSound.play();
      if (endDesktop) {
        showTimeUpNotification(settings.mins);
      }
    }
  }, [endMsecs, endSound, endDesktop, settings.mins])

  const latestRef = useRef({ endMsecs, dataStorage, endSoundFile, endSoundVol: settings.endSoundVol, endDesktop, mins: settings.mins });
  useEffect(() => {
    latestRef.current = { endMsecs, dataStorage, endSoundFile, endSoundVol: settings.endSoundVol, endDesktop, mins: settings.mins };
  });
  useEffect(() => () => {
    const latest = latestRef.current;
    if (latest.endMsecs > 0) {
      scheduleBackgroundEnd(id, latest.endMsecs, () => {
        playSoundFile(latest.endSoundFile, latest.endSoundVol);
        if (latest.endDesktop) {
          showTimeUpNotification(latest.mins);
        }
        latest.dataStorage.setJson(stateKey, { endMsecs: 0, pausedLeft: null });
      });
    }
  }, [id]);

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
  const start = useCallback(() => {
    userActedRef.current = true;
    setEndMsecs(Date.now() + msecs + 500 );
    setPausedLeft(null);
    setMmss(msecsToMMSS(msecs));
  }, [msecs])

  const pause = useCallback(() => {
    userActedRef.current = true;
    const left = Math.max(0, endMsecs - Date.now());
    setPausedLeft(left);
    setMmss(msecsToMMSS(left));
    setEndMsecs(0);
  }, [endMsecs])

  const resume = useCallback(() => {
    userActedRef.current = true;
    if (pausedLeft !== null) {
      setEndMsecs(Date.now() + pausedLeft);
      setPausedLeft(null);
    }
  }, [pausedLeft])

  const reset = useCallback(() => {
    userActedRef.current = true;
    setEndMsecs(0);
    setPausedLeft(null);
  }, [])

  const control = useCallback((command: TimerCommand) => {
    const allowed = !loadFailed && {start: !isActive, pause: isRunning, resume: isPaused, reset: isActive}[command];
    if (allowed) {
      ({start, pause, resume, reset})[command]();
    }
    return allowed;
  }, [loadFailed, isActive, isRunning, isPaused, start, pause, resume, reset]);
  useExposedAiFunction(exposeApi, 'control', control);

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
