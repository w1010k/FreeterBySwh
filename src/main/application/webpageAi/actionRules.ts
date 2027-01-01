/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ElementFacts, GateAction } from '@/application/webpageAi/elementFacts';
import { linkRisk } from '@/application/webpageAi/linkRules';
import { deedInAddress, Outgoing, OutgoingChannel } from '@/application/webpageAi/outgoingRules';

/**
 * `move`: it only moves or reads. `typing`: it types or moves the caret. `unknown`: cannot tell. `ask`: ask before doing
 * it. `refuse`: only the user does it.
 */
export type ActionClass = 'move' | 'typing' | 'unknown' | 'ask' | 'refuse';

export interface ActionVerdict {
  cls: ActionClass;
  /** One of a few fixed sentences: never holds text of the page. */
  why: string;
  /**
   * How sure a `move` is: by the structure of the page (true), or by its name only. A name alone is no sure ground for
   * an HTTP request.
   */
  strong: boolean | 'label';
  /** The name hints that it does something, so nothing unknown may leave after it. */
  suspect: boolean;
  /** It may be no more than a new line in a document. The screen tells right after it, and nothing leaves until then. */
  mayAddLine?: true;
  /** The name says that it looks something up. Nothing else that only moves counts: “Switch to Pro” and “Next” may choose. */
  looksUp?: true;
}

const squeeze = (s: string) => s.replace(/\s+/g, ' ').trim();

const doesKo = /^(이 ?|이 메시지 ?|나만 ?|모두에게서 ?|선택 ?|전체 ?)?(메시지|메일|글|게시글|댓글|주문|예약|항목|파일|채널|대화방|문서|페이지|계정|내역)?(을|를)? ?(보내기|전송|발송|답장 ?보내기|삭제|지우기|제거|비우기|나가기|탈퇴|해지|승인|반려|거절|수락|취소하기|결제|결제하기|구매|구매하기|주문하기|제출|신청|신청하기|등록|등록하기|게시|게시하기|올리기|발행|공유|공유하기|초대|초대하기|이체|이체하기|송금|확정|상신|차단|신고|신고하기|수신 ?거부|구독 ?취소|로그아웃|초기화|저장)(하기)?( ?\(?영구\)?)?$/;
const doesEn = /^(send|send now|post|publish|submit|delete|delete (forever|permanently|message|for everyone|page|channel)|remove|discard|leave|leave channel|approve|reject|decline|accept|pay|pay now|buy|buy now|place order|checkout|share|invite|send invite|confirm|unsubscribe|unfollow|sign out|log ?out|archive|revoke|deploy|merge|save|save changes|update|report|block|empty trash|transfer)$/i;
const reads = /^(검색|조회|찾기|더 ?보기|펼치기|접기|닫기|새로 ?고침|뒤로|앞으로|맨 ?위로|최신으로|이전 메시지( 보기)?|자세히( 보기)?|상세( 보기)?|전체 ?보기|search|find|show more|load more|more|see all|view all|view|details|expand|collapse|dismiss|refresh|back|forward|jump to (latest|present)|\d+|‹|›|«|»|<|>)$/i;
const pager = /^(다음|이전|next|prev(ious)?|next page|previous page|다음 페이지|이전 페이지|older|newer)$/i;
const answer = /^(확인|예|네|완료|계속|동의|진행|시작|ok|okay|yes|go|done|continue|proceed|finish|start|agree|got it|complete)$/i;
const endsWithVerb = /(보내기|보냄|전송|발송|등록|신청|제출|결제|구매|주문|이체|송금|삭제|초대|게시|발행|승인|상신|예약|확정|취소|공유|저장|접수|완료)(하기|합니다)?$/;
const startsWithVerb = /^(send|submit|post|publish|create|add|invite|save|place|pay|buy|sell|confirm|request|apply|register|book|transfer|withdraw|reply|comment|delete|remove|approve|reject)\b/i;
const acts = /(취소|삭제|해지|보내기|전송|초기화|비우기|종료|나가기|내보내기|하기)$|^(cancel|clear|reset|terminate|end|kick|remove|delete|revoke|discard|empty)\b.+/i;
const readsFirst = /^(open|show|view|go to|jump to|see|browse|preview|switch to|load|hide|열기|보기)\b/i;
const opensDialog = /^(share|invite|report|공유|공유하기|초대|초대하기|신고|신고하기)$/i;
const readsLast = /(불러오기|표시|숨기기|표시하기|조회|내역|보기|목록|안내|현황|이력|기록|미리보기|상세|열기|history|list|details?|preview|logs?|settings|설정|정보|info|\d+(개|건|명)?|replies|comments|members|messages|threads|스레드|댓글|답글|멤버|참여자|파일|검색)\s*[\d()▾▼›>…]*$/i;
const looksUp = /(조회|검색|찾기|보기|자세히|상세|내역|목록|현황|이력)$|^(search|find|view|view all|see all|load more|show more|more)$|(^|\s)(details?|history)$/i;
const doesFirst = /(하고|하기|해서|후|선택|담기|추가|이동|변경|시작)\s/;
const cancels = /^(취소|cancel)$/i;
const never = /삭제|로그아웃|탈퇴|해지|log ?out|sign ?out|delete|leave/i;
const final = /\?|까요|하시겠|sure|cannot|수 없|영구|발송|전송|삭제|결제|이체/i;

