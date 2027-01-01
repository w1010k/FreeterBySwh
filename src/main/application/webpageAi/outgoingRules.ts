/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

export type OutgoingChannel = 'http' | 'ws' | 'bc';

/** One thing that leaves the page: an HTTP request, a WebSocket or data channel message (`ws`), or one to other tabs (`bc`). */
export interface OutgoingMessage {
  channel: OutgoingChannel;
  method?: string;
  url: string;
  data: string | Buffer;
}

/**
 * `background`: also leaves while nobody does anything. `draft`: text being written. `uiState`: how the page looks.
 * `content`: holds text that was typed on the page.
 */
export type OutgoingClass = 'background' | 'read' | 'draft' | 'uiState' | 'write' | 'content' | 'unknown';

export interface Outgoing {
  cls: OutgoingClass;
  why: string;
  /** The same for messages of the same kind: their names and shape, without their values. */
  key: string;
  /** What the message calls itself: the path, and the values of `type`, `op`, `method` and the like. */
  names: readonly string[];
  /**
   * Its name may read or do something. `select`: it is no more than `select` and a noun (`selectUser`), which reads when the name of
   * the button reads too. `deed`: it also has a word that does something (`selectApprove`).
   */
  unclear?: 'select' | 'deed';
}

/** The reason of a message that only marks something as read. */
export const marksRead = 'Marks as read';
/** The reason of a GET that is held for its address. */
export const deedInAddress = 'Its address says that it changes something';

const set = (words: string) => new Set(words.split(/\s+/));

const readWords = set('ping pong heartbeat hb keepalive alive ack subscribe unsubscribe sub unsub get fetch load list query search find lookup history view views viewed read seen mark markread typing presence status watch unwatch focus blur visible visibility cursor select scroll page paginate count counts info detail details members preview suggest suggestions autocomplete resume hello init connect handshake auth identify track tracking metric metrics log logs telemetry analytics stats statistics poll refresh listen unlisten peek browse filter sort inquiry lazy request-members');
const writeWords = set('send sent post publish create add insert delete del remove rm destroy purge erase trash update edit modify set submit approve reject deny pay charge transfer withdraw invite kick ban share forward react vote upload commit apply save archive leave accept decline execute exec confirm cancel close revoke assign merge reply write put patch rename import start stop broadcast notify deploy publishnow checkout purchase buy book reserve sign finalize launch terminate reset clear empty enable disable grant transact mutate change replace schedule retry run trigger dispatch emit unsend pin unpin mute block report join register request resolve complete finish toggle');
const nounWords = set('message messages msg chat comment comments order orders transaction transactions payment payments note notes post posts mail email mails invitation reaction reactions event');
const draftWords = set('draft drafts autosave typing cursor selection awareness presence compose composing');
const readFirstWords = set('get fetch load list query search find lookup read view watch count subscribe unsubscribe sub unsub ping preview refresh mark seen select retrieve browse sync pop goto');

