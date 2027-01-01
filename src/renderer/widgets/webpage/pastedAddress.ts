/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { RefObject, useEffect, useEffectEvent } from 'react';
import { isWebUrl } from '@/widgets/webpage/actions';

const localHostRe = /^(?:localhost|\d{1,3}(?:\.\d{1,3}){3}|(?:[a-z0-9-]+\.)+(?:local|lan|internal|corp))(?::\d{1,5})?(?:[/?#]|$)/i;
const siteRe = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+([a-z]{2,}|xn--[a-z0-9-]+)(?::\d{1,5})?([/?#]|$)/i;
/** `www.` or the second level of a country (`co.id`) tells a site, whatever its ending is. */
const surelySiteRe = /^www\.|^[^/?#:]+\.(?:co|com|or|ac|go)\.[a-z]{2}(?:[:/?#]|$)/i;

/**
 * The endings of a site name that is an address without a path too, next to the two letters of a country. Without a
 * path other endings may be a file (`report.pdf`) or code (`Object.keys`).
 */
const siteEndings = new Set('com net org edu gov mil int biz app dev cloud online site shop blog tech xyz news website'.split(' '));
/** What two letters after a dot are more often: the ending of a file (`main.ts:42`), or a field (`user.id`). */
const codeEndings = new Set('cc cs db go gz hs id js kt md mk ml ps py rb rc rs sh tf ts vb xz'.split(' '));

function isSiteEnding(ending: string): boolean {
  return siteEndings.has(ending) || /^xn--/.test(ending) || (ending.length === 2 && !codeEndings.has(ending));
}

/**
 * The address a copied text is, or '' when it is not one for sure. `http(s)://` can be left out, as browsers do when they
 * show an address: an own computer, an IP address or a name of the local network gets `http://`, a site `https://`.
 * Without `http(s)://` only Latin names count, because two Korean sentences joined with a dot look like a site. Not
 * `sanitizeUrl`: it reads `example.com:8080` as a scheme, gives `javascript:` back, and puts `https://` before an IP
 * address, while such devices mostly have `http`.
 */
export function addressIn(text: string): string {
  const address = text.trim();
  if (address === '' || /\s/.test(address)) {
    return '';
  }
  const isLocal = localHostRe.test(address);
  const [, ending, rest] = siteRe.exec(address) ?? [];
  const isSite = ending !== undefined && (rest === '/' || surelySiteRe.test(address) || isSiteEnding(ending.toLowerCase()));
  const url = isLocal ? `http://${address}` : isSite ? `https://${address}` : address;
  return isWebUrl(url) && /^https?:\/\/[^/]/i.test(url) && URL.canParse(url) ? new URL(url).href : '';
}

/**
 * Calls `onAddress` when the user pastes an address while the focus is on `ref` itself. The clipboard is not touched in
 * any other way: the browser hands over what is in it with the paste. Listens on the document, because the `paste` of
 * an element without an input can come from the body. Paste in the menu and Shift+Insert are the same event.
 */
export function usePastedAddress(ref: RefObject<HTMLElement | null>, isOn: boolean, onAddress: (url: string) => void): void {
  const handlePaste = useEffectEvent((e: ClipboardEvent) => {
    const url = ref.current && document.activeElement === ref.current ? addressIn(e.clipboardData?.getData('text/plain') ?? '') : '';
    if (url !== '') {
      e.preventDefault();
      onAddress(url);
    }
  });
  useEffect(() => {
    if (!isOn) {
      return undefined;
    }
    const onPaste = (e: ClipboardEvent) => handlePaste(e);
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [isOn]);
}
