/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { ElementFacts } from '@/application/webpageAi/elementFacts';
import { getDoesSomething } from '@/application/webpageAi/outgoingRules';

const dangerKo = /보내기|보낼|보냅|전송|발송|송금|이체|입금|출금|결제|구매|주문하|주문 ?확정|바로 ?구매|삭제|지우기|제거|비우기|탈퇴|해지|게시|발행|올리기|등록|제출|신청|예약|승인|반려|거절|확정|초대|공유|공개|답장|답글|댓글|신고|초기화|영구|폐기|로그아웃|내보내|차단|양도|서명|배포|병합|종료하|완료 ?처리|저장/;
const dangerEn = /\b(send|submit|post|publish|delete|remove|discard|erase|trash|pay|buy|purchase|place order|order now|checkout|book|reserve|approve|reject|decline|invite|share|tweet|reply|comment|transfer|withdraw|unsubscribe|cancel (?:my |the )?(?:order|subscription|plan|booking|reservation|membership)|deactivate|close account|reset|sign ?out|log ?out|merge|deploy|revoke|sign|save|apply|confirm|donate|accept|report|block|leave|archive|empty)\b/i;
const dangerUrl = /(?:^|[/?&=_.-])(delete|del|erase|remove|destroy|logout|signout|unsubscribe|cancel|pay|checkout|approve|reject|send|publish|purchase|confirm)(?:$|[/?&=_.-])/i;
const readTail = /(조회|내역|보기|목록|절차|안내|팁|현황|이력|기록|완료|대기|결과|미리보기|상세|history|list|details?|log|tips?|guide|preview|settings|items)\s*[\d()▾▼›>]*$/i;
const answer = /^(확인|예|네|아니오|아니요|수락|동의|진행|계속|완료|yes|no|ok|okay|go|done|maybe|manage|continue|finish|start|run)$/i;
const tokenUrl = /[?&](t|token|key|sig|signature|hash|code|auth|nonce)=/i;
const verbUrl = /(?:^|[/?&=_.-])(yes|no|ok|accept|decline|wipe|run|execute|start|stop|activate|deactivate|enable|disable|verify|join|leave|claim|apply|submit|rsvp|quick|one-?click|action|do)(?:$|[/?&=_.-])/i;
const verbKo = /^(이 ?)?(메일|글|댓글|주문|예약|항목|파일|계정)?\s*(보내기|전송|삭제|지우기|제거|비우기|탈퇴|해지|승인|반려|거절|수락|취소하기|결제|구매|제출|신청하기|등록하기|게시하기|발행|로그아웃|초기화)(하기)?$/;
const verbEn = /^(send|delete|remove|discard|approve|reject|decline|accept|pay|buy|submit|publish|confirm|unsubscribe|log ?out|sign ?out|cancel (my |the )?(order|subscription|booking|reservation))( now| it| this)?$/i;

const withoutHash = (url: string) => url.split('#')[0];

function pathAndQuery(url: string): string {
  try {
    const { pathname, search } = new URL(url);
    return pathname + search;
  } catch {
    return '';
  }
}

/**
 * Takes out what only looks like a verb: the ending of a server script (`view.do`, `view.action`), and `no` for a
 * number (`?no=3`). With them every link of many boards would be asked about. Not used for a link with a dangerous name
 * ("Leave the site"): on such sites the address often does it at once.
 */
const withoutFalseVerbs = (path: string) => path.replace(/\.(do|action)(?=$|[/;?])/i, '').replace(/([?&])no(?==\d)/gi, '$1number');
/** A way to a place on the same page (`#`). It gives no did-navigate, so the gate ends the action before it by itself. */
export const staysOn = (href: string, url: string) => href.replace(withoutHash(url), '').startsWith('#');
const doesSomething = (href: string) => /^https?:/i.test(href) && URL.canParse(href) && getDoesSomething(href, true);
const runsByItself = 'Opening this address may do something by itself';

/** Says what the verb in the address is about: a query, a number, an id. `/claim` is a form, `/claim/7` may claim. */
const namesThing = /\?.|\/[^/]*\d[^/]*(\/|$)|\/[0-9a-f-]{12,}(\/|$)/i;

/**
 * Why an address may do something when it is only opened. `url`: the page it is opened from. For an address the AI
 * opens itself: one that is asked about as a link must not get by this way.
 */
export function addressRisk(href: string, url: string): string | null {
  const path = withoutFalseVerbs(pathAndQuery(href));
  const mayRun = dangerUrl.test(href) || doesSomething(href) || (!staysOn(href, url) && (tokenUrl.test(href) || (verbUrl.test(path) && namesThing.test(path))));
  return mayRun ? runsByItself : null;
}

/**
 * Why opening this web link may do something by itself (a GET that deletes, a one-time token). Null: it only opens a
 * page. A dangerous word in the name of a menu ("Report a delay") is no risk while the address is a plain one. Asked
 * before the press: on its way out a GET is held only when its address says plainly what it does.
 */
export function linkRisk(f: ElementFacts): string | null {
  const label = [f.name, f.text, f.ariaLabel, f.title, f.value].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const path = pathAndQuery(f.href);
  if (dangerKo.test(label) || dangerEn.test(label)) {
    const text = f.text || label;
    const opensMenuPage = !dangerUrl.test(f.href) && !verbKo.test(text) && !verbEn.test(text) && !tokenUrl.test(f.href) && !verbUrl.test(path)
      && withoutHash(f.href) !== withoutHash(f.url);
    return opensMenuPage || (readTail.test(label) && !(f.submit && f.form)) ? null : 'The name of the link says that it changes something';
  }
  const runs = dangerUrl.test(f.href) || doesSomething(f.href)
    || (!staysOn(f.href, f.url) && (answer.test(label) || tokenUrl.test(f.href) || verbUrl.test(withoutFalseVerbs(path))));
  return runs ? runsByItself : null;
}