const move = (why: string, strong: ActionVerdict['strong'] = false): ActionVerdict => ({ cls: 'move', why, strong, suspect: false });
const unknown = (why: string, suspect = false): ActionVerdict => ({ cls: 'unknown', why, strong: false, suspect });
const typing = (why: string): ActionVerdict => ({ cls: 'typing', why, strong: false, suspect: false });
const ask = (why: string): ActionVerdict => ({ cls: 'ask', why, strong: false, suspect: false });
const refuse = (why: string): ActionVerdict => ({ cls: 'refuse', why, strong: false, suspect: false });
const picksValue = unknown('Picks a value');

/**
 * A key press that is settled by the key itself. Null for Enter and Space on something that is not a text field: they
 * click. Enter in a text field may send, so it is asked about first. Only in an editor that looks like a document it is
 * pressed first (`mayAddLine`).
 */
function classifyKey(key: string, f: ElementFacts): ActionVerdict | null {
  if (f.picks && /^(Arrow\w+|Home|End|Page\w+|Backspace|Delete)$/i.test(key)) {
    return picksValue;
  }
  if (/^(Tab|Escape|Arrow\w+|Home|End|Page\w+|Backspace|Delete|Shift\+Enter)$/i.test(key)) {
    return f.editable || !/^(Delete|Backspace)$/i.test(key) ? typing('Moves the caret') : ask('This key deletes an item');
  }
  if (f.editable && !f.picks && /^Control\+(Home|End|ArrowLeft|ArrowRight)$/i.test(key)) {
    return typing('Moves the caret');
  }
  if (!/^(Enter|Space| )$/i.test(key)) {
    return ask('A keyboard shortcut of the page');
  }
  if (!f.editable) {
    return null;
  }
  if (/^(Space| )$/i.test(key)) {
    return typing('Types a space');
  }
  if (f.searchBox || f.form?.search) {
    return move('Searches', true);
  }
  return f.isDocument ? { ...unknown('Enter did not add a line', true), mayAddLine: true } : ask('Enter may send what is in this field');
}

/**
 * Tells what one action of the AI does, from what the element on the page really is. The first rule that fits wins, so
 * the order is a rule too: a name that says it cannot be undone (`doesKo`, `doesEn`) comes before a place that looks
 * like a way to another page.
 */
