/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { MoreInfo } from '@/ui/components/basic/moreInfo';
import styles from '../settingsScreen.module.scss';

export interface SettingBlockProps extends React.PropsWithChildren {
  titleForId?: string;
  moreInfo?: string;
  title: string;
}

/** The help icon goes after the label: inside it, the help would become part of the name of the control. */
export const SettingBlock = ({
  titleForId,
  title,
  children,
  moreInfo
}: SettingBlockProps) => (
  <fieldset>
    <label
      htmlFor={titleForId}
    >
      {title}
    </label>
    {moreInfo && <MoreInfo info={moreInfo} className={styles['more-info']}/>}
    <div>
      { children }
    </div>
  </fieldset>
)
