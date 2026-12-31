/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { PermissionSite, SitePermissionAnswer, SitePermissionDecision, SitePermissionKind } from '@common/base/sitePermission';

export interface SitePermissionProvider {
  /** Answers the question main asks about the page of this webview (its `getWebContentsId()`). */
  answer(guestId: number, questionId: number, answer: SitePermissionAnswer): Promise<void>;
  /** Changes what was decided for a site on that page. `null`: ask again next time. */
  change(guestId: number, site: PermissionSite, kind: SitePermissionKind, decision: SitePermissionDecision | null): Promise<void>;
}
