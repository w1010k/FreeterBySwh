/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import clsx from 'clsx';
import { UnreadBadge as UnreadBadgeData } from '@/base/unread';
import styles from './unreadBadge.module.scss';

/** Hidden from assistive technology: the element it sits on says `badge.label` in its own name. */
export function UnreadBadge({ badge, className }: { badge: UnreadBadgeData; className?: string }) {
  return <span
    aria-hidden="true"
    className={clsx(styles['unread-badge'], badge.text === '' && styles['is-dot'], badge.urgent && styles['is-urgent'], className)}
  >{badge.text}</span>;
}
