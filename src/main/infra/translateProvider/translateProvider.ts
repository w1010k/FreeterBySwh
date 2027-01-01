/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { TranslateProvider } from '@/application/interfaces/translateProvider';

export type FetchFn = (url: string, init: { method: string; headers: Record<string, string>; body: string; signal: AbortSignal }) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

/**
 * The free endpoint of browser translation extensions: no key and no SLA. When Google changes it or limits the rate,
 * translation fails and the page stays as it was. The way out is the paid Cloud Translation API (D78).
 */
const endpoint = 'https://translate.googleapis.com/translate_a/t';

/**
 * Measured on 2026-11-12 with 500 sentences of about 60 characters, one round of the widget: 5 requests of 100 at once
 * took 120-190 ms, one after another 510-750 ms, one request of 500 took 170 ms to 3.3 s. So the chunks go at once.
 */
const maxChunkItems = 100;
/** Of the encoded body, where a Korean character takes 9 bytes. 52 KB worked too (2026-11-12). */
const maxChunkBodyBytes = 40000;
/** So a request that hangs (a proxy that drops packets) does not keep the widget waiting: it shows the failure. */
const requestTimeoutMs = 15000;
/** The answers of about 10 rounds of the widget. Kept while the app runs, a few MB at most. */
const maxCacheEntries = 5000;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const namedEntities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' ' };

export function decodeHtmlEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ent: string) => {
    if (ent[0] === '#') {
      const code = ent[1] === 'x' || ent[1] === 'X' ? parseInt(ent.slice(2), 16) : parseInt(ent.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return namedEntities[ent.toLowerCase()] ?? whole;
  });
}

/** A parameter over the byte limit goes alone. `translateMaxTextChars` keeps it near the size that was measured. */
function chunkParams(texts: string[]): string[][] {
  const chunks: string[][] = [];
  let cur: string[] = [];
  let curBytes = 0;
  for (const t of texts) {
    const param = `q=${encodeURIComponent(escapeHtml(t))}`;
    if (cur.length > 0 && (cur.length >= maxChunkItems || curBytes + param.length + 1 > maxChunkBodyBytes)) {
      chunks.push(cur);
      cur = [];
      curBytes = 0;
    }
    cur.push(param);
    curBytes += param.length + 1;
  }
  if (cur.length > 0) {
    chunks.push(cur);
  }
  return chunks;
}

/**
 * One item for each `q`: `[translation, language]` or a string (checked on 2026-11-12). One `q` gives `[[translation,
 * language]]`, and some clients report a flat `[translation, language]`.
 */
function parseReply(body: string, expected: number): string[] {
  let data: unknown = JSON.parse(body);
  if (expected === 1 && Array.isArray(data) && data.length === 2 && typeof data[0] === 'string' && typeof data[1] === 'string') {
    data = [data[0]];
  }
  if (!Array.isArray(data) || data.length !== expected) {
    throw new Error('Unexpected translation reply');
  }
  return data.map(item => {
    const t = Array.isArray(item) ? item[0] : item;
    if (typeof t !== 'string') {
      throw new Error('Unexpected translation reply');
    }
    return decodeHtmlEntities(t);
  });
}

/**
 * Keeps the answers, because a page that sets its text again (a framework, a ticker) asks for the same text over and
 * over. The answers are read before the cache is cut, or an old entry this call needs could be gone. One failed chunk
 * fails the call, and the widget puts the page back.
 */
export function createTranslateProvider(fetchFn: FetchFn): TranslateProvider {
  async function translateChunk(params: string[], targetLang: string): Promise<string[]> {
    const url = `${endpoint}?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&format=html`;
    const res = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.join('&'),
      signal: AbortSignal.timeout(requestTimeoutMs)
    });
    if (!res.ok) {
      throw new Error(`Translation request failed: ${res.status}`);
    }
    return parseReply(await res.text(), params.length);
  }

  const cache = new Map<string, string>();
  const key = (lang: string, text: string) => `${lang}\u0000${text}`;

  return {
    async translate(texts, targetLang) {
      const misses = [...new Set(texts.filter(t => !cache.has(key(targetLang, t))))];
      if (misses.length > 0) {
        const results = (await Promise.all(chunkParams(misses).map(params => translateChunk(params, targetLang)))).flat();
        misses.forEach((t, i) => cache.set(key(targetLang, t), results[i]));
      }
      const out = texts.map(t => cache.get(key(targetLang, t)) as string);
      while (cache.size > maxCacheEntries) {
        cache.delete(cache.keys().next().value as string);
      }
      return out;
    }
  };
}
