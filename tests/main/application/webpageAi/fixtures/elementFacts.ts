/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { noElement } from '@/application/webpageAi/elementFacts';
import { makeFixture } from '@utils/makeFixture';

export const fixtureElementFacts = makeFixture({ ...noElement, tag: 'button', url: 'https://app.test/list' });
