/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { useRef } from 'react';
import { SvgIcon, close14Svg } from '@/widgets/appModules';
import { describeSitePermissionQuestion, SitePermissionAnswer, SitePermissionQuestion } from '@common/base/sitePermission';
import { useArmedNotice } from './armedNotice';
import styles from './widget.module.scss';

interface PermissionBarProps {
  question: SitePermissionQuestion;
  onAnswer: (answer: SitePermissionAnswer) => void;
}

/** Asks the user about a permission the page wants. Allow and Block wait for `useArmedNotice`. */
export function PermissionBar({ question, onAnswer }: PermissionBarProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const isArmed = useArmedNotice(barRef, question);
  return <div ref={barRef} className={`${styles['window-blocked']} ${styles['permission-bar']}`} role="status">
    <span className={styles['permission-text']}>{describeSitePermissionQuestion(question)}</span>
    <span className={styles['permission-buttons']}>
      <button className={styles['window-blocked-open']} disabled={!isArmed} onClick={() => onAnswer('allow')}>Allow</button>
      <button className={styles['permission-block']} disabled={!isArmed} onClick={() => onAnswer('block')}>Block</button>
      <button className={styles['find-btn']} title="Not now" aria-label="Not now" onClick={() => onAnswer('dismiss')}>
        <SvgIcon svg={close14Svg} className={styles['find-btn-icon']}/>
      </button>
    </span>
  </div>;
}
