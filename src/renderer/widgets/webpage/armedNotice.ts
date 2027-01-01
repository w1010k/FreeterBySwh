/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { RefObject, useEffect, useState } from 'react';

/** No event tells that an element came into view, so it is looked at while there is a notice. */
const checkMs = 100;
const armChecks = 5;

/**
 * True when the notice was in the user's view for half a second: only then its buttons may work. A page can put a notice
 * under a click that was meant for something else, and so can a switch to the tab or the workflow it waited in.
 */
export function useArmedNotice(elRef: RefObject<HTMLElement | null>, notice: object | null): boolean {
  const [armed, setArmed] = useState<object | null>(null);
  useEffect(() => {
    if (!notice) {
      return undefined;
    }
    const isInView = () => !!elRef.current?.checkVisibility({ visibilityProperty: true }) && !elRef.current.closest('[inert]');
    let checksInView = isInView() ? 1 : 0;
    const timer = setInterval(() => {
      checksInView = isInView() ? checksInView + 1 : 0;
      setArmed(checksInView > armChecks ? notice : null);
    }, checkMs);
    return () => {
      clearInterval(timer);
      setArmed(null);
    };
  }, [elRef, notice]);
  return notice !== null && armed === notice;
}