export function classifyAction(action: GateAction, f: ElementFacts): ActionVerdict {
  if (action.kind === 'drop') {
    return unknown('It was dropped somewhere else', true);
  }
  const label = squeeze([...new Set([f.text || f.name, f.ariaLabel, f.title, f.value].filter(Boolean))].join(' '));
  const short = squeeze(f.text || f.ariaLabel || f.name || f.title || f.value).replace(/\s*[([]\s*\d+\s*[)\]]$/, '').replace(/[.…!]+$/, '');
  const names = [...new Set([short, squeeze(f.ariaLabel), squeeze(f.title)].filter(Boolean).map(name => name.replace(/[.…!]+$/, '')))];
  const any = (re: RegExp) => names.some(name => re.test(name));
  const letters = (short.match(/\p{L}/gu) ?? []).length;

  if (action.kind === 'touch') {
    return move('Moves the mouse or the focus', true);
  }
  if (action.kind === 'fill') {
    if (f.secret) {
      return refuse('password and card fields are for the user');
    }
    return f.picks ? picksValue : typing('Types');
  }
  if (action.kind === 'press') {
    const byKey = classifyKey(action.key ?? '', f);
    if (byKey) {
      return byKey;
    }
  }
  if (f.file) {
    return refuse('files are chosen by the user');
  }
  if (f.editable) {
    return typing('Puts the caret in a field');
  }

  const does = any(doesKo) || any(doesEn);
  const opensPage = f.link && /^https?:/.test(f.href) && f.href !== f.url && !/#$/.test(f.href) && !f.onclick;
  if (f.link && !opensPage && f.href && !/^(https?:|javascript:)/.test(f.href)) {
    return ask('The link does not open a web page');
  }
  if (opensPage) {
    const risk = linkRisk(f);
    if (risk) {
      return ask(risk);
    }
    if (does) {
      return ask('Its name says that it changes something');
    }
    return f.sameOrigin || !f.btnInItem ? move('A link', true) : unknown('A link');
  }
  if (f.inNav && f.tag === 'a' && !does && !f.inDialog && !f.filledNear && letters >= 2 && !never.test(short)) {
    return move('A menu item', true);
  }
  if (!does && (f.filledNear || f.inForm) && !f.searchBox && !f.form?.search && (names.some(name => endsWithVerb.test(name)) || any(startsWithVerb))
    && !any(reads) && !cancels.test(short)) {
    return ask('It may send what was typed');
  }
  if (opensDialog.test(short) && !f.inDialog && !f.inForm && !f.filledNear) {
    return unknown('Its name opens a dialog');
  }
  if (does && !(f.expander && !f.inDialog) && !f.hasState) {
    return ask('Its name says that it changes something');
  }
  if (f.submit && f.form && !f.form.search) {
    return f.form.method === 'post' || f.filledNear || !/검색|조회|search|filter/i.test(label) ? ask('It sends a form') : move('A search form', true);
  }
  if (f.inDialog && answer.test(short)) {
    return f.filledNear || final.test(f.dialogText) ? ask('It says yes to a question of the page') : unknown('It says yes in a dialog');
  }
  if (answer.test(short) && !f.inTabs) {
    return unknown('Its name does not tell what it does', true);
  }
  if (f.expander && !f.inDialog) {
    return move('It opens a menu', true);
  }
  if (!short) {
    return unknown('A button without a name', true);
  }
  if (any(acts) && !f.expander && !any(reads) && !cancels.test(short)) {
    return unknown('Its name tells that it does something', true);
  }
  if (/^(row|listitem|article|gridcell)$/.test(f.role) && letters >= 2 && !f.inMenu && !f.inDialog) {
    return move('A row of a list', true);
  }
  if (f.role === 'tab' || f.role === 'treeitem' || f.hasState || (f.inTabs && letters >= 1 && f.tag !== 'button')) {
    return move('A tab', true);
  }
  if (cancels.test(short)) {
    return f.inDialog || f.inForm || f.filledNear ? move('Closes a dialog', 'label') : unknown('It is not clear what it cancels', true);
  }
  if (/^close$/i.test(short)) {
    return f.inDialog || !f.text ? move('Closes a dialog', 'label') : unknown('It is not clear what it closes', true);
  }
  const saysLookUp = looksUp.test(short) && !doesFirst.test(short) && !startsWithVerb.test(short) && { looksUp: true as const };
  if (any(reads)) {
    return { ...move('Its name reads', 'label'), ...saysLookUp };
  }
  if (pager.test(short)) {
    return f.filledNear || f.inDialog || f.inForm ? unknown('The next step of a form', true) : move('Turns the page', 'label');
  }
  if (f.role === 'option') {
    return picksValue;
  }
  if (any(readsFirst) && !f.inDialog && !f.filledNear) {
    return move('Its name opens something', 'label');
  }
  if (f.inMenu || f.pressed) {
    return unknown('A menu item or a switch');
  }
  const readsByName = { ...move('Its name reads', /[\p{L}]$/u.test(short) && 'label'), ...saysLookUp };
  if (f.btnInItem) {
    return any(readsLast) ? readsByName : unknown('A button inside an item');
  }
  if (f.isItem && (f.role !== 'button' || (f.inList && letters >= 2)) && (f.inNav || f.inList || !/^(button|input)$/.test(f.tag))) {
    return letters >= 2 ? move('An item of a list', f.inNav) : unknown('An item without text');
  }
  if (f.rich && !f.inDialog && !f.inForm && !f.filledNear && !f.parts.some(part => doesKo.test(part) || doesEn.test(part) || answer.test(part))) {
    return move('A card');
  }
  if (f.inNav && f.tag !== 'button') {
    return move('A menu item', true);
  }
  if (any(readsLast) && !f.inDialog && !f.filledNear) {
    return readsByName;
  }
  return unknown('It is not clear what this button does');
}

export const addsLine = typing('Adds a line');

/** `look`: wait for what the screen shows, then decide. */
export type Decision = 'release' | 'ask' | 'look';

/**
 * Decides about something that leaves the page after an action. `seenOnMove`: the same kind of message left after a sure
 * `move` before. Typing aside, a write and a message with text of the page are asked about whatever was pressed. What
 * is not understood leaves at once only after a `strong` move, or with `seenOnMove` after an action whose name is not
 * suspect. `selectUser` leaves after a button whose name looks something up as well: two signs that say the same.
 */
export function decideOutgoing(action: ActionVerdict, out: Outgoing, channel: OutgoingChannel, seenOnMove: boolean): Decision {
  const strong = action.strong === true || (action.strong === 'label' && channel !== 'http');
  if (out.cls === 'uiState') {
    return action.suspect ? 'ask' : 'release';
  }
  if (out.cls === 'background' || out.cls === 'read' || out.cls === 'draft') {
    return 'release';
  }
  if (action.cls === 'typing') {
    return out.cls === 'write' && (out.why === deedInAddress || /send|publish|submit|delete|remove|pay|transfer/i.test(out.names.join(' '))) ? 'ask' : 'release';
  }
  if (out.cls === 'write' || out.cls === 'content') {
    return 'ask';
  }
  if (action.looksUp && out.unclear === 'select') {
    return 'release';
  }
  if (action.cls === 'move' ? strong || seenOnMove : seenOnMove && !action.suspect) {
    return 'release';
  }
  return action.cls === 'move' || !action.suspect ? 'look' : 'ask';
}