const isId = (part: string) => /^\d+$|^[0-9a-f-]{8,}$/i.test(part);
const withoutIds = (text: string) => text.replace(/[0-9a-f-]{8,}|\d+/gi, '#');
const last = <T>(list: readonly T[]): T | undefined => list[list.length - 1];
const nameParts = (name: string) => name.split(/[./:#]+/).filter(Boolean);

function wordsOf(text: string): string[] {
  return text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').toLowerCase().split(/[^a-z가-힣]+/).filter(Boolean);
}

/** They destroy something, wherever they stand in a name. */
const destroys = /^(delete|del|remove|erase|destroy|purge|wipe|unsubscribe|logout|signout)$/;
/** They do something only when the address also says to what: `/pay` is a page, `/orders/3/pay` may pay. */
const does = /^(send|approve|reject|pay|publish|submit|execute|transfer|withdraw|cancel|terminate|confirm|accept|decline|deactivate|revoke)$/;
/** They may open a form as well, so they count only for a script that does it (`write_ok.php`). */
const saves = /^(write|insert|update|modify|edit|save|add|create|regist|register|reply|join|apply|vote|buy|order)$/;
/** What ends a name that only shows something: a form or a window for it, or for the weaker verbs also a page about it. */
const showsOnly = /^(form|preview|guide|help|popup|modal|dialog|confirmation)$/;
const tellsAbout = /^(policy|policies|reasons?|options?|page|view|faq)$/;
const listsOnly = /^(status|info|list|lists|history|counts?|log|logs|detail|details|result|results|search)$/;
/** At the end of a name they only say how, or in which form the answer comes. */
const aside = /^(ok|proc|process|exec|action|do|ajax|json|xml|excel|paging|submit|all|selected|multi)$/;
/** The word that ends a name, with what stands behind it when that is only an aside: `delete_ok` gives both. */
function endOf(words: readonly string[]): readonly string[] {
  const rest = words.slice(0, -1);
  return rest.length > 0 && aside.test(words[words.length - 1]) ? [...endOf(rest), words[words.length - 1]] : words.slice(-1);
}

/** `select`: `select` and a noun. */
type NameSense = 'write' | 'read' | 'noun' | 'unclear' | 'select' | null;
const isUnclear = (sense: NameSense): boolean => sense === 'unclear' || sense === 'select';

/** They name a place or a choice as well: `listDelete.do` deletes from the list. `get` and the like only read. */
const readsOrPlace = /^(select|list|search|view|browse|read|sync|pop|goto|refresh)$/;
/** They are often nouns: `listReply` lists the replies. */
const alsoNoun = /^(reply|join|apply|vote|buy|order|post|set|report|request|book|schedule|share|change|block|start|stop|run|sign|purchase|import|grant|invite|upload|charge)$/;
/** What a query picks by, and what nothing happens to when it is selected. With another noun `select` may choose something: `selectPlan`. */
const queryEnd = /^(one|recent|latest|data|codes?|tree|total|cnt|board|article|notice|menu|dept|category|stats|files?|tab|cells?|row|range|channel)$/;

/** `deleteList` and `boardDeleteView` may delete what is in the list or on the page, or show what was deleted. */
const mayDeleteShown = (words: readonly string[]): boolean => /^(lists?|view|page)$/.test(last(words) ?? '') && words.some(word => destroys.test(word));

/**
 * What a name that starts with a word for reading does. `null`: it does not start with one. This is the only place that says so,
 * for every channel and for the address of a GET. `markAsPaid`, `subscribeToPlan`, `getAndDelete` and `selectDelete` change
 * something. `selectApprove` may read or do it, so it is unclear. So is `selectPlan`, told as `select`.
 */
function startReads(words: readonly string[]): 'read' | 'write' | 'unclear' | 'select' | null {
  const [first, ...rest] = words;
  if (!readFirstWords.has(first)) {
    return null;
  }
  const verbs = endOf(rest);
  const destroysAtEnd = verbs.some(word => destroys.test(word));
  if (destroysAtEnd && (/^(count|preview)$/.test(first) || /^(for|is)$/.test(rest[rest.length - verbs.length - 1]))) {
    return 'read';
  }
  if (destroysAtEnd || words.some((word, i) => /^(and|or|then)$/.test(word) && writeWords.has(words[i + 1]))) {
    return 'write';
  }
  if (first === 'mark') {
    return rest.length === 0 || rest.some(word => /^(read|unread|seen|viewed|visited)$/.test(word)) ? 'read' : 'write';
  }
  if (/^(un)?sub(scribe)?$/.test(first) && rest.some(word => /^(plan|plans|premium|pro|paid|billing|membership|product|newsletter|news|marketing|service|mail|mails|email|emails|price|payment)$/.test(word))) {
    return 'write';
  }
  if (readsOrPlace.test(first) && mayDeleteShown(rest)) {
    return 'unclear';
  }
  const [end = ''] = verbs;
  if (!readsOrPlace.test(first) || [showsOnly, tellsAbout, listsOnly].some(re => re.test(end))) {
    return 'read';
  }
  const isDeed = (word: string) => does.test(word) || ((saves.test(word) || writeWords.has(word)) && !alsoNoun.test(word));
  const beforeEnd = queryEnd.test(end) ? rest.slice(-verbs.length - 1, -verbs.length) : [];
  if (rest.some(word => destroys.test(word) || /^(approve|reject|move)$/.test(word)) || [...verbs, ...beforeEnd].some(isDeed)) {
    return 'unclear';
  }
  const isQuery = rest.every(word => aside.test(word)) || queryEnd.test(end) || rest.includes('by');
  return first === 'select' && !isQuery ? 'select' : 'read';
}

const runs = /^(ok|proc|process|exec|action)$/;

/**
 * What a name (a part of the path, or what a query calls the action) says that it does. A word that destroys counts at
 * either end of the name. The others do not in the name of a list or a history (`cancelList.do`).
 */
function deedOf(name: string): 'destroys' | 'does' | null {
  const words = wordsOf(name);
  const [first, second = ''] = words;
  const end = last(words) ?? '';
  const sense = startReads(words);
  const onlyReads = /^(can|is|has|should|check)$/.test(first) || (!destroys.test(first) && (sense === 'read' || (isUnclear(sense) && !runs.test(end))));
  if (words.length === 0 || words.length > 5 || showsOnly.test(end) || onlyReads) {
    return null;
  }
  const verbs = [first, ...endOf(words), first === 'log' || first === 'sign' ? first + second : ''];
  if (verbs.some(word => destroys.test(word))) {
    return 'destroys';
  }
  const isDone = verbs.some(word => does.test(word)) || (runs.test(end) && words.some(word => saves.test(word)));
  return isDone && !words.some(word => listsOnly.test(word) || tellsAbout.test(word)) ? 'does' : null;
}

/** A part of a path that names a thing by a number or a code: `3`, `A-1023`, `usr_8f2k`, `3,4,5`. */
const isThing = (part: string) => /^[\d,]+$|^[0-9a-f-]{12,}$/i.test(part) || (/\d/.test(part) && !part.includes('.') && !/^v\d+$/i.test(part) && deedOf(part) === null);

/**
 * What a name such as `chat.postMessage` or `/api/v3/loadPageChunk` says it does. The first word of its last part decides.
 * `/plans/3/select` may choose that plan, and `/cart/delete/selectAll` deletes what is selected.
 */
export function senseOf(name: string): NameSense {
  const tail = (last(name.split('/')) ?? '').split('.');
  const tailWords = wordsOf(last(tail) ?? '');
  if (tail.length > 1 && /[a-z]{3,}s$/i.test(last(tail) ?? '') && tailWords.length === 1 && !writeWords.has(tailWords[0])) {
    return 'read';
  }
  const parts = nameParts(name);
  for (let i = parts.length - 1; i >= Math.max(0, parts.length - 2); i--) {
    const words = wordsOf(parts[i]);
    if (words.length === 0 || isId(parts[i])) {
      continue;
    }
    if (words[0] === 'un' && words[1]) {
      words.splice(0, 2, 'un' + words[1]);
    }
    const reads = startReads(words);
    if (reads !== null) {
      const before = parts[i - 1] ?? '';
      const isBare = words[0] === 'select' && words.slice(1).every(word => aside.test(word) || word === 'one');
      const isAfterDeed = destroys.test(before) || does.test(before);
      return (isBare && (i < parts.length - 1 || isThing(before) || isAfterDeed)) || (reads === 'select' && isAfterDeed) ? 'unclear' : reads;
    }
    if (writeWords.has(words[0])) {
      return 'write';
    }
    if (mayDeleteShown(words)) {
      return 'unclear';
    }
    if (readWords.has(words[words.length - 1])) {
      return 'read';
    }
    if (words.some(word => writeWords.has(word))) {
      return 'write';
    }
    if (words.some(word => readWords.has(word))) {
      return 'read';
    }
    if (i === parts.length - 1 && words.some(word => nounWords.has(word))) {
      return 'noun';
    }
  }
  return null;
}

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const isJsonObject = (value: Json | undefined): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);
const isBranch = (value: Json | undefined): value is Json[] | JsonObject => typeof value === 'object' && value !== null;

/** JSON, also behind the numbers socket.io puts before it (`42["event",{…}]`). */
function parseJson(text: string): Json | undefined {
  const prefix = /^\d{1,3}(?:\/[^,]*,)?(?=[[{])/.exec(text)?.[0] ?? '';
  try {
    return JSON.parse(text.slice(prefix.length));
  } catch {
    return undefined;
  }
}

const nameKey = /^(type|t|op|event|evt|e|action|act|method|m|cmd|command|name|kind|verb|operation|operationname|eventtype|msgtype|msg_type|call|fn|func|rpc|proc|procedure|service|intent|route|topic|endpoint)$/i;
/** They name the action for sure, so they can also tell that a message reads. For a deed every key counts: `deedKey`. */
const actionKey = /^(action|act|cmd|command|op|operation|operationname|method|mode|func|rpc|call|proc)$/i;
const actionParams = ['action', 'cmd', 'method', 'op', 'mode', 'act'];
/**
 * What a query, a form or a body may call the action, in a GET as in a POST. These only tell of a deed: `flag=view` beside a write
 * does not make it a read.
 */
const deedKey = /^(action|act|actn?|cmd|command|method|op|oper|operation|do|task|proc|func|function|rpc|call)$/i;
/** These name a screen or a state as well: `mode=modify` opens a form, and `flag=cancel` lists what was cancelled. */
const stateKey = /^(mode|flag|job|process)$/i;
const isIdent = (value: Json | undefined): value is string => (
  typeof value === 'string' && value.length > 0 && value.length <= 80 && !/\s/.test(value) && /[a-z]/i.test(value)
);

function collectNames(value: Json, keys: RegExp, depth = 0, out: string[] = []): string[] {
  if (depth > 4 || !isBranch(value)) {
    return out;
  }
  if (Array.isArray(value)) {
    const [head] = value;
    if (depth <= 1 && isIdent(head)) {
      out.push(head);
    } else if (depth === 0 && typeof head === 'string' && /^\d*$/.test(head)) {
      out.push(...value.slice(1, 6).filter(isIdent).filter(item => !/:\w*\d/.test(item)));
    }
    if (depth <= 1 && typeof head === 'number') {
      out.push(...value.slice(1, 4).filter(isIdent));
    }
    value.slice(0, 20).forEach(item => collectNames(item, keys, depth + 1, out));
    return out;
  }
  for (const [key, item] of Object.entries(value)) {
    if (/^msg$/i.test(key) && typeof item === 'string' && /^(sub|unsub|method|connect|ping|pong|ready|nosub)$/i.test(item)) {
      out.push(item);
    } else if (keys === nameKey && /^(c|k|o|code|cd)$/i.test(key) && typeof item === 'string' && /^[A-Za-z][A-Za-z_.-]{1,24}$/.test(item)) {
      out.push(item);
    } else if (keys.test(key)) {
      if (isIdent(item)) {
        out.push(item);
      } else if (typeof item === 'number') {
        out.push('#' + key + item);
      }
    } else if (isBranch(item)) {
      collectNames(item, keys, depth + 1, out);
    }
  }
  return out;
}

function namedValue(key: string, value: Json): boolean {
  const isNamed = nameKey.test(key) || (typeof value === 'string' && key.length <= 2 && /^[A-Z]{2,5}\d{2,4}$/.test(value)) || /^(c|k|o|op|code|cmd)$/.test(key);
  return isNamed && value !== null && !isBranch(value) && String(value).length <= 40;
}

function shapeOf(value: Json, depth = 0): string {
  if (value === null) {
    return 'n';
  }
  if (Array.isArray(value)) {
    if (depth === 0 && value.length <= 8) {
      return `[${value.map(item => (isIdent(item) && item.length <= 40 ? withoutIds(item) : shapeOf(item, 1))).join(',')}]`;
    }
    return `[${value.length > 0 ? shapeOf(value[0], depth + 1) : ''}]`;
  }
  if (typeof value === 'object') {
    return depth > 3 ? '{}' : `{${Object.keys(value).sort()
      .map(key => `${key}:${namedValue(key, value[key]) ? JSON.stringify(value[key]) : shapeOf(value[key], depth + 1)}`).join(',')}}`;
  }
  return (typeof value)[0];
}

function stringsIn(value: Json): string[] {
  if (typeof value === 'string') {
    return [value];
  }
  return isBranch(value) ? Object.values(value).flatMap(stringsIn) : [];
}

/** The fields of a form, also of one sent as multipart. */
function formValues(text: string): URLSearchParams | null {
  if (text.startsWith('--')) {
    return new URLSearchParams([...text.matchAll(/; name="([^"]*)"[^\r\n]*\r?\n(?:[^\r\n]+\r?\n)*\r?\n([\s\S]*?)\r?\n--/g)].map(([, name, value]) => [name, value]));
  }
  return /=/.test(text) ? new URLSearchParams(text) : null;
}

/**
 * Does the message hold something of `typed`, the text that was on the page? Looks in JSON, forms, URL encoding and
 * binary data.
 */
function holdsTyped(data: string | Buffer, json: Json | undefined, typed: readonly string[]): boolean {
  const texts = typed.map(text => text.trim()).filter(Boolean);
  if (texts.length === 0) {
    return false;
  }
  const hay = typeof data === 'string' ? data : `${data.toString('utf8')}\n${data.toString('utf16le')}`;
  const holds = (text: string) => hay.includes(text) || hay.includes(JSON.stringify(text).slice(1, -1))
    || hay.includes(encodeURIComponent(text)) || hay.includes(encodeURIComponent(text).replace(/%20/g, '+'));
  if (texts.some(text => text.length >= 4 && holds(text))) {
    return true;
  }
  if (typeof data !== 'string') {
    return false;
  }
  const lettersOf = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '');
  if (texts.some(text => lettersOf(text).length >= 6 && lettersOf(text) !== text && lettersOf(data).includes(lettersOf(text)))) {
    return true;
  }
  return (json !== undefined && stringsIn(json).some(text => texts.includes(text.trim())))
    || [...formValues(data)?.values() ?? []].some(value => texts.includes(value.trim()));
}

const structureKey = /^(id|ids|uuid|type|table|pointer|space_?id|user_?id|block_?id|request_?id|req|transactions?|operations?|ops?|command|cmd|path|args?|value|values|data|payload|debug|version|v|ts|time|timestamp|updated_?at|at|parent|list|key|record|records|token|t|n|c|r|activity|notification|space_user|user|channel|thread|peer|page|block|set|update|patch|put|true|false|user_?action|action|unsaved_?transactions|\w+_id)$/i;
const seenKey = /^(is_?)?(un)?(read|seen|viewed|visited|visits?|last_?(read|seen|visited|viewed)(_?(at|time|id|ts))?|read_?(at|time|state|status)|mark_?(as_?)?read|recently?_?(viewed|visited)?\w*|visited_?at)$/i;

/**
 * Does it change nothing but what was read or visited? One other field, and it does not. Not asked about: opening it by
 * hand marks it as well.
 */
function onlyMarksSeen(json: Json): boolean {
  let marks = false;
  let changesMore = false;
  const walk = (value: Json, key: string, depth: number): void => {
    if (changesMore || depth > 8) {
      return;
    }
    if (Array.isArray(value)) {
      value.forEach(item => walk(item, key, depth + 1));
    } else if (isJsonObject(value)) {
      for (const [name, item] of Object.entries(value)) {
        if (seenKey.test(name)) {
          marks = true;
          if (isBranch(item)) {
            walk(item, name, depth + 1);
          }
        } else if (structureKey.test(name) || /^[0-9a-f-]{6,}$|\d/i.test(name)) {
          walk(item, name, depth + 1);
        } else {
          changesMore = true;
        }
      }
    } else if (typeof value === 'string') {
      if (seenKey.test(value) || /^page_(visit|view)s?$/i.test(value)) {
        marks = true;
      } else if (/^path$/i.test(key) && !structureKey.test(value) && !/\d/.test(value)) {
        changesMore = true;
      } else if (/^(command|cmd|op|action|type)$/i.test(key) && !/^(set|update|patch|put)$/i.test(value) && !/[.\d]/.test(value)
        && writeWords.has(wordsOf(value)[0])) {
        changesMore = true;
      }
    }
  };
  walk(json, '', 0);
  return marks && !changesMore;
}

const isPageStart = /^(before|after|cursor|offset|off|page|since|until|upto|from_id|max_id|min_id|latest|oldest)$/i;
const isPageSize = /^(limit|n|size|count|per_?page|cnt|first|last|page_?size|off|offset|page)$/i;

/** Asks for one page of a list: where it starts, and how many. */
function isPaged(value: Json | undefined, depth = 0): boolean {
  if (!isBranch(value) || depth >= 4) {
    return false;
  }
  const keys = Array.isArray(value) ? [] : Object.keys(value);
  return (keys.some(key => isPageStart.test(key)) && keys.some(key => isPageSize.test(key)))
    || Object.values(value).some(item => isPaged(item, depth + 1));
}

/** A REST path that ends with a noun: a POST to it usually creates one. */
function endsWithNoun(path: string): boolean {
  const end = last(path.split('/').filter(part => part && !isId(part))) ?? '';
  const [first] = wordsOf(end);
  return !end.includes('.') && !readFirstWords.has(first) && !writeWords.has(first);
}

const seenWords = /^(update|set|mark|send|as|all|auto|read|seen|viewed|unread|status|state|receipt|receipts|flag|last|visit|time|at|message|messages|channel|mail|doc|notification|notifications)$/;

/** Such as `sendReadReceipt`. */
function marksSeen(name: string): boolean {
  const words = wordsOf(last(name.split(/[/.]/).filter(part => part && !/^\d+$/.test(part))) ?? '');
  return words.length > 1 && words.every(word => seenWords.test(word)) && words.some(word => /^(read|seen|viewed|visit)$/.test(word));
}

/** Such as `sendHeartbeat`: somebody is there, or types. */
const isSignal = (name: string): boolean => wordsOf(last(nameParts(name)) ?? '').some(word => /^(heartbeat|ping|pong|hb|keepalive|presence|typing)$/.test(word));

/** Goes into a room, or becomes a member: the name does not tell which, so it stays unknown. */
function joinsOrLeaves(name: string): boolean {
  return /^(join|leave|enter|exit)$/.test(wordsOf(last(nameParts(name)) ?? '')[0] ?? '');
}

const readsAlone = /^(ping|pong|heartbeat|hb|keepalive|ack|sub|unsub|subscribe|unsubscribe|history|hist|list|search|query|info|count|counts|read|seen|mark|typing|presence|resume|hello|init|connect|status|preview|suggest|replies|track|metrics?|log|logs|stats|poll|refresh|scroll|page|focus|blur|unfocus|profile|detail|details|view)$/;

/** Reads by its name alone. Words with another meaning as well (`cursor`) are left out, so they stay unknown. */
function surelyReads(name: string): boolean {
  const words = wordsOf(last(nameParts(name).filter(part => !isId(part))) ?? '');
  const reads = startReads(words);
  if (reads === 'write' || isUnclear(senseOf(name)) || (reads === null && deedOf(words.join('-')) === 'destroys')) {
    return false;
  }
  return words.length > 0 && (
    reads === 'read'
    || /^(view|list|popup|detail|details|search|cnt)$/.test(words[words.length - 1])
    || isSignal(name)
    || (words.length === 1 && readsAlone.test(words[0]))
  );
}

interface GraphQl {
  query: string;
  operationName?: string;
  kind: 'write' | 'read' | null;
}

/** A mutation writes and a query reads. An empty `query` is no GraphQL. */
function graphQlOf(json: Json | undefined): GraphQl | null {
  const payload = isJsonObject(json) ? json.payload : undefined;
  const body = Array.isArray(json)
    ? json.find(item => isJsonObject(item) && !!item.query)
    : isJsonObject(payload) && payload.query ? payload : json;
  if (!isJsonObject(body) || typeof body.query !== 'string' || body.query === '') {
    return null;
  }
  const { query, operationName } = body;
  const isQuery = /[{(]/.test(query);
  const kind = isQuery && /^\s*(#.*\n\s*)*mutation\b/.test(query) ? 'write'
    : isQuery && /^\s*(#.*\n\s*)*(subscription\b|query\b|\{)/.test(query) ? 'read' : null;
  return { query, operationName: typeof operationName === 'string' ? operationName : undefined, kind };
}

/** A mutation that only marks what was read, or shows that somebody is typing. */
function mutationMarksSeen({ query, operationName }: GraphQl): boolean {
  const words = wordsOf(operationName || /^\s*mutation\s+(\w+)/.exec(query)?.[1] || /\{\s*(\w+)/.exec(query)?.[1] || '');
  return words.length > 0
    && words.every(word => /^(mark|set|update|as|read|seen|last|viewed|channel|thread|message|messages|conversation|typing|presence|cursor|receipt|start|stop|send|is)$/.test(word))
    && words.some(word => /^(read|seen|viewed|typing|presence|cursor)$/.test(word));
}

/**
 * Leaves out the values, but not the names: without them a message that sends looks like what the page sends all the
 * time (seen in a test).
 */
function keyOf(m: OutgoingMessage, path: string, json: Json | undefined, names: readonly string[]): string {
  const head = m.channel === 'http' ? `${m.method} ${withoutIds(path)} ` : '';
  if (json !== undefined) {
    return head + names.join('|') + shapeOf(json);
  }
  if (typeof m.data !== 'string') {
    const size = m.data.length < 32 ? m.data.length : `L${Math.round(Math.log2(m.data.length))}`;
    return `${head}bin:${size}:${m.data.subarray(0, 2).toString('hex')}`;
  }
  return `${head}txt:${m.data.split(/[|,;\s]/)[0].slice(0, 32)}`;
}

interface Named {
  names: string[];
  /** The names that say outright what to do (`action`, `method`). */
  actions: string[];
  path: string;
  /** What the query and the top of the body hold, by name. */
  params: readonly (readonly [string, string])[];
}

/** The value of a body as text. What holds nothing is empty. */
function textOf(value: Json): string {
  return isBranch(value) ? (Object.keys(value).length > 0 ? 'many' : '') : String(value ?? '');
}

function namesOf(m: OutgoingMessage, json: Json | undefined, graphQl: GraphQl | null): Named {
  const names: string[] = [];
  const actions: string[] = [];
  const params: (readonly [string, string])[] = [];
  let path = '';
  const isHttp = m.channel === 'http';
  if (isHttp) {
    const { pathname, searchParams } = new URL(m.url);
    path = pathname;
    params.push(...searchParams);
    const fromQuery = actionParams.map(param => searchParams.get(param)).filter(value => value !== null && value !== '') as string[];
    const isGateway = /(^|\/)(ajax|api|rpc|index|main|proc|process|controller|front|service|servlet|gateway|do|action)$/i;
    const pathName = pathname.replace(/\.(do|php|aspx?|jsp|json)$/i, '');
    names.push(...(fromQuery.length > 0 && isGateway.test(pathName) ? [] : [pathName]), ...fromQuery);
    actions.push(...fromQuery);
  }
  if (json !== undefined) {
    names.push(...collectNames(json, isHttp && senseOf(names[0]) ? actionKey : nameKey));
  }
  if (graphQl) {
    names.push('gql:' + graphQl.query.replace(/\s+/g, ' ').slice(0, 60));
  }
  if (json === undefined && typeof m.data === 'string') {
    if (!isHttp) {
      const word = /^[A-Za-z_][\w.:-]{1,40}/.exec(m.data.trim());
      names.push(...(word ? [word[0]] : []));
    } else {
      const form = [...formValues(m.data) ?? []];
      params.push(...form);
      for (const param of [...actionParams, 'type']) {
        const value = form.find(([name]) => name === param)?.[1];
        if (isIdent(value)) {
          names.push(value);
          if (param !== 'type') {
            actions.push(value);
          }
        }
      }
    }
  }
  if (isHttp && json !== undefined) {
    actions.push(...collectNames(json, actionKey));
    params.push(...(isJsonObject(json) ? Object.entries(json).map(([name, value]) => [name, textOf(value)] as const) : []));
  }
  return { names, actions, path, params };
}

/**
 * Hosts that do nothing but count visits. The pages of the same company are not among them. Only add a host that is
 * sure. Text of the user is asked about even on its way there.
 */
const countingHosts = /^(nlog|wcs)\.naver\.(com|net)$/i;

function isAnalytics(name: string, json: Json | undefined): boolean {
  if (isJsonObject(json)) {
    const keys = Object.keys(json);
    const { event } = json;
    if (isIdent(event) && keys.length <= 8
      && keys.some(key => /^(distinct_?id|anonymous_?id|device_?id|session_?id|\$\w+|client_?id|user_?agent|properties|props)$/i.test(key))) {
      return true;
    }
    if (isIdent(event) && keys.length <= 3 && /_(opened|closed|viewed|clicked|shown|applied|toggled|hovered)$/.test(event)) {
      return true;
    }
  }
  return /(^|[/._-])(track\w*|analytics|telemetry|metrics|beacon|collect|rum|log|logs|logging)$/i.test(name);
}

function savesNamedUiState(json: Json | undefined): boolean {
  if (!isJsonObject(json) || Object.keys(json).length > 3) {
    return false;
  }
  const name = json.name || json.key;
  return typeof name === 'string' && /collapsed|expanded|sidebar|last_|recent|layout|_open$/i.test(name);
}

function savesUiState(json: Json | undefined, names: readonly string[]): boolean {
  const keys = isBranch(json) ? Object.keys(json) : [];
  return keys.length <= 4 && [...keys, ...names.flatMap(name => name.split(/[/.]/))].some(key => (
    /^(collapsed|expanded|is_?(open|collapsed|expanded)|sidebar_?\w*|(last|recent)[_-]?\w+|ui_?state|view_?state)$/i.test(key)
  ));
}

const staticFile = /\.(png|jpe?g|gif|svg|webp|avif|ico|bmp|css|js|mjs|cjs|jsx|ts|tsx|map|woff2?|ttf|otf|eot|mp[34]|webm|wav|ogg|pdf|txt|md|xml|wasm)$/i;
const serverScript = /\.(do|jsp|jspx|php\d?|aspx?|ashx|cgi|action|nhn|cfm|pl)$/i;
const signIn = /^(log-?in|sign-?in|auth|oauth2?|oidc|saml2?|sso|callback)$/i;
const signInAnswer = ['code', 'state', 'ticket', 'id_token', 'session_state', 'SAMLResponse'];
const counts = /\/(track|tracker|tracking|analytics|telemetry|metrics|beacon|collect|rum)$/i;
/** Files with a text or a part of a page in them, which a page loads for itself. */
const looseText = /\.(html?|json)$/i;
/** What a query says of how a page is shown or where the user comes from, not of what it is about. */
const viewParam = /^(hl|lang|language|locale|lng|utm_\w+|_\w+|view|v|ver|version|ref|referrer|from|theme|tab|page|sort|order|gclid|fbclid|ts|t)$/i;
const affects = /^(all|selected|multi|checked|every|everything)$/;
const isOff = /^(|0|false|no|n|off|null|undefined)$/i;
const aboutIt = /^(docs?|help|guides?|reference|manual|wiki|blog|learn|support)$/i;

/** Whether the script at the end of this path runs something (`write_ok.php`, `proc.php`), so that its query says what. */
const isRunner = (end: string): boolean => runs.test(last(wordsOf(end.replace(/\.\w+$/, ''))) ?? '');
/** The last part of a path that lists: what a state key says there is what to list. */
const isListing = (end: string): boolean => {
  const words = wordsOf(end.replace(/\.\w+$/, ''));
  return /^(list|search)$/.test(words[0]) || /^(lists?|search)$/.test(endOf(words)[0] ?? '');
};
/** The parts of a path without the numbers and codes. */
const namedParts = (pathname: string): readonly string[] => pathname.split('/').map(part => part.split(';')[0]).filter(part => part && !isThing(part));
/**
 * A parameter that says what is done, in the address of a GET as in a POST: `mode=delete`, `delete=3`. `end`: the last part of the
 * path. `filters`: a POST that lists, where `mode=cancel` and `del=Y` say what to list. A GET does not filter that way often enough.
 */
function paramDoes(param: string, value: string, end: string, filters = false): boolean {
  const name = param.replace(/\[.*$/, '');
  if (destroys.test(name) && !/^(logout|signout)$/i.test(name) && !isOff.test(value) && !(filters && /^(y|yes|true)$/i.test(value))) {
    return true;
  }
  const words = wordsOf(value);
  const deed = deedOf(value);
  if (!(deedKey.test(name) || stateKey.test(name)) || marksSeen(value) || (deed !== 'destroys' && isSignal(value))) {
    return false;
  }
  const runsSave = isRunner(end) && words.some(word => saves.test(word)) && startReads(words) !== 'read' && !listsOnly.test(last(words) ?? '');
  return value === 'rm' || deed === 'destroys' || (deed === 'does' && !(stateKey.test(name) && filters)) || runsSave;
}

/**
 * A GET whose address says that it does something, such as `delete.do?no=3`, `/orders/3/cancel` or `proc.php?mode=delete`. Not a
 * file (`delete.png`), nor a page about it (`cancel-policy`). `opensPage`: it opens a page, whose address is often only named after
 * what one can do there, so it has to say to what, or be a script of the server. Nor the way back from a sign-in
 * (`/auth/confirm?code=…`), nor a manual (`/docs/delete/…`).
 */
export function getDoesSomething(url: string, opensPage = false): boolean {
  const { pathname, searchParams } = new URL(url);
  const isPage = opensPage || searchParams.has('_rsc');
  const all = pathname.split('/').map(part => part.split(';')[0]).filter(Boolean);
  const parts = all.filter(part => !isThing(part));
  const end = last(parts) ?? '';
  const file = last(all) ?? '';
  const isAbout = parts.some(part => aboutIt.test(part));
  const isInDeed = !isAbout && parts.slice(0, -1).some(part => destroys.test(part.toLowerCase())) && !listsOnly.test(end);
  if (all[0] === '_next' || counts.test(pathname) || (staticFile.test(file) && !(isPage && isInDeed))) {
    return false;
  }
  const query = [...searchParams];
  if (query.some(([name, value]) => paramDoes(name, value, end))) {
    return true;
  }
  const isScript = serverScript.test(end);
  const words = wordsOf(end.replace(/\.\w+$/, ''));
  const namesThing = isInDeed || parts.length < all.length || query.some(([name]) => !viewParam.test(name)) || words.some(word => affects.test(word));
  const deed = deedOf(words.join('-'));
  if (deed === 'destroys' || isInDeed) {
    const isPlain = wordsOf(end).length === 1 || isScript || /[a-z][A-Z]/.test(end);
    return isScript || (!isAbout && (namesThing || (!looseText.test(end) && (!isPage || isPlain))));
  }
  const returnsFromSignIn = parts.slice(-2).some(part => signIn.test(part)) && signInAnswer.some(name => searchParams.has(name));
  return deed === 'does' && !isAbout && (namesThing || (!isPage && !looseText.test(end))) && !returnsFromSignIn;
}

/** Whether the action saves, on a path that reads: `getBoard.do?mode=save`. `mode=modify` opens the form, as `getBoardForm.do?mode=update` does. */
const savesBy = (params: readonly (readonly [string, string])[], end: string): boolean => params.some(([name, value]) => (
  stateKey.test(name) ? /^(save|insert|update)$/.test(wordsOf(value)[0]) && !/(form|view|detail|page|popup)(\.\w+)?$/i.test(end) : deedKey.test(name) && senseOf(value) === 'write' && !surelyReads(value)
));

/**
 * `known`: the keys of what left the page while nobody did anything. `typed`: the text on the page before the action,
 * search fields aside. The first rule that fits wins: another order gives other answers. A GET that does something is
 * learned with its whole query, so another target is not taken for the same.
 */
export function classifyOutgoing(m: OutgoingMessage, known: ReadonlySet<string>, typed: readonly string[]): Outgoing {
  const isHttp = m.channel === 'http';
  const method = (m.method ?? '').toUpperCase();
  const json = typeof m.data === 'string' ? parseJson(m.data) : undefined;
  const graphQl = graphQlOf(json);
  const { names, actions, path, params } = namesOf(m, json, graphQl);
  const end = last(namedParts(path)) ?? '';
  const filters = method !== 'GET' && isListing(end);
  const isOwnDeed = ([param, value]: readonly [string, string]) => paramDoes(param, value, end, filters);
  /** In the key as well: a page that polls a script may delete by the same one. */
  const deed = isHttp && !graphQl?.kind ? params.filter(isOwnDeed).map(([param, value]) => `${param}=${deedOf(value) ? value : ''}`).join('&') : '';
  const key = [keyOf(m, path, json, names), ...(isHttp && json === undefined ? actions : []), deed].filter(Boolean).join(' ');
  const result = (cls: OutgoingClass, why: string): Outgoing => ({ cls, why, key, names });
  const content = holdsTyped(m.data, json, typed);
  const senses = names.map(senseOf);
  const nameOf = (sense: NameSense) => names[senses.indexOf(sense)];

  if (isHttp && method === 'GET' && getDoesSomething(m.url)) {
    const ownKey = `${key} ${new URL(m.url).search.slice(1).split('&').map(param => param.replace(/=.*\d.*$/, '=#')).join('&')}`;
    return { ...result(known.has(ownKey) ? 'background' : 'write', deedInAddress), key: ownKey };
  }
  if (method !== 'DELETE' && deed === '' && names.some(name => wordsOf(name).some(word => draftWords.has(word)))
    && !names.some(name => /send|publish|submit|post(?!s)|delete|remove|discard|destroy|approve/i.test(name))) {
    return result('draft', 'Text being written');
  }
  if (!content && known.has(key)) {
    return result('background', 'Also leaves while nobody does anything');
  }
  if (isHttp && method === 'DELETE') {
    return result('write', method);
  }
  if (isHttp && method === 'POST' && !content && countingHosts.test(new URL(m.url).hostname)) {
    return result('read', 'Analytics');
  }
  if (content) {
    return graphQl?.kind === 'write' ? result('write', 'A GraphQL mutation') : result('content', 'Holds text from the page');
  }

  const isInside = (name: string) => !filters && !params.some(([, value]) => value === name);
  const doesMore = deed !== '' || savesBy(params, end) || actions.some(name => isInside(name) && deedOf(name) === 'does' && !marksSeen(name) && !isSignal(name));
  const isOptOut = isHttp && /(^|[/._-])(unsubscribe|unfollow|opt-?out)([/._-]|all|$)/i.test(names[0]);
  if (isHttp && !['PUT', 'PATCH'].includes(method) && !isOptOut && !doesMore) {
    const words = wordsOf(last(names[0].split(/[./]+/).filter(part => part && !/^\d+$/.test(part))) ?? '');
    if (startReads(words) === 'read' && words.length > 1 && !senses.some(isUnclear) && !names.slice(1).some(name => (
      /^(delete|remove|send|publish|create|approve|pay|submit)/i.test(name) || deedOf(name) === 'destroys'
    ))) {
      return result('read', names[0]);
    }
  }
  if (json && onlyMarksSeen(json)) {
    return result('read', marksRead);
  }
  if (isHttp) {
    if (deed === '' && actions.length > 0 && actions.every(surelyReads) && senses[0] !== 'write' && !isUnclear(senses[0])) {
      return result('read', actions[0]);
    }
    if (/^(log|logs)$/.test(last(wordsOf(names[0])) ?? '')) {
      return result('read', 'Analytics');
    }
  }
  if (names.length > 0) {
    const words = wordsOf(last(names[0].split(/[/.]/).filter(part => part && !/^\d+$/.test(part))) ?? '');
    if (marksSeen(names[0])) {
      return result('read', marksRead);
    }
    if (/^(un)?register$/.test(words[0]) && /^(subscription|subscriptions|listener|presence)$/.test(words[1] ?? '')) {
      return result('read', 'Subscribes');
    }
  }
  if (isHttp) {
    if (savesNamedUiState(json) && !isAnalytics('', json)) {
      return result('uiState', 'Saves how the page looks');
    }
    if (isAnalytics(names[0], json)) {
      return result('read', 'Analytics');
    }
  }
  if (graphQl?.kind === 'write') {
    return mutationMarksSeen(graphQl) ? result('read', marksRead) : result('write', 'A GraphQL mutation');
  }
  if (isJsonObject(json) && typeof json.type === 'string' && /^(complete|stop)$/.test(json.type) && Object.keys(json).every(name => name === 'id' || name === 'type')) {
    return result('read', 'Ends a subscription');
  }
  if (graphQl?.kind === 'read') {
    return result('read', 'A GraphQL query');
  }
  if (isOptOut) {
    return result('write', names[0]);
  }
  if (!isHttp && names.some(joinsOrLeaves) && names.every((name, i) => senses[i] !== 'write' || joinsOrLeaves(name))) {
    return result('unknown', 'Joins or leaves a room');
  }
  if (isHttp && ['PUT', 'PATCH'].includes(method) && !/(last|recent)[_-]?\w+$/i.test(names[0])) {
    return result(surelyReads(names[0]) && !senses.includes('write') ? 'read' : 'write', method);
  }
  if ((senses.includes('write') || (isHttp && senses.includes('noun'))) && savesUiState(json, names)) {
    return result('uiState', 'Saves how the page looks');
  }
  if (senses.includes('write')) {
    return result('write', nameOf('write'));
  }
  if (deed !== '' || (isHttp && savesBy(params, end))) {
    return result('write', deed || 'Its action saves');
  }
  if (senses.some(isUnclear) && !(isHttp && senses.includes('noun'))) {
    const unclear = !senses.includes('unclear') && /^(select|read)$/.test(senses[0] ?? '') ? 'select' : 'deed';
    return { ...result('unknown', `“${names[senses.findIndex(isUnclear)]}” may read or do something`), unclear };
  }
  if (isHttp ? surelyReads(names[0]) || (names.slice(1).some(surelyReads) && !endsWithNoun(names[0])) : names.some(surelyReads)) {
    return result('read', senses.includes('read') ? nameOf('read') : names[0]);
  }
  if (isPaged(json)) {
    return result('read', 'Asks for one page of a list');
  }
  if (senses.includes('noun')) {
    return result('write', nameOf('noun'));
  }
  return result('unknown', senses.includes('read') ? `“${nameOf('read')}” may read` : 'Its name does not tell what it does');
}

/** Takes out what stands in brackets, from the inside out. */
function withoutNested(text: string, innermost: RegExp): string {
  let left = text;
  for (let before = ''; before !== left;) {
    before = left;
    left = left.replace(innermost, ' ');
  }
  return left;
}
/** The name of a GraphQL mutation and of all it calls, without what it asks back of them. */
function mutationNames(query: string): readonly string[] {
  const plain = withoutNested(query.replace(/"""[\s\S]*?"""|"(?:[^"\\]|\\.)*"/g, ' '), /\([^()]*\)/g);
  const start = /\bmutation\b\s*(\w*)[^{]*\{/.exec(plain);
  if (!start) {
    return [];
  }
  const [called] = withoutNested(plain.slice(start.index + start[0].length), /\{[^{}]*\}/g).split('}');
  return [start[1], ...[...called.matchAll(/(?:\w+\s*:\s*)?(\w+)/g)].map(([, name]) => name)];
}

/** Words of something that cannot be taken back. Not those that a page also uses while it opens: `sendBeacon`, `/consent/accept`. */
const cannotBeUndone = /^(delete|del|remove|erase|destroy|purge|wipe|pay|approve|reject|cancel|withdraw|transfer|terminate|deactivate)$/;
/** What a page tidies up for itself while it opens. */
const ownUpkeep = /^(sessions?|tokens?|locks?|temp|tmp|caches?|presence|typing|viewers?|push|fcm|cookies?)$/;
/** Behind a deed or a thing in a path they say how or which, not what: `/delete/all`, `/session/expired`. */
const saysWhich = /^(all|selected|confirm|submit|ok|proc|me|current|expired|old)$/i;

/**
 * Whether the name of a request says for sure that it cannot be undone. For what a page that the AI opened sends by itself: to ask
 * about every write there would ask on most sites, about sign-ins and statistics. Of a GET only what destroys counts: a page loads
 * the button for paying from `/ui/pay`. The names of events in a body do not count, a page reports `todo_delete` later on. D101.
 */
export function saysIrreversible(m: OutgoingMessage): boolean {
  const isGet = (m.method ?? '').toUpperCase() === 'GET';
  if (m.channel !== 'http' || (isGet && !getDoesSomething(m.url)) || !/^(write|unknown)$/.test(classifyOutgoing(m, new Set(), []).cls)) {
    return false;
  }
  const json = typeof m.data === 'string' ? parseJson(m.data) : undefined;
  const graphQl = graphQlOf(json);
  const { actions, path, params } = namesOf(m, json, graphQl);
  const parts = namedParts(path).map(part => part.replace(serverScript, '')).filter(part => !saysWhich.test(part));
  const end = last(parts) ?? '';
  const thing = last(parts.filter(part => deedOf(part) === null)) ?? '';
  const isDelete = [m.method, params.find(([name]) => name === '_method')?.[1]].some(method => /^delete$/i.test(method ?? ''));
  const inParams = params.filter(([param, value]) => paramDoes(param, value, end)).map(([param, value]) => {
    const name = param.replace(/\[.*$/, '');
    return destroys.test(name) ? name : value === 'rm' ? 'delete' : value;
  });
  const signsIn = path.split('/').some(part => signIn.test(part));
  return [end, ...actions, ...inParams, ...mutationNames(graphQl?.query ?? ''), isDelete ? 'delete' : ''].some(name => {
    const words = wordsOf(name);
    const deed = deedOf(name);
    if (deed === null || (isGet && deed !== 'destroys') || !words.some(word => cannotBeUndone.test(word))) {
      return false;
    }
    return deed === 'destroys' ? ![...words, ...wordsOf(thing)].some(word => ownUpkeep.test(word)) : !(signsIn && words.some(word => /^(approve|reject|cancel)$/.test(word)));
  });
}
