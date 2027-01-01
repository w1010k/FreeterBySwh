/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ActionBarItems } from '@/base/actionBar';
import { canCopyFullText, copyFullText, labelCopyFullText } from './actions';
import { WidgetApi } from '@/widgets/appModules';
import { copyFullTextSvg } from './icons';

/**
 * Takes a function, not the textarea: turning Markdown on or off makes a new element, and the effect that calls this
 * does not run again. A held element would copy the old text.
 */
export function createActionBarItems(getTextArea: () => HTMLTextAreaElement | null, widgetApi: WidgetApi): ActionBarItems {
  return (!getTextArea()) ? [] : [
    {
      enabled: canCopyFullText(),
      icon: copyFullTextSvg,
      id: 'COPY-FULL-TEXT',
      title: labelCopyFullText,
      doAction: async () => {
        const elTextArea = getTextArea();
        if (elTextArea) {
          copyFullText(elTextArea, widgetApi);
        }
      }
    }
  ];
}
