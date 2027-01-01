/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const localhostWithPortRe = /^localhost:\d{1,5}(?:[/?#]|$)/i;

/**
 * Returns the url when it parses, else the url with `defPrefix`, else ''. `localhost:<port>` parses as a url with the
 * scheme "localhost:", so it gets `http://` instead (a local dev server, as browsers treat it). Other `host:port` forms
 * are left alone: they look like a scheme (tel:123456). What it returns always parses with `new URL()`, since callers
 * parse it again; a port out of range gives an empty string.
 */
export function sanitizeUrl(url: string, defPrefix: string = 'https://'): string {
  url = url.trim();
  if (localhostWithPortRe.test(url)) {
    const localUrl = 'http://' + url;
    return URL.canParse(localUrl) ? localUrl : '';
  }
  try {
    new URL(url);
    return url;
  } catch (e) {
    try {
      const prefixedUrl = defPrefix + url;
      new URL(prefixedUrl);
      return prefixedUrl;
    } catch (e) {
      return '';
    }
  }
}
